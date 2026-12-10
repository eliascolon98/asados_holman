// Premios del mini juego. El cupón lo crea y lo valida el servidor
// (lib/game-api.js); aquí solo se recuerda en el celular para aplicarlo solo
// en el próximo pedido.

const COUPON_KEY = 'almuerzos:coupon'
const BEST_KEY = 'almuerzos:game:best'

const read = (k, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? fallback
  } catch {
    return fallback
  }
}

export const sortTiers = (tiers = []) => [...tiers].filter((t) => t.score > 0 && t.pct > 0).sort((a, b) => a.score - b.score)

/** Mejor premio alcanzado con este puntaje (o null). */
export const rewardFor = (score, tiers) => sortTiers(tiers).filter((t) => score >= t.score).pop() || null

/** Siguiente premio por alcanzar (o null si ya ganó el máximo). */
export const nextTier = (score, tiers) => sortTiers(tiers).find((t) => score < t.score) || null

export const maxPct = (tiers) => sortTiers(tiers).pop()?.pct || 0

/** Descuento sobre el subtotal, redondeado a la centena. */
export const discountFor = (subtotal, pct) => Math.round((subtotal * pct) / 100 / 100) * 100

/** Cupón ganado guardado en este celular (si no ha vencido). */
export function loadCoupon() {
  const c = read(COUPON_KEY, null)
  if (!c?.code || Date.parse(c.expires_at) < Date.now()) return null
  return c
}

/** Recuerda el cupón que entregó el servidor (si es mejor que el que ya había). */
export function rememberCoupon(coupon) {
  if (!coupon?.code) return
  const current = loadCoupon()
  if (current && current.code !== coupon.code && current.pct >= coupon.pct) return
  localStorage.setItem(COUPON_KEY, JSON.stringify(coupon))
}

export const forgetCoupon = () => localStorage.removeItem(COUPON_KEY)

export const loadBest = (order) => read(BEST_KEY, {})[order || '_'] || 0
export function saveBest(order, score) {
  const all = read(BEST_KEY, {})
  const key = order || '_'
  if (score <= (all[key] || 0)) return all[key] || 0
  all[key] = score
  localStorage.setItem(BEST_KEY, JSON.stringify(all))
  return score
}
