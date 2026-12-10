// Notificaciones push: avisan los pedidos nuevos aunque el navegador esté cerrado.
// El celular se suscribe aquí; Supabase (supabase/push.sql + función avisar-pedido) envía.
import { CLOUD, getSupabase, SUPABASE_URL } from './supabase'

// Llave pública VAPID (la privada está solo en los Secrets de Supabase)
const VAPID_PUBLIC_KEY = 'BOQxM7pC5jAReJSz-mPZuljDsszTV4NHY_sXJFhTtYxchuAkK8k1oKVKOFhXRqSruOB3dAMw8EsAOhBqSIb_s1I'
const FLAG = 'almuerzos:push'

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
export const pushSupported = () => CLOUD && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** Este celular tiene las notificaciones push activas (para no repetir el aviso del navegador). */
export const pushActive = () => localStorage.getItem(FLAG) === '1'

const toKey = (b64) => {
  const p = b64.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(p + '='.repeat((4 - (p.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}
const deviceName = () => {
  const ua = navigator.userAgent
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Otro'
  const app = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'Navegador'
  return `${os} · ${app}`
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration('/')) || navigator.serviceWorker.register('/sw.js', { scope: '/' })
}

/**
 * Estado en este celular:
 * 'unsupported' | 'install' (iPhone sin agregar a inicio) | 'denied' | 'off' | 'on'
 */
export async function pushState() {
  if (!CLOUD) return 'unsupported'
  if (isIOS() && !isStandalone()) return 'install'
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration('/')
  const sub = await reg?.pushManager.getSubscription()
  if (sub && Notification.permission === 'granted') {
    localStorage.setItem(FLAG, '1')
    return 'on'
  }
  localStorage.removeItem(FLAG)
  return 'off'
}

/** Activa las notificaciones en este celular y lo guarda en Supabase. */
export async function enablePush() {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('denied')
  const reg = await registration()
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(VAPID_PUBLIC_KEY) }))
  const { endpoint, keys } = sub.toJSON()
  const sb = await getSupabase()
  const { error } = await sb.from('push_subs').upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth, device: deviceName() }, { onConflict: 'endpoint' })
  if (error) {
    await sub.unsubscribe().catch(() => {})
    throw error
  }
  localStorage.setItem(FLAG, '1')
}

/** Apaga las notificaciones en este celular. */
export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration('/')
  const sub = await reg?.pushManager.getSubscription()
  if (sub) {
    const sb = await getSupabase()
    await sb.from('push_subs').delete().eq('endpoint', sub.endpoint)
    await sub.unsubscribe()
  }
  localStorage.removeItem(FLAG)
}

/** Manda una notificación de prueba a los celulares de este admin. */
export async function testPush() {
  const sb = await getSupabase()
  const { data } = await sb.auth.getSession()
  const res = await fetch(`${SUPABASE_URL}/functions/v1/avisar-pedido`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
    body: JSON.stringify({ test: true }),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error || `Error ${res.status}`)
  return out
}
