// Conexión con Supabase. Si no hay variables de entorno, la app sigue
// funcionando como antes: todo se guarda en el navegador (modo local).
//
// La tienda solo lee el menú con un fetch pequeño; la librería completa de
// Supabase se carga únicamente en el panel de administración.

const URL_ = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '')
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()

export const CLOUD = Boolean(URL_ && KEY)
export const SUPABASE_URL = URL_
export const PHOTO_BUCKET = 'fotos'

// Supabase solo inicia sesión con correo: el usuario del panel se guarda
// como un correo interno (jholman → jholman@asados-holman.vercel.app). No se envían correos.
export const USER_DOMAIN = 'asados-holman.vercel.app'
export const userToEmail = (user) => {
  const u = user.trim().toLowerCase()
  return u.includes('@') ? u : `${u}@${USER_DOMAIN}`
}
export const emailToUser = (email = '') => email.replace(`@${USER_DOMAIN}`, '')

// Las llaves nuevas (sb_publishable_…) no son JWT: van solo en `apikey`.
export const headers = () => (KEY.startsWith('sb_') ? { apikey: KEY } : { apikey: KEY, Authorization: `Bearer ${KEY}` })

/** Lee la fila del menú. Devuelve `null` si la base todavía está vacía. */
export async function fetchTienda() {
  const res = await fetch(`${URL_}/rest/v1/tienda?id=eq.1&select=data,updated_at`, {
    headers: headers(),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(`Supabase respondió ${res.status}`)
  const rows = await res.json()
  return rows[0] || null
}

let client
/** Cliente completo de Supabase (login, guardar, subir fotos). Se carga bajo demanda. */
export async function getSupabase() {
  if (!CLOUD) return null
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js')
    client = createClient(URL_, KEY, { auth: { storageKey: 'almuerzos:auth' } })
  }
  return client
}

/** Guarda menú + configuración. El PIN local no se publica. */
export async function saveTienda(data) {
  const sb = await getSupabase()
  const { adminPin: _pin, ...config } = data.config
  const updated_at = new Date().toISOString()
  const { error } = await sb.from('tienda').upsert({ id: 1, data: { ...data, config }, updated_at })
  if (error) throw error
  return updated_at
}

/** Sube una foto (ya comprimida) y devuelve su link público. */
export async function uploadPhoto(blob) {
  const sb = await getSupabase()
  const path = `menu/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
  const { error } = await sb.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (error) throw error
  return sb.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl
}
