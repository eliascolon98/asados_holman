// "Agregar a pantalla de inicio": la tienda y el admin son dos apps distintas.
// index.html elige el manifiesto e ícono al cargar (el iPhone los lee en ese momento);
// aquí solo se mantiene la dirección /?app=admin mientras el admin está abierto,
// porque iOS descarta lo que va después del "#".

const ADMIN_Q = '?app=admin'
const HEAD = {
  manifest: ['link[rel="manifest"]', 'href', '/admin.webmanifest', '/manifest.webmanifest'],
  icon: ['link[rel="apple-touch-icon"]', 'href', '/admin-touch-icon.png', '/apple-touch-icon.png'],
  title: ['meta[name="apple-mobile-web-app-title"]', 'content', 'Fogón Admin', 'El Fogón'],
  theme: ['meta[name="theme-color"]', 'content', '#2B211C', '#E4572E'],
}

function setHead(admin) {
  for (const [selector, attr, adminValue, shopValue] of Object.values(HEAD)) {
    document.querySelector(selector)?.setAttribute(attr, admin ? adminValue : shopValue)
  }
}

// Se conserva history.state para no confundir al router
const swapUrl = (search) => history.replaceState(history.state, '', '/' + search + location.hash)

export function useAdminHomescreen() {
  if (location.search !== ADMIN_Q) swapUrl(ADMIN_Q)
  setHead(true)
  return () => {
    if (location.hash.startsWith('#/admin')) return
    if (location.search === ADMIN_Q) swapUrl('')
    setHead(false)
  }
}

/** Abierta desde el ícono del admin (/?app=admin): ir al panel. */
export function openAdminFromIcon() {
  if (!new URLSearchParams(location.search).has('app') || location.hash.startsWith('#/admin')) return
  const toAdmin = !location.hash || location.hash === '#'
  history.replaceState(null, '', toAdmin ? '/' + ADMIN_Q + '#/admin' : '/' + location.hash)
}

/** Service worker: guarda la tienda en el celular (y recibe las notificaciones). */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}))
}
