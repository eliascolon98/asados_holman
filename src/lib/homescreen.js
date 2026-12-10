// "Agregar a pantalla de inicio": la tienda y el admin son dos apps distintas.
// Mientras el admin está abierto, Safari/Chrome ven el manifiesto e ícono del admin,
// que abre directo en el panel (/?app=admin → #/admin).

function setHead(selector, attr, value) {
  const el = document.querySelector(selector)
  if (!el) return null
  const before = el.getAttribute(attr)
  el.setAttribute(attr, value)
  return () => el.setAttribute(attr, before)
}

// iOS toma la dirección de la página al agregar a inicio y descarta lo que va después
// del "#", así que en el admin la dirección lleva ?app=admin (se conserva history.state
// para no confundir al router).
const ADMIN_Q = '?app=admin'
const swapUrl = (search) => history.replaceState(history.state, '', '/' + search + location.hash)

export function useAdminHomescreen() {
  if (location.search !== ADMIN_Q) swapUrl(ADMIN_Q)
  const undo = [
    () => location.search === ADMIN_Q && !location.hash.startsWith('#/admin') && swapUrl(''),
    setHead('link[rel="manifest"]', 'href', '/admin.webmanifest'),
    setHead('link[rel="apple-touch-icon"]', 'href', '/admin-touch-icon.png'),
    setHead('meta[name="apple-mobile-web-app-title"]', 'content', 'Fogón Admin'),
    setHead('meta[name="theme-color"]', 'content', '#2B211C'),
  ]
  return () => undo.forEach((fn) => fn?.())
}

/** Si la app se abrió desde el ícono del admin, ir al panel. */
export function openAdminFromIcon() {
  const q = new URLSearchParams(location.search)
  if (q.get('app') === 'admin' && !location.hash.startsWith('#/admin')) {
    // Abierta desde el ícono del admin: ir al panel (si venía de otra ruta, quitar la marca)
    const hash = location.hash && location.hash !== '#/' ? location.hash : '#/admin'
    history.replaceState(null, '', (hash === '#/admin' ? '/' + ADMIN_Q : '/') + hash)
  }
}

/** Service worker: guarda la tienda en el celular (y recibe las notificaciones). */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}))
}
