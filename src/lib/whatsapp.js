import { money, formatPhone } from './format'

/** Normaliza a formato internacional (Colombia por defecto). */
export function normalizeWhatsapp(raw = '') {
  const d = String(raw).replace(/\D/g, '')
  if (d.length === 10 && d.startsWith('3')) return '57' + d
  return d
}

// Usamos api.whatsapp.com y no wa.me: la redirección de wa.me cambia los emojis por "�".
export const waLink = (number, text = '') =>
  `https://api.whatsapp.com/send?phone=${normalizeWhatsapp(number)}${text ? `&text=${encodeURIComponent(text)}` : ''}`

export function newOrderId(now = new Date()) {
  const dd = String(now.getDate()).padStart(2, '0')
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const rnd = Math.random().toString(36).slice(2, 5).toUpperCase()
  return `${dd}${mm}-${rnd}`
}

export const PAYMENT_LABELS = {
  cash: 'Efectivo',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
  transfer: 'Transferencia',
}

/** Arma el mensaje de WhatsApp del pedido. */
export function buildOrderMessage({ id, config, items, customer, order, totals, coupon, gameUrl, gameCode }) {
  const L = []
  const delivery = order.mode === 'delivery'

  L.push(`🍽️ *NUEVO PEDIDO #${id}*`)
  L.push(`_${config.name}_`)
  L.push('')
  L.push(`👤 *Cliente:* ${customer.name.trim()}`)
  L.push(`📱 *WhatsApp:* ${formatPhone(customer.phone)}`)
  if (delivery) {
    L.push(`🛵 *Entrega:* Domicilio`)
    L.push(`📍 *Dirección:* ${customer.address.trim()}${customer.barrio ? ` — ${customer.barrio.trim()}` : ''}`)
    if (customer.reference) L.push(`📌 *Referencia:* ${customer.reference.trim()}`)
    if (customer.location) L.push(`🗺️ *Ubicación:* ${customer.location}`)
  } else {
    L.push(`🏪 *Entrega:* Recoge en el local`)
    L.push(`⏰ *Hora:* ${order.pickupTime === 'asap' ? 'Lo antes posible' : order.pickupTime}`)
  }
  L.push('')
  L.push('🧾 *PEDIDO*')
  for (const it of items) {
    L.push(`*${it.qty}x ${it.name}* — ${money(it.qty * it.unitPrice)}`)
    for (const line of it.lines) {
      const opts = line.options.map((o) => o.name + (o.price ? ` (+${money(o.price)})` : '')).join(', ')
      L.push(`   • ${line.group}: ${opts}`)
    }
    if (it.note) L.push(`   📝 ${it.note}`)
  }
  L.push('')
  L.push(`Subtotal: ${money(totals.subtotal)}`)
  if (delivery) {
    L.push(
      `Domicilio: ${
        totals.deliveryFee === null ? 'por confirmar' : totals.deliveryFee === 0 ? 'GRATIS 🎉' : money(totals.deliveryFee)
      }`,
    )
  }
  if (totals.discount) L.push(`🎟️ Cupón ${coupon?.code || ''} (${coupon?.pct || ''}%): -${money(totals.discount)}`)
  L.push(`*TOTAL: ${money(totals.total)}${totals.deliveryFee === null && delivery ? ' + domicilio' : ''}*`)
  L.push('')
  let pay = `💳 *Pago:* ${PAYMENT_LABELS[order.payment] || order.payment}`
  if (order.payment === 'cash' && order.cashWith) {
    const change = order.cashWith - totals.total
    pay += order.cashWith === totals.total ? ' (pago exacto)' : ` (paga con ${money(order.cashWith)}${change > 0 ? `, cambio ${money(change)}` : ''})`
  }
  L.push(pay)
  if (order.cutlery) L.push('🍴 Incluir cubiertos')
  if (order.notes?.trim()) L.push(`💬 *Notas:* ${order.notes.trim()}`)
  L.push('')
  L.push('¡Gracias! Quedo atento a la confirmación 🙌')
  if (gameUrl && gameCode) {
    L.push('')
    L.push(`🎮 *Código para jugar a Chispa:* ${gameCode}`)
    L.push(`_Se activa cuando confirmen el pedido. Gano descuento para mi próxima compra:_`)
    L.push(gameUrl)
  }
  return L.join('\n')
}

export function computeTotals(config, subtotal, mode, discount = 0) {
  let deliveryFee = 0
  if (mode === 'delivery') {
    if (config.deliveryFeeMode === 'confirm') deliveryFee = null
    else if (config.freeDeliveryFrom > 0 && subtotal >= config.freeDeliveryFrom) deliveryFee = 0
    else deliveryFee = Number(config.deliveryFee) || 0
  }
  const d = Math.min(discount, subtotal)
  return { subtotal, discount: d, deliveryFee, total: subtotal - d + (deliveryFee || 0) }
}
