// Service worker de El Fogón: solo muestra las notificaciones de pedidos nuevos
// (no guarda nada en caché ni cambia cómo carga la tienda).

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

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
