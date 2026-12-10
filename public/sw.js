// Service worker de El Fogón
// 1. Guarda la tienda en el celular para que las visitas repetidas carguen casi sin datos.
// 2. Muestra las notificaciones push de pedidos nuevos (admin).
//
// Reglas de caché:
//  - Página (HTML): primero la red; si tarda más de 3,5 s o no hay señal, la guardada.
//  - Archivos de la app (/assets, con hash en el nombre) y fuentes: los guardados (nunca cambian).
//  - Íconos y estilos de fuentes: los guardados y se actualizan por detrás.
//  - Fotos de platos (Unsplash y Supabase): las guardadas; máximo 80.
//  - Todo lo demás (menú, pedidos, juego, admin en Supabase) va siempre a la red.

const VERSION = 'v1'
const STATIC = `fogon-static-${VERSION}`
const PAGES = `fogon-pages-${VERSION}`
const PHOTOS = `fogon-fotos-${VERSION}`
const KEEP = [STATIC, PAGES, PHOTOS]

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('fogon-') && !KEEP.includes(name)) await caches.delete(name)
      await self.clients.claim()
    })(),
  )
})

const cacheable = (res) => res && res.ok && res.type !== 'opaque'

async function trim(cache, max) {
  const keys = await cache.keys()
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i])
}

async function networkFirst(req) {
  const cache = await caches.open(PAGES)
  const network = fetch(req).then((res) => {
    if (cacheable(res)) cache.put('/', res.clone())
    return res
  })
  const saved = await cache.match('/')
  if (!saved) return network
  try {
    return await Promise.race([network, new Promise((_, reject) => setTimeout(() => reject(new Error('lento')), 3500))])
  } catch {
    return saved
  }
}

async function cacheFirst(name, req, max) {
  const cache = await caches.open(name)
  const hit = await cache.match(req.url)
  if (hit) return hit
  const res = await fetch(req)
  if (cacheable(res)) cache.put(req.url, res.clone()).then(() => max && trim(cache, max))
  return res
}

// Las fotos se piden con CORS (Unsplash y Supabase lo permiten) para poder guardarlas;
// si el servidor no lo permite, se piden normal y simplemente no se guardan.
async function photo(req) {
  const cache = await caches.open(PHOTOS)
  const hit = await cache.match(req.url)
  if (hit) return hit
  try {
    const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' })
    if (cacheable(res)) cache.put(req.url, res.clone()).then(() => trim(cache, 80))
    return res
  } catch {
    return fetch(req)
  }
}

async function staleWhileRevalidate(name, req) {
  const cache = await caches.open(name)
  const hit = await cache.match(req)
  const network = fetch(req)
    .then((res) => {
      if (cacheable(res)) cache.put(req, res.clone())
      return res
    })
    .catch(() => hit)
  return hit || network
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  const own = url.origin === self.location.origin

  if (req.mode === 'navigate' && own) return event.respondWith(networkFirst(req))
  if (own && url.pathname.startsWith('/assets/')) return event.respondWith(cacheFirst(STATIC, req, 120))
  if (own && /\.(png|svg|webmanifest)$/.test(url.pathname)) return event.respondWith(staleWhileRevalidate(STATIC, req))
  if (url.host === 'fonts.gstatic.com') return event.respondWith(cacheFirst(STATIC, req, 120))
  if (url.host === 'fonts.googleapis.com') return event.respondWith(staleWhileRevalidate(STATIC, req))
  if (url.host === 'images.unsplash.com' || (url.host.endsWith('.supabase.co') && url.pathname.startsWith('/storage/v1/object/public/'))) {
    return event.respondWith(photo(req))
  }
  // Lo demás (Supabase, WhatsApp, etc.) lo maneja el navegador como siempre
})

/* ---------------- Notificaciones push ---------------- */
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || '🔔 Pedido nuevo', {
      body: data.body || 'Entró un pedido en El Fogón',
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: data.tag || 'pedido-nuevo',
      renotify: true,
      vibrate: [200, 100, 200, 100, 200],
      data: { url: data.url || '/#/admin' },
    }),
  )
})

// Al tocar la notificación: abrir el admin (o traer al frente el que ya está abierto)
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/#/admin', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.includes('#/admin')) || list[0]
      if (open) {
        if (!open.url.includes('#/admin') && 'navigate' in open) open.navigate(url)
        return open.focus()
      }
      return self.clients.openWindow(url)
    }),
  )
})
