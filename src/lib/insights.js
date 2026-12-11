// Analítica de clientes para la campaña: quién pide más, qué pide, cada cuánto,
// qué recomendarle y qué publicar. Todo se calcula en el navegador del admin
// con los pedidos que ya guarda la tienda; no se manda a ningún lado.
import { availableToday, DAYS, money } from './format'
import { isDrinkCategory } from './store'

const DAY = 86400000

/** Identidad del cliente: su celular (10 dígitos en Colombia). */
export const customerKey = (phone = '') => {
  const d = String(phone).replace(/\D/g, '')
  return d.length === 12 && d.startsWith('57') ? d.slice(2) : d
}

export const firstName = (name = '') => {
  const w = name.trim().split(/\s+/)[0] || ''
  return w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''
}

/** "viernes" → "los viernes"; "sábado" → "los sábados". */
export const onDays = (d) => `los ${DAYS[d].toLowerCase().replace(/([^s])$/, '$1s')}`

/** Reglas de los grupos de clientes (se muestran en la ayuda del panel). */
export const SEGMENT_RULES = {
  vip: 5, // pedidos para ser VIP
  frequent: 3, // pedidos para ser frecuente
  lapsedDays: 14, // días sin pedir para "por recuperar" (si ya había pedido 2 o más veces)
  bigItems: 3, // platos por pedido, en promedio, para "pedidos grandes"
}

/** Barrio del pedido: la dirección se guarda como "dirección — barrio". */
const barrioOf = (address = '') => {
  const parts = address.split(' — ')
  const b = parts.length > 1 ? parts[parts.length - 1] : ''
  return b.trim().replace(/\s+/g, ' ')
}
const titleCase = (s) => s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase())

/** Platos que se pueden pedir hoy, por id. */
const todayMap = (store) => {
  const drinkCats = new Set(store.categories.filter(isDrinkCategory).map((c) => c.id))
  const m = new Map()
  for (const p of store.products) if (p.available && availableToday(p)) m.set(p.id, { ...p, isDrink: drinkCats.has(p.categoryId) })
  return m
}

/**
 * Resume los pedidos.
 * - `orders`: pedidos del último año (para fidelidad y ritmo de cada cliente).
 * - `days`: período que se muestra en los números, platos y grupos.
 */
export function analyze(orders, store, { days = 90, now = new Date() } = {}) {
  const loyalty = store.config.campaign?.loyalty
  const all = orders.filter((o) => o.status !== 'cancelado' && customerKey(o.customer_phone).length >= 7)
  const since = now.getTime() - days * DAY
  const valid = all.filter((o) => Date.parse(o.created_at) >= since)
  const today = todayMap(store)
  const weekday = now.getDay()
  const productById = new Map(store.products.map((p) => [p.id, p]))
  const drinkCats = new Set(store.categories.filter(isDrinkCategory).map((c) => c.id))
  const isDrinkId = (id) => drinkCats.has(productById.get(id)?.categoryId)

  /* ---- Platos ---- */
  const dishMap = new Map()
  for (const o of valid) {
    const seenInOrder = new Set()
    for (const it of o.items || []) {
      const key = it.productId || it.name
      const cur = dishMap.get(key) || { key, productId: it.productId, name: it.name, qty: 0, sales: 0, orders: 0, customers: new Set() }
      cur.qty += it.qty
      cur.sales += it.qty * (it.unitPrice || 0)
      if (!seenInOrder.has(key)) cur.orders += 1
      seenInOrder.add(key)
      cur.customers.add(customerKey(o.customer_phone))
      dishMap.set(key, cur)
    }
  }
  const dishes = [...dishMap.values()]
    .map((d) => {
      const p = productById.get(d.productId)
      return { ...d, customers: d.customers.size, name: p?.name || d.name, product: p, isDrink: isDrinkId(d.productId), today: today.get(d.productId) || null }
    })
    .sort((a, b) => b.qty - a.qty || b.customers - a.customers)
  const rankOf = new Map(dishes.map((d, i) => [d.key, i]))

  // Platos activos hoy que casi no salen: candidatos a promoción
  const soldQty = new Map(dishes.map((d) => [d.productId, d.qty]))
  const activeFood = [...today.values()].filter((p) => !p.isDrink)
  const slow =
    valid.length >= 10 && activeFood.length >= 3
      ? activeFood
          .map((p) => ({ product: p, qty: soldQty.get(p.id) || 0 }))
          .sort((a, b) => a.qty - b.qty)
          .filter((x) => x.qty <= Math.max(1, (dishes[0]?.qty || 0) * 0.25))
          .slice(0, 2)
      : []

  /* ---- Combos: lo que se pide junto ---- */
  const single = new Map()
  const pairs = new Map()
  for (const o of valid) {
    const ids = [...new Set((o.items || []).map((i) => i.productId).filter(Boolean))]
    ids.forEach((id) => single.set(id, (single.get(id) || 0) + 1))
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const k = [ids[i], ids[j]].sort().join('|')
        pairs.set(k, (pairs.get(k) || 0) + 1)
      }
  }
  const combos = [...pairs.entries()]
    .filter(([, n]) => n >= 3)
    .map(([k, n]) => {
      let [a, b] = k.split('|')
      // "Quien pide A (comida) suele llevar B"
      if (isDrinkId(a) && !isDrinkId(b)) [a, b] = [b, a]
      return { a: productById.get(a)?.name || a, b: productById.get(b)?.name || b, together: n, pct: Math.round((n / single.get(a)) * 100) }
    })
    .filter((c) => c.pct >= 25)
    .sort((x, y) => y.together - x.together)
    .slice(0, 2)

  /* ---- Barrios ---- */
  const barrioMap = new Map()
  for (const o of valid) {
    if (o.mode !== 'delivery') continue
    const b = barrioOf(o.address || '')
    if (!b) continue
    const k = b.toLowerCase()
    const cur = barrioMap.get(k) || { name: titleCase(b), orders: 0, customers: new Set() }
    cur.orders += 1
    cur.customers.add(customerKey(o.customer_phone))
    barrioMap.set(k, cur)
  }
  const barrios = [...barrioMap.values()].map((b) => ({ ...b, customers: b.customers.size })).sort((a, b) => b.orders - a.orders)

  /* ---- Clientes (con todo el año para saber su ritmo y su tarjeta) ---- */
  const cMap = new Map()
  for (const o of all) {
    const key = customerKey(o.customer_phone)
    const t = Date.parse(o.created_at)
    const inPeriod = t >= since
    const c =
      cMap.get(key) ||
      { key, name: '', ordersAll: 0, orders: 0, spent: 0, times: [], last: 0, items: new Map(), modes: { delivery: 0, pickup: 0 }, weekdays: Array(7).fill(0), itemCount: 0, consent: null, consentAt: 0 }
    c.ordersAll += 1
    c.times.push(t)
    c.weekdays[new Date(t).getDay()] += 1
    if (t >= c.last) {
      c.last = t
      c.name = o.customer_name || c.name
    }
    // Autorización de promociones: vale la del pedido más reciente que la preguntó
    if (typeof o.acepta_promos === 'boolean' && t >= c.consentAt) {
      c.consent = o.acepta_promos
      c.consentAt = t
    }
    if (inPeriod) {
      c.orders += 1
      c.spent += o.total || 0
      c.itemCount += o.item_count || 0
      c.modes[o.mode === 'delivery' ? 'delivery' : 'pickup'] += 1
      for (const it of o.items || []) {
        const k = it.productId || it.name
        const cur = c.items.get(k) || { key: k, productId: it.productId, name: it.name, qty: 0, last: 0 }
        cur.qty += it.qty
        cur.last = Math.max(cur.last, t)
        c.items.set(k, cur)
      }
    }
    cMap.set(key, c)
  }

  const customers = [...cMap.values()]
    .filter((c) => c.orders > 0)
    .map((c) => {
      const items = [...c.items.values()]
        .map((i) => ({ ...i, name: productById.get(i.productId)?.name || i.name, isDrink: isDrinkId(i.productId) }))
        .sort((a, b) => b.qty - a.qty || b.last - a.last)
      // Favorito: lo que más pide, sin contar bebidas si pide algo de comer
      const favorite = items.find((i) => !i.isDrink) || items[0] || null
      const daysSince = Math.floor((now.getTime() - c.last) / DAY)
      const firstAt = Math.min(...c.times)
      const tried = new Set(items.map((i) => i.productId).filter(Boolean))
      const favToday = favorite && today.get(favorite.productId)

      // Ritmo: cada cuántos días pide, en promedio
      const times = [...c.times].sort((a, b) => a - b)
      const gaps = times.slice(1).map((t, i) => (t - times[i]) / DAY).filter((g) => g >= 0.5)
      const every = gaps.length ? Math.max(1, Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length)) : null
      const dueIn = every ? every - daysSince : null

      // Día favorito, si lo tiene claro (al menos 40 % de sus pedidos y 3 pedidos)
      const topDay = c.weekdays.indexOf(Math.max(...c.weekdays))
      const favDay = c.ordersAll >= 3 && c.weekdays[topDay] / c.ordersAll >= 0.4 ? topDay : null

      // Recomendación: su favorito si está hoy; si no, lo más vendido de esa categoría
      // que todavía no ha probado; si no, lo más vendido de hoy que no ha probado.
      let recommend = null
      let reason = ''
      if (favToday) {
        recommend = favToday
        reason = 'favorite'
      } else {
        const favCat = productById.get(favorite?.productId)?.categoryId
        const pool = activeFood
        const byRank = (a, b) => (rankOf.get(a.id) ?? 999) - (rankOf.get(b.id) ?? 999)
        recommend =
          pool.filter((p) => p.categoryId === favCat && !tried.has(p.id)).sort(byRank)[0] ||
          pool.filter((p) => !tried.has(p.id)).sort(byRank)[0] ||
          [...pool].sort(byRank)[0] ||
          null
        reason = recommend ? (tried.has(recommend.id) ? 'tried' : 'new') : ''
      }

      // Tarjeta de fidelidad: cada N pedidos, un premio (cuenta el último año)
      let card = null
      if (loyalty?.enabled && loyalty.every >= 2) {
        const stamps = c.ordersAll % loyalty.every
        card = { every: loyalty.every, stamps, toGo: loyalty.every - stamps, earned: Math.floor(c.ordersAll / loyalty.every), justEarned: stamps === 0 }
      }

      const avgItems = c.itemCount / c.orders
      const segments = []
      if (c.orders >= SEGMENT_RULES.vip) segments.push('vip')
      else if (c.orders >= SEGMENT_RULES.frequent) segments.push('frequent')
      else if (c.ordersAll === 1) segments.push('new')
      if (c.ordersAll >= 2 && daysSince >= SEGMENT_RULES.lapsedDays) segments.push('lapsed')
      if (favToday) segments.push('today')
      if (every && every <= 21 && daysSince >= 1 && dueIn <= 0 && daysSince <= every * 2.5) segments.push('due')
      if (favDay === weekday && daysSince >= 1) segments.push('weekday')
      if (avgItems >= SEGMENT_RULES.bigItems) segments.push('big')
      if (c.ordersAll === 1 && daysSince >= 2 && daysSince <= 20) segments.push('welcome')
      if (card && !card.justEarned && card.toGo <= 2) segments.push('reward')
      if (card?.justEarned) segments.push('earned')

      return {
        key: c.key,
        phone: c.key,
        name: c.name || 'Cliente',
        first: firstName(c.name),
        orders: c.orders,
        ordersAll: c.ordersAll,
        spent: c.spent,
        avg: Math.round(c.spent / c.orders),
        avgItems,
        lastAt: c.last,
        firstAt,
        daysSince,
        every,
        dueIn,
        favDay,
        items: items.slice(0, 5),
        favorite,
        recommend,
        reason,
        card,
        consent: c.consent, // true: aceptó · false: dijo que no · null: nunca se le preguntó
        prefersDelivery: c.modes.delivery >= c.modes.pickup,
        segments,
      }
    })
  customers.sort((a, b) => b.orders - a.orders || b.spent - a.spent || b.lastAt - a.lastAt)

  /* ---- Indicadores ---- */
  const repeat = customers.filter((c) => c.ordersAll >= 2).length
  const newInPeriod = customers.filter((c) => c.firstAt >= since).length
  const kpis = {
    orders: valid.length,
    portions: valid.reduce((s, o) => s + (o.item_count || 0), 0),
    customers: customers.length,
    newCustomers: newInPeriod,
    repeat,
    repeatPct: customers.length ? Math.round((repeat / customers.length) * 100) : 0,
    perCustomer: customers.length ? valid.length / customers.length : 0,
    spentPerCustomer: customers.length ? Math.round(customers.reduce((s, c) => s + c.spent, 0) / customers.length) : 0,
  }

  /* ---- Cuándo piden ---- */
  const byHour = Array(24).fill(0)
  const byDay = Array(7).fill(0)
  for (const o of valid) {
    const d = new Date(o.created_at)
    byHour[d.getHours()] += 1
    byDay[d.getDay()] += 1
  }
  const peakHour = valid.length ? byHour.indexOf(Math.max(...byHour)) : null
  const peakDay = valid.length ? byDay.indexOf(Math.max(...byDay)) : null
  const openDays = [0, 1, 2, 3, 4, 5, 6].filter((d) => store.config.schedule?.[d]?.open)
  const slowDay = valid.length >= 14 && openDays.length > 1 ? openDays.reduce((m, d) => (byDay[d] < byDay[m] ? d : m), openDays[0]) : null

  // Cifras del último mes para la pieza de "Nuestras cifras"
  const month = all.filter((o) => Date.parse(o.created_at) >= now.getTime() - 30 * DAY)
  const monthCustomers = new Set(month.map((o) => customerKey(o.customer_phone)))
  const monthFood = new Map()
  for (const o of month)
    for (const it of o.items || [])
      if (!isDrinkId(it.productId)) monthFood.set(it.productId || it.name, (monthFood.get(it.productId || it.name) || 0) + it.qty)
  const monthTopId = [...monthFood.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const monthRepeat = [...monthCustomers].filter((k) => (cMap.get(k)?.ordersAll || 0) >= 2).length
  const proof = {
    orders: month.length,
    customers: monthCustomers.size,
    top: productById.get(monthTopId)?.name || (monthTopId && !productById.has(monthTopId) ? monthTopId : ''),
    repeatPct: monthCustomers.size ? Math.round((monthRepeat / monthCustomers.size) * 100) : 0,
  }

  return { kpis, dishes, customers, combos, barrios, slow, proof, peak: { byHour, byDay, hour: peakHour, day: peakDay, slowDay } }
}

/* ---------------- Mensajes sugeridos ---------------- */

export const MESSAGE_KINDS = [
  { id: 'favorite', label: 'Su favorito' },
  { id: 'recommend', label: 'Recomendar' },
  { id: 'missYou', label: 'Te extrañamos' },
  { id: 'welcome', label: 'Bienvenida' },
  { id: 'loyalty', label: 'Fidelidad', needsCard: true },
  { id: 'thanks', label: 'Gracias' },
  { id: 'referral', label: 'Invita a un amigo' },
  { id: 'office', label: 'Para la oficina' },
]

/** Mensaje que conviene mandarle a este cliente según lo que sabemos de él. */
export function suggestedKind(c) {
  const s = c.segments
  if (s.includes('earned') || s.includes('reward')) return 'loyalty'
  if (s.includes('lapsed')) return 'missYou'
  if (s.includes('welcome')) return 'welcome'
  if (c.reason === 'favorite') return 'favorite'
  if (s.includes('big')) return 'office'
  if (s.includes('vip')) return 'thanks'
  return 'recommend'
}

const priced = (p) => (p?.price ? ` a ${money(p.price)}` : '')
const todayLine = (rec) => (rec ? ` Hoy tenemos ${rec.name}${priced(rec)} 🔥` : '')

export function buildMessage(kind, c, { storeName, link, gift, loyalty }) {
  const hi = `¡Hola${c.first ? ` ${c.first}` : ''}! 👋`
  const tail = link ? `\nPide aquí 👉 ${link}` : ''
  const fav = c.favorite?.name
  const rec = c.recommend
  switch (kind) {
    case 'favorite':
      if (c.reason === 'favorite') return `${hi} Hoy en ${storeName} tenemos tu ${rec.name}${priced(rec)} 🔥 ¿Te lo apartamos?${tail}`
      return `${hi} Hoy no tenemos ${fav || 'tu plato de siempre'}, pero te va a encantar ${rec ? `nuestro ${rec.name}${priced(rec)}` : 'el menú del día'} 🔥${tail}`
    case 'recommend':
      if (rec && c.reason === 'new') return `${hi} ${fav ? `Sabemos que te encanta el ${fav} 😋 ` : ''}Hoy te recomendamos probar ${rec.name}${priced(rec)} 🔥 Seguro te gusta.${tail}`
      return `${hi} Hoy en el fogón tenemos ${rec ? `${rec.name}${priced(rec)}` : 'menú casero del día'} 🔥 ¿Te animas?${tail}`
    case 'missYou':
      return `${hi} Hace rato no te vemos por ${storeName} y te extrañamos 🔥${rec ? ` Hoy tenemos ${rec.name}${priced(rec)}.` : ' Hoy tenemos menú casero del día.'}${tail}`
    case 'welcome':
      return `${hi} Gracias por tu primer pedido en ${storeName} 🙌 ¿Qué tal te pareció${fav ? ` el ${fav}` : ''}? Nos encantaría atenderte otra vez.${todayLine(rec)}${tail}`
    case 'loyalty': {
      const card = c.card
      const prize = loyalty?.gift || 'un premio'
      if (!card) return `${hi}${todayLine(rec)}${tail}`
      if (card.justEarned) return `${hi} ¡Completaste ${card.every} pedidos con nosotros! 🎉 Tu próximo pedido trae ${prize} de regalo 🎁${todayLine(rec)}${tail}`
      return `${hi} Ya llevas ${card.stamps} de ${card.every} pedidos en tu tarjeta del Fogón ⭐ ${card.toGo === 1 ? 'Con tu próximo pedido' : `Te faltan ${card.toGo}`} para ganarte ${prize} 🎁${todayLine(rec)}${tail}`
    }
    case 'thanks':
      return `${hi} Gracias por ser de nuestros clientes más fieles 🙌 Ya van ${c.ordersAll} pedidos con nosotros.${gift ? ` En tu próximo pedido te damos ${gift} de cortesía 🎁` : ''}${tail}`
    case 'referral':
      return `${hi} Gracias por elegirnos siempre 🙌 ¿Nos ayudas a crecer? Recomiéndanos con un amigo o compañero${gift ? `: cuando haga su primer pedido, a los dos les damos ${gift} 🎁` : ' 🔥'}${link ? `\nAquí puede pedir 👉 ${link}` : ''}`
    case 'office':
      return `${hi} Vimos que sueles pedir para varios 🙌 ¿Almuerzo para el equipo hoy? Arma un solo pedido con los platos de todos y te lo llevamos junto y calientito.${todayLine(rec)}${tail}`
    default:
      return `${hi}${tail}`
  }
}

/* ---------------- Contactos para la lista de difusión ---------------- */

/** Archivo .vcf con los clientes, para guardarlos en el celular y armar listas de difusión. */
export function toVCard(customers, label = 'Fogón') {
  const esc = (s) => String(s).replace(/([,;\\])/g, '\\$1')
  return customers
    .map((c) => ['BEGIN:VCARD', 'VERSION:3.0', `FN:${esc(`${c.name} (${label})`)}`, `N:;${esc(c.name)};;;`, `TEL;TYPE=CELL:+57${c.phone}`, `NOTE:${esc(`Favorito: ${c.favorite?.name || '—'}`)}`, 'END:VCARD'].join('\r\n'))
    .join('\r\n')
}

/* ---------------- Quién pidió no recibir más mensajes (solo en este dispositivo) ---------------- */

const OPTOUT_KEY = 'almuerzos:optout'

export function readOptOut() {
  try {
    return JSON.parse(localStorage.getItem(OPTOUT_KEY)) || {}
  } catch {
    return {}
  }
}

export function setOptOut(key, on) {
  const all = readOptOut()
  if (on) all[key] = Date.now()
  else delete all[key]
  try {
    localStorage.setItem(OPTOUT_KEY, JSON.stringify(all))
  } catch {
    /* sin espacio */
  }
  return all
}

/**
 * ¿Se le puede escribir con promociones? Con la casilla activa, solo a quien aceptó
 * en su último pedido y no pidió que lo sacaran. Antes de activarla no hay cómo saberlo.
 */
export const canMessage = (c, { consentReady, optOut = {} }) => !optOut[c.key] && (!consentReady || c.consent === true)

/* ---------------- A quién ya le escribí (solo en este dispositivo) ---------------- */

// Se guarda en el navegador y no en la tienda, porque los datos de la tienda
// son públicos y aquí van números de celular.
const CONTACT_KEY = 'almuerzos:contacted'

export function readContacted() {
  try {
    return JSON.parse(localStorage.getItem(CONTACT_KEY)) || {}
  } catch {
    return {}
  }
}

export function markContacted(key) {
  const all = readContacted()
  all[key] = Date.now()
  // Limpia lo de hace más de 90 días
  for (const k of Object.keys(all)) if (Date.now() - all[k] > 90 * DAY) delete all[k]
  try {
    localStorage.setItem(CONTACT_KEY, JSON.stringify(all))
  } catch {
    /* sin espacio */
  }
  return all
}
