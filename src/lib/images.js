// Fotos al tamaño en que se muestran: en datos lentos es lo que más pesa.
// - Unsplash: se pide el ancho justo (una tarjeta pesa ~35 KB en vez de ~150 KB).
// - Fotos subidas desde el admin: se suben en dos tamaños; la URL termina en "#sm"
//   cuando existe la versión pequeña (el "#" no se envía al servidor).

const SM = '#sm'

/** URL de la foto para mostrarla a `w` píxeles de ancho (ya contando pantallas retina). */
export function sized(url, w) {
  if (!url || url.startsWith('data:')) return url
  if (url.endsWith(SM)) {
    const full = url.slice(0, -SM.length)
    return w <= 480 ? full.replace(/\.jpg$/, '-sm.jpg') : full
  }
  if (url.includes('images.unsplash.com/')) {
    try {
      const u = new URL(url)
      u.searchParams.set('w', String(w))
      u.searchParams.set('q', w <= 500 ? '60' : '70')
      u.searchParams.set('auto', 'format')
      if (!u.searchParams.has('fit')) u.searchParams.set('fit', 'crop')
      return u.toString()
    } catch {
      return url
    }
  }
  return url
}

/** La foto tal cual se subió (sin la marca de versión pequeña). */
export const fullUrl = (url) => (url?.endsWith(SM) ? url.slice(0, -SM.length) : url)

export const markHasThumb = (url) => url + SM
