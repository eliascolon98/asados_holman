export const money = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-CO')

export const DAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
export const DAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

const toMin = (hhmm = '00:00') => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}

export const prettyTime = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number)
  const suffix = h >= 12 ? 'pm' : 'am'
  const h12 = h % 12 || 12
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`
}

/** Estado de la tienda según el modo y el horario configurado. */
export function getStoreStatus(config, now = new Date()) {
  if (config.storeMode === 'open') return { open: true, label: 'Abierto', detail: 'Recibiendo pedidos' }
  if (config.storeMode === 'closed') return { open: false, label: 'Cerrado', detail: 'Hoy no abrimos' }

  const today = now.getDay()
  const mins = now.getHours() * 60 + now.getMinutes()
  const t = config.schedule?.[today]
  if (t?.open && mins >= toMin(t.from) && mins < toMin(t.to)) {
    const left = toMin(t.to) - mins
    return {
      open: true,
      label: 'Abierto',
      detail: left <= 45 ? `Cierra en ${left} min` : `Hasta las ${prettyTime(t.to)}`,
      closingSoon: left <= 45,
    }
  }
  // Buscar la próxima apertura
  for (let i = 0; i < 8; i++) {
    const d = (today + i) % 7
    const s = config.schedule?.[d]
    if (!s?.open) continue
    if (i === 0 && mins >= toMin(s.from)) continue
    const when = i === 0 ? 'hoy' : i === 1 ? 'mañana' : `el ${DAYS[d].toLowerCase()}`
    // laterToday: todavía no abre hoy (de mañana), no es que ya cerró
    return { open: false, label: 'Cerrado', detail: `Abre ${when} ${prettyTime(s.from)}`, laterToday: i === 0 }
  }
  return { open: false, label: 'Cerrado', detail: 'Sin horario disponible' }
}

/** Producto disponible hoy (respeta los días configurados). */
export function availableToday(product, now = new Date()) {
  if (!product.available) return false
  if (!product.days?.length) return true
  return product.days.includes(now.getDay())
}

export function daysLabel(days = []) {
  if (!days.length) return ''
  if (days.length === 1) return `Solo ${DAYS[days[0]].toLowerCase()}s`
  return 'Solo ' + days.map((d) => DAYS_SHORT[d]).join(', ')
}

/** Los 10 dígitos del celular. Quita el +57 si lo pegaron o lo puso el autocompletar. */
export const phoneDigits = (raw = '') => {
  let d = String(raw).replace(/\D/g, '')
  if (d.length > 10 && d.startsWith('0057')) d = d.slice(4)
  else if (d.length > 10 && d.startsWith('57')) d = d.slice(2)
  return d.slice(0, 10)
}

export const formatPhone = (raw = '') => {
  const d = phoneDigits(raw)
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 10)].filter(Boolean).join(' ')
}

export const isValidPhone = (raw = '') => /^3\d{9}$/.test(phoneDigits(raw))

export const uid = (prefix = '') => prefix + Math.random().toString(36).slice(2, 8)

export const slug = (s = '') =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || uid()

/** Texto legible sobre el color de marca (blanco u oscuro). */
export function readableOn(hex = '#000000') {
  const c = hex.replace('#', '')
  const full = c.length === 3 ? c.split('').map((x) => x + x).join('') : c
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  return L > 0.45 ? '#1E1B18' : '#FFFFFF'
}

export const vibrate = (ms = 12) => {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* no-op */
  }
}
