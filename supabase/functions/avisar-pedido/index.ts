// Supabase Edge Function "avisar-pedido"
// Manda una notificación push a los celulares de los admins cuando entra un pedido.
// La llama el trigger de supabase/push.sql. Web Push (RFC 8291 + VAPID) hecho con
// Web Crypto, sin librerías, para que funcione igual en Supabase y en pruebas locales.
//
// Secrets necesarios (Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY ya vienen incluidos en Supabase.
// En la configuración de la función hay que APAGAR "Verify JWT" (la llama la base de datos).

// deno-lint-ignore no-explicit-any
const G = globalThis as any
const VERSION = 'v3'
const env = (k: string): string => G.Deno?.env.get(k) ?? G.process?.env?.[k] ?? ''

/* ---------------- llaves VAPID ---------------- */
// Al pegar los Secrets es fácil que se cuele un espacio, un salto de línea, comillas o
// el nombre ("VAPID_PUBLIC_KEY=..."): se limpian, y si la llave no tiene el tamaño
// correcto se dice cuál está mal (sin mostrarla).
function vapidKey(name: 'VAPID_PUBLIC_KEY' | 'VAPID_PRIVATE_KEY'): Uint8Array {
  const raw = env(name).trim().replace(new RegExp(`^${name}\\s*=\\s*`), '')
  if (!raw) throw new Error(`${name} no está en Secrets`)
  const bytes = b64u.dec(raw, `${name} en Secrets`)
  const want = name === 'VAPID_PUBLIC_KEY' ? 65 : 32
  if (bytes.length !== want) {
    throw new Error(`${name} en Secrets no es válida: tiene ${bytes.length} bytes y debe tener ${want}. Vuelve a pegarla desde .vapid.local, sin espacios ni comillas.`)
  }
  return bytes
}

/* ---------------- utilidades ---------------- */
const te = new TextEncoder()
export const b64u = {
  enc(data: ArrayBuffer | Uint8Array): string {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
    let s = ''
    for (const b of bytes) s += String.fromCharCode(b)
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  },
  dec(s: string, label = 'valor'): Uint8Array {
    // Tolerante: ignora espacios, saltos de línea, comillas y el relleno "="
    const p = String(s ?? '').replace(/[^A-Za-z0-9+/_-]/g, '').replace(/-/g, '+').replace(/_/g, '/')
    try {
      const bin = atob(p + '='.repeat((4 - (p.length % 4)) % 4))
      return Uint8Array.from(bin, (c) => c.charCodeAt(0))
    } catch {
      throw new Error(`${label}: no es base64 válido (${p.length} caracteres útiles de ${String(s ?? '').length})`)
    }
  },
}
const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/* ---------------- cifrado del mensaje (aes128gcm, RFC 8291) ---------------- */
export async function encryptPayload(payload: Uint8Array, p256dh: string, authSecret: string): Promise<Uint8Array> {
  const uaPublic = b64u.dec(p256dh, 'p256dh del celular')
  const auth = b64u.dec(authSecret, 'auth del celular')
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256))

  const ikm = await hkdf(auth, ecdh, concat(te.encode('WebPush: info\0'), uaPublic, asPublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12)

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(payload, new Uint8Array([2]))))

  const header = new Uint8Array(21 + asPublic.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = asPublic.length
  header.set(asPublic, 21)
  return concat(header, cipher)
}

/* ---------------- firma del servidor (VAPID, RFC 8292) ---------------- */
export async function vapidHeader(endpoint: string): Promise<string> {
  const pub = vapidKey('VAPID_PUBLIC_KEY')
  const publicKey = b64u.enc(pub)
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', d: b64u.enc(vapidKey('VAPID_PRIVATE_KEY')), x: b64u.enc(pub.slice(1, 33)), y: b64u.enc(pub.slice(33, 65)), ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const head = b64u.enc(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64u.enc(
    te.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: env('VAPID_SUBJECT').trim().replace(/^VAPID_SUBJECT\s*=\s*/, '').replace(/^["']|["']$/g, '') || 'https://asados-holman.vercel.app',
      }),
    ),
  )
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(`${head}.${claims}`))
  return `vapid t=${head}.${claims}.${b64u.enc(sig)}, k=${publicKey}`
}

type Sub = { endpoint: string; p256dh: string; auth: string }
type Msg = { title: string; body: string; tag: string; url: string }

export async function sendPush(sub: Sub, msg: Msg): Promise<{ status: number; reason: string }> {
  const body = await encryptPayload(te.encode(JSON.stringify(msg)), sub.p256dh, sub.auth)
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(sub.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body,
  })
  // Si el servicio (Apple, Google, Mozilla) rechaza, su respuesta dice por qué
  const reason = res.ok ? '' : (await res.text().catch(() => '')).slice(0, 200)
  return { status: res.status, reason }
}

/* ---------------- base de datos (con la llave de servicio) ---------------- */
function db(path: string, init: RequestInit = {}): Promise<Response> {
  const key = env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY')
  return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string>),
    },
  })
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const money = (n: number) => '$' + Math.round(n || 0).toLocaleString('es-CO')

/* ---------------- la función ---------------- */
export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (!env('VAPID_PRIVATE_KEY') || !env('VAPID_PUBLIC_KEY')) return json({ error: 'Faltan VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY en Secrets' }, 500)
  const input = await req.json().catch(() => ({}))

  let subs: Sub[]
  let messages: Msg[]

  if (input?.test) {
    // Prueba desde el admin: solo para un admin con sesión, y solo a sus celulares
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    const key = env('SUPABASE_SERVICE_ROLE_KEY') || env('SUPABASE_SECRET_KEY')
    const who = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } })
    if (!who.ok) return json({ error: 'Inicia sesión como admin' }, 401)
    const { id } = await who.json()
    const admin = await (await db(`admins?select=user_id&user_id=eq.${id}`)).json()
    if (!Array.isArray(admin) || !admin.length) return json({ error: 'Este usuario no es admin' }, 403)
    subs = await (await db(`push_subs?select=endpoint,p256dh,auth&user_id=eq.${id}`)).json()
    messages = [{ title: '🔔 Así te llegarán los pedidos', body: 'Notificación de prueba de El Fogón de Jholman', tag: 'prueba', url: '/#/admin' }]
  } else {
    // Pedido nuevo: reclamar los pedidos sin avisar (así nunca se avisa dos veces)
    const since = new Date(Date.now() - 10 * 60000).toISOString()
    const claimed = await (
      await db(`pedidos?notified_at=is.null&created_at=gte.${since}&select=code,customer_name,total,mode`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ notified_at: new Date().toISOString() }),
      })
    ).json()
    if (!Array.isArray(claimed)) return json({ error: 'No se pudo leer pedidos. ¿Corriste push.sql?', detail: claimed }, 500)
    if (!claimed.length) return json({ sent: 0, orders: 0 })
    subs = await (await db('push_subs?select=endpoint,p256dh,auth')).json()
    messages = claimed.map((o) => ({
      title: `🔔 Pedido nuevo #${o.code}`,
      body: `${o.customer_name || 'Cliente'} · ${money(o.total)} · ${o.mode === 'delivery' ? 'Domicilio' : 'Recoge en el local'}`,
      tag: `pedido-${o.code}`,
      url: '/#/admin',
    }))
  }

  if (!Array.isArray(subs)) return json({ error: 'No se pudo leer push_subs. ¿Corriste push.sql?', detail: subs }, 500)

  let sent = 0
  let gone = 0
  let failed = 0
  const errors: { push: string; status: number; reason: string }[] = []
  await Promise.all(
    subs.flatMap((s) =>
      messages.map(async (m) => {
        try {
          const { status, reason } = await sendPush(s, m)
          if (status >= 200 && status < 300) sent++
          else if (status === 404 || status === 410) {
            // El celular canceló la suscripción: borrarla
            gone++
            await db(`push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: 'DELETE' }).catch(() => {})
          } else {
            failed++
            errors.push({ push: new URL(s.endpoint).host, status, reason })
          }
        } catch (e) {
          failed++
          errors.push({ push: new URL(s.endpoint).host, status: 0, reason: String((e as Error)?.message || e).slice(0, 200) })
        }
      }),
    ),
  )
  if (errors.length) console.log(`avisar-pedido ${VERSION}: envíos rechazados`, JSON.stringify(errors))
  return json({ sent, gone, failed, devices: subs.length, orders: messages.length, ...(errors.length ? { errors } : {}) })
}

if (G.Deno?.serve) G.Deno.serve(handler)
