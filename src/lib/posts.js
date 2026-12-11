// Piezas de la campaña "Del fogón a tu mesa" para estados de WhatsApp e historias
// (1080 × 1920). Se dibujan en un <canvas> con los platos de la tienda y el
// estilo de los menús impresos: madera, cinta roja, mostaza y el número abajo.
import { availableToday, DAYS, DAYS_SHORT, money, prettyTime } from './format'
import qrcode from 'qrcode-generator'
import { fullUrl, sized } from './images'
import { isDrinkCategory } from './store'

export const LOGO_SRC = '/logo.svg'
export const POST_W = 1080
export const POST_H = 1920

const RED = '#D62828'
const MUSTARD = '#F5B800'
const WA = '#25D366'
const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif'
const BODY = '"DM Sans", system-ui, sans-serif'
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

/* ---------------- Datos de la tienda para las piezas ---------------- */

const isBreakfast = (c) => /desayun/i.test(c?.name || '')
const isFish = (c) => /pescad|marisc/i.test(c?.name || '')
export const campaignPhone = (config) => config.campaign?.phone || '300 749 4421'
export const campaignLink = (config) => (config.campaign?.link || (typeof location !== 'undefined' ? location.origin : '')).replace(/\/$/, '')
const prettyLink = (l) => l.replace(/^https?:\/\//, '')

/** Platos de las categorías que cumplen `test` que se pueden pedir HOY (activos y del día). */
function dishes(store, test) {
  const ids = new Set(store.categories.filter(test).map((c) => c.id))
  const list = store.products.filter((p) => ids.has(p.categoryId) && p.available && availableToday(p))
  return { list, empty: !list.length }
}

/** Platos que se pueden destacar hoy (cualquier categoría que no sea bebida). */
export const featurable = (store) => dishes(store, (c) => !isDrinkCategory(c)).list

const imageOf = (store, p) => p?.image || store.config.defaultFoodImage
const withPrice = (p) => ({ name: p.name, value: p.price ? money(p.price) : '' })
const captionLine = (p) => `✅ ${p.name}${p.price ? ` · ${money(p.price)}` : ''}`

/** Horario de la semana agrupando días seguidos con la misma hora (Lun – Vie…). */
function weekHours(config) {
  const order = [1, 2, 3, 4, 5, 6, 0]
  const label = (d) => {
    const s = config.schedule?.[d]
    return s?.open ? `${prettyTime(s.from)} – ${prettyTime(s.to)}` : 'Cerrado'
  }
  const groups = []
  order.forEach((d) => {
    const v = label(d)
    const last = groups[groups.length - 1]
    if (last && last.value === v) last.days.push(d)
    else groups.push({ days: [d], value: v })
  })
  return groups.map((g) => ({
    name: g.days.length === 1 ? DAYS[g.days[0]] : `${DAYS_SHORT[g.days[0]]} – ${DAYS_SHORT[g.days[g.days.length - 1]]}`,
    value: g.value,
  }))
}

const payText = (config) => {
  const p = config.payments || {}
  const names = [p.nequi && 'Nequi', p.daviplata && 'Daviplata', p.transfer && 'transferencia', p.cash && 'efectivo'].filter(Boolean)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} o ${names[names.length - 1]}` : names[0] || ''
}

/**
 * Las plantillas del banco, en dos grupos:
 * - `dishes`: se dibujan con los platos activos de hoy y sus precios. Si un plato
 *   se agota o cambia de precio, la pieza cambia sola; sin platos activos no se puede usar.
 * - `brand`: publicidad de la marca, sin platos ni precios: sirven cualquier día.
 */
export const TEMPLATES = [
  {
    id: 'menu',
    group: 'dishes',
    name: 'Menú del día',
    hint: 'Los almuerzos activos hoy, con precio',
    when: () => true,
    data: (s) => dishes(s, (c) => !isDrinkCategory(c) && !isBreakfast(c)),
    spec: (s, d) => {
      const day = new Date().getDay()
      const h = s.config.schedule?.[day]
      return {
        ribbon: 'MENÚ DEL DÍA',
        title: 'Hoy en el *fogón*',
        subtitle: h?.open ? `${DAYS[day]} · de ${prettyTime(h.from)} a ${prettyTime(h.to)}` : DAYS[day],
        list: d.list.map(withPrice),
        photo: s.config.heroImage,
      }
    },
    caption: (s, d, link) => `¡Buenos días! ☀️ Hoy en el fogón:\n${d.list.slice(0, 10).map(captionLine).join('\n')}\nPide temprano y almuerza a tiempo 👉 ${link}`,
  },
  {
    id: 'plato',
    group: 'dishes',
    name: 'Plato estrella',
    hint: 'Un plato activo con su foto y precio',
    pickProduct: true,
    when: () => true,
    data: (s) => {
      const list = featurable(s)
      return { list, empty: !list.length }
    },
    spec: (s, d, p) => ({
      layout: 'photo',
      ribbon: 'PLATO ESTRELLA',
      title: p?.name || 'Plato del día',
      subtitle: (p?.description || '').split('. ')[0],
      photo: imageOf(s, p),
      price: p?.price ? money(p.price) : '',
    }),
    caption: (s, d, link, p) => `🔥 ${p?.name || 'Plato del día'}${p?.price ? ` a ${money(p.price)}` : ''}\n${p?.description || ''}\nPídelo aquí 👉 ${link}`,
  },
  {
    // Se abre desde "Clientes" con el plato que más se vende (no sale en la lista)
    id: 'favorito',
    group: 'dishes',
    hidden: true,
    name: 'El más pedido',
    hint: 'El plato que más te piden',
    pickProduct: true,
    when: () => true,
    data: (s) => {
      const list = featurable(s)
      return { list, empty: !list.length }
    },
    spec: (s, d, p) => ({
      layout: 'photo',
      ribbon: 'EL MÁS PEDIDO',
      title: p?.name || 'El favorito de la casa',
      subtitle: 'El favorito de nuestros clientes',
      photo: imageOf(s, p),
      price: p?.price ? money(p.price) : '',
    }),
    caption: (s, d, link, p) => `🏆 El más pedido en ${s.config.name}: ${p?.name || 'nuestro plato estrella'}${p?.price ? ` a ${money(p.price)}` : ''}.\n¿Ya lo probaste? Es el favorito de nuestros clientes 🔥\nPídelo aquí 👉 ${link}`,
  },
  {
    id: 'desayuno',
    group: 'dishes',
    name: 'Desayunos',
    hint: 'Los desayunos activos hoy',
    when: (s) => s.categories.some(isBreakfast),
    data: (s) => dishes(s, isBreakfast),
    spec: (s, d) => ({
      ribbon: 'DESAYUNOS',
      title: '¿Ya *desayunaste?*',
      subtitle: 'Calientito y con sabor casero',
      list: d.list.map(withPrice),
      photo: imageOf(s, d.list.find((p) => p.image)),
    }),
    caption: (s, d, link) => `☕ ¿Ya desayunaste? Hoy tenemos:\n${d.list.slice(0, 8).map(captionLine).join('\n')}\nPide y te lo llevamos calientito 👉 ${link}`,
  },
  {
    id: 'pescado',
    group: 'dishes',
    name: 'Pescados',
    hint: 'Los pescados activos hoy',
    when: (s) => s.categories.some(isFish),
    data: (s) => dishes(s, isFish),
    spec: (s, d) => ({
      ribbon: 'HOY HAY PESCADO',
      title: 'Pescado frito *entero*',
      subtitle: 'Crocante, con limón y patacón',
      list: d.list.map(withPrice),
      photo: imageOf(s, d.list.find((p) => p.image)),
    }),
    caption: (s, d, link) => `🐟 Hoy hay pescado frito:\n${d.list.map(captionLine).join('\n')}\nSe acaba rápido, aparta el tuyo 👉 ${link}`,
  },
  {
    id: 'alcanzas',
    group: 'dishes',
    name: 'Todavía alcanzas',
    hint: 'Para la tarde, con lo que sigue activo',
    when: () => true,
    data: (s) => dishes(s, (c) => !isDrinkCategory(c) && !isBreakfast(c)),
    spec: (s, d) => ({
      ribbon: '¡TODAVÍA ALCANZAS!',
      title: 'Quedan pocas *porciones*',
      subtitle: 'Pide ya y te lo llevamos',
      list: d.list.slice(0, 4).map(withPrice),
      photo: imageOf(s, d.list.find((p) => p.image)),
    }),
    caption: (s, d, link) => `⏰ ¡Todavía alcanzas! Quedan pocas porciones de:\n${d.list.slice(0, 4).map(captionLine).join('\n')}\nPídelo ya 👉 ${link}`,
  },

  /* ---- Publicidad de la marca (sin platos) ---- */
  {
    // Se abre desde "Clientes" con las cifras reales del mes (no sale en la lista)
    id: 'cifras',
    group: 'brand',
    hidden: true,
    name: 'Nuestras cifras',
    hint: 'Prueba social con tus números',
    when: () => true,
    spec: (s, d, p, x = {}) => ({
      layout: 'steps',
      ribbon: 'GRACIAS A TI',
      title: `*${x.orders || 0}* almuerzos servidos este mes`,
      steps: [
        x.top && { icon: '🏆', text: `El más pedido: ${x.top}` },
        x.repeatPct >= 30 && { icon: '🙌', text: `${Math.floor(x.repeatPct / 10)} de cada 10 clientes vuelven a pedir` },
        x.customers && { icon: '❤️', text: `${x.customers} clientes ya nos probaron` },
      ].filter(Boolean),
      photo: s.config.heroImage,
    }),
    caption: (s, d, link, p, x = {}) =>
      `🔥 ¡${x.orders || 0} almuerzos servidos este mes! Gracias a cada uno de ustedes 🙌${x.top ? `\nEl favorito: ${x.top}.` : ''}${x.repeatPct >= 30 ? `\n${Math.floor(x.repeatPct / 10)} de cada 10 clientes vuelven a pedir.` : ''}\n¿Ya nos probaste? Pide aquí 👉 ${link}`,
  },
  {
    id: 'marca',
    group: 'brand',
    name: 'Del fogón a tu mesa',
    hint: 'Por qué pedir en El Fogón',
    when: () => true,
    spec: (s) => {
      const pct = s.config.game?.enabled ? Math.max(0, ...(s.config.game?.tiers || []).map((t) => t.pct)) : 0
      return {
        layout: 'steps',
        ribbon: 'SABOR CASERO',
        title: 'Del *fogón* a tu mesa',
        steps: [
          { icon: '🔥', text: 'Carnes al carbón y sopa de hueso carnudo' },
          { icon: '🍛', text: 'Un menú distinto cada día' },
          { icon: '⚡', text: 'Pides en 30 segundos' },
          pct ? { icon: '🎁', text: `Cada pedido trae premio: hasta ${pct} %` } : null,
        ].filter(Boolean),
        photo: s.config.heroImage,
      }
    },
    caption: (s, d, link) => `🔥 Del fogón a tu mesa.\nComida casera de verdad: carnes al carbón, sopa de hueso carnudo y pescado frito entero. Un menú distinto cada día.\nPide en 30 segundos 👉 ${link}`,
  },
  {
    id: 'lanzamiento',
    group: 'brand',
    name: 'Pide en línea',
    hint: 'Cuenta cómo pedir en la tienda',
    when: () => true,
    spec: (s) => ({
      layout: 'steps',
      ribbon: '¡NUEVO!',
      title: 'Pide en línea en *30 segundos*',
      steps: ['Elige tus platos en nuestra tienda', 'Tu pedido nos llega listo por WhatsApp', s.config.payments?.nequi ? 'Pagas por Nequi y te lo llevamos' : 'Te lo llevamos calientito'],
      photo: s.config.heroImage,
    }),
    caption: (s, d, link) =>
      `🔥 ¡Ahora El Fogón de Jholman está en tu celular!\nArma tu almuerzo en 30 segundos, te llega listo a nuestro WhatsApp${s.config.payments?.nequi ? ' y pagas por Nequi' : ''}.\n👉 Pide aquí: ${link}\n📍 ${s.config.address}`,
  },
  {
    id: 'domicilio',
    group: 'brand',
    name: 'Domicilios',
    hint: 'Tiempo, costo y formas de pago',
    when: (s) => s.config.deliveryEnabled || s.config.pickupEnabled,
    spec: (s) => {
      const c = s.config
      const fee = c.deliveryFeeMode === 'confirm' ? 'Domicilio a convenir' : c.deliveryFee ? `Domicilio de ${money(c.deliveryFee)}` : 'Domicilio gratis'
      return {
        layout: 'steps',
        ribbon: c.deliveryEnabled ? 'DOMICILIOS' : 'PARA RECOGER',
        title: c.deliveryEnabled ? 'Te lo llevamos *calientito*' : 'Pide y *recoge* sin filas',
        subtitle: c.deliveryEnabled && c.deliveryTime ? `Llega en ${c.deliveryTime}` : c.address ? `📍 ${c.address}` : '',
        steps: [
          c.deliveryEnabled && { icon: '🛵', text: fee },
          c.deliveryEnabled && c.deliveryFeeMode !== 'confirm' && c.deliveryFee > 0 && c.freeDeliveryFrom > 0 && { icon: '🎉', text: `Gratis en pedidos desde ${money(c.freeDeliveryFrom)}` },
          c.pickupEnabled && { icon: '🏪', text: 'También puedes recogerlo en el local' },
          payText(c) && { icon: '💳', text: `Pagas con ${payText(c)}` },
        ].filter(Boolean),
        photo: c.heroImage,
      }
    },
    caption: (s, d, link) => {
      const c = s.config
      return `🛵 ${c.deliveryEnabled ? `Te lo llevamos calientito${c.deliveryTime ? ` en ${c.deliveryTime}` : ''}` : 'Pide y recoge sin filas'}.\n${payText(c) ? `Pagas con ${payText(c)}.\n` : ''}Pide aquí 👉 ${link}`
    },
  },
  {
    id: 'horario',
    group: 'brand',
    name: 'Horario y dirección',
    hint: 'Cuándo y dónde encontrarnos',
    when: () => true,
    spec: (s) => ({
      ribbon: 'TE ESPERAMOS',
      title: 'Nuestro *horario*',
      subtitle: s.config.address ? `📍 ${s.config.address}` : '',
      list: weekHours(s.config),
      photo: s.config.heroImage,
    }),
    caption: (s, d, link) => `🕚 Nuestro horario:\n${weekHours(s.config)
      .map((h) => `${h.name}: ${h.value}`)
      .join('\n')}${s.config.address ? `\n📍 ${s.config.address}` : ''}\nPide aquí 👉 ${link}`,
  },
  {
    id: 'chispa',
    group: 'brand',
    name: 'Juego Chispa',
    hint: 'Cada pedido trae premio',
    when: (s) => s.config.game?.enabled,
    spec: (s) => {
      const pct = Math.max(0, ...(s.config.game?.tiers || []).map((t) => t.pct))
      return {
        layout: 'steps',
        ribbon: 'CADA PEDIDO TRAE PREMIO',
        title: 'Pide, juega y *ahorra*',
        steps: ['Haz tu pedido en la tienda', 'Te llega un código para jugar Chispa', `Gana hasta ${pct} % en tu próximo almuerzo`],
        badge: `${pct} %`,
      }
    },
    caption: (s, d, link) => {
      const pcts = (s.config.game?.tiers || []).map((t) => `${t.pct} %`)
      return `🎮 ¿Sabías que cada pedido trae premio?\nCon tu pedido te llega un código para jugar Chispa. Según tu puntaje ganas ${pcts.join(', ')} de descuento en tu siguiente almuerzo.\nPide, juega y ahorra 🔥 ${link}`
    },
  },
  {
    id: 'oficinas',
    group: 'brand',
    name: 'Pedidos de oficina',
    hint: 'Almuerzo para todo el equipo',
    when: () => true,
    spec: (s) => ({
      layout: 'steps',
      ribbon: 'PARA TU EQUIPO',
      title: '¿Almuerzo para *toda la oficina?*',
      steps: ['Arma un solo pedido con los platos de todos', 'Te lo llevamos junto y calientito', s.config.payments?.nequi ? 'Pagas por Nequi y listo' : 'Pagas al recibir y listo'],
      photo: s.config.heroImage,
    }),
    caption: (s, d, link) =>
      `👔 ¿Almuerzo para todo el equipo?\nArma un solo pedido con los platos de todos y te lo llevamos junto a la oficina.\n👉 ${link} · 📲 ${campaignPhone(s.config)}`,
  },
]

/* ---------------- Dibujo ---------------- */

const images = new Map()
/** Carga una imagen con CORS (si no, el canvas no se puede exportar). */
export function loadImage(src) {
  if (!src) return Promise.resolve(null)
  if (!images.has(src))
    images.set(
      src,
      new Promise((resolve) => {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => resolve(img)
        img.onerror = () => resolve(null)
        img.src = src
      }),
    )
  return images.get(src)
}

let fontsPromise
function fontsReady() {
  fontsPromise ||= Promise.all([
    document.fonts.load(`800 80px ${DISPLAY}`),
    document.fonts.load(`700 40px ${BODY}`),
    document.fonts.load(`500 40px ${BODY}`),
  ]).catch(() => {})
  return fontsPromise
}

// Números pseudoaleatorios fijos: la veta de la madera sale igual siempre
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

export function drawWood(ctx, W, H) {
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#523221')
  g.addColorStop(0.5, '#3b2416')
  g.addColorStop(1, '#2a180d')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  const r = rng(11)
  const plank = 168
  for (let y = 0; y < H; y += plank) {
    ctx.fillStyle = r() < 0.5 ? `rgb(255 255 255 / ${2 + r() * 4}%)` : `rgb(0 0 0 / ${3 + r() * 8}%)`
    ctx.fillRect(0, y, W, plank)
    ctx.lineWidth = 2
    for (let i = 0; i < 12; i++) {
      const gy = y + 8 + r() * (plank - 16)
      const freq = 90 + r() * 140
      const amp = 2 + r() * 4
      const phase = r() * 10
      ctx.strokeStyle = `rgb(0 0 0 / ${5 + r() * 10}%)`
      ctx.beginPath()
      for (let x = 0; x <= W; x += 30) ctx.lineTo(x, gy + Math.sin(x / freq + phase) * amp)
      ctx.stroke()
    }
    ctx.fillStyle = 'rgb(0 0 0 / 45%)'
    ctx.fillRect(0, y + plank - 4, W, 4)
    ctx.fillStyle = 'rgb(255 255 255 / 6%)'
    ctx.fillRect(0, y + plank, W, 2)
  }
  // Resplandor del fuego arriba y sombra en los bordes
  let rg = ctx.createRadialGradient(W / 2, -120, 40, W / 2, -120, W * 1.15)
  rg.addColorStop(0, 'rgb(255 120 30 / 38%)')
  rg.addColorStop(1, 'rgb(255 120 30 / 0%)')
  ctx.fillStyle = rg
  ctx.fillRect(0, 0, W, H)
  rg = ctx.createRadialGradient(W / 2, H / 2, H * 0.28, W / 2, H / 2, H * 0.78)
  rg.addColorStop(0, 'rgb(0 0 0 / 0%)')
  rg.addColorStop(1, 'rgb(0 0 0 / 50%)')
  ctx.fillStyle = rg
  ctx.fillRect(0, 0, W, H)
}

function brandSign(ctx, W, y, name, emoji, logo) {
  ctx.font = `800 64px ${DISPLAY}`
  const tw = ctx.measureText(name).width
  const pad = logo ? 176 : 130 // espacio del logo (o emoji) antes del nombre
  const w = Math.min(W - 100, tw + pad + 70)
  const h = 128
  const x = (W - w) / 2
  ctx.save()
  ctx.shadowColor = 'rgb(0 0 0 / 45%)'
  ctx.shadowBlur = 30
  ctx.shadowOffsetY = 12
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  g.addColorStop(0, '#8a5634')
  g.addColorStop(1, '#5c351e')
  roundRect(ctx, x, y, w, h, 26)
  ctx.fillStyle = g
  ctx.fill()
  ctx.restore()
  ctx.lineWidth = 5
  ctx.strokeStyle = 'rgb(0 0 0 / 35%)'
  roundRect(ctx, x + 8, y + 8, w - 16, h - 16, 20)
  ctx.stroke()
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  if (logo) {
    // El logo del Fogón asoma un poco por fuera del letrero, como un sello
    ctx.save()
    ctx.shadowColor = 'rgb(0 0 0 / 40%)'
    ctx.shadowBlur = 16
    ctx.shadowOffsetY = 6
    ctx.drawImage(logo, x + 14, y - 8, h + 16, h + 16)
    ctx.restore()
  } else {
    ctx.font = `60px ${EMOJI}`
    ctx.fillText(emoji, x + 46, y + h / 2 + 4)
  }
  ctx.font = `800 64px ${DISPLAY}`
  ctx.lineWidth = 8
  ctx.strokeStyle = '#2a180d'
  ctx.lineJoin = 'round'
  const tx = x + pad
  const fit = Math.min(1, (w - pad - 40) / tw)
  ctx.save()
  ctx.translate(tx, y + h / 2 + 2)
  ctx.scale(fit, 1)
  ctx.strokeText(name, 0, 0)
  ctx.fillStyle = MUSTARD
  ctx.fillText(name, 0, 0)
  ctx.restore()
  return h
}

function ribbonBlock(ctx, W, text) {
  const size = text.length > 18 ? 42 : 48
  ctx.font = `800 ${size}px ${DISPLAY}`
  const w = Math.min(W - 80, ctx.measureText(text).width + size * 2.4)
  const h = size * 2
  return {
    h,
    draw(y) {
      ctx.save()
      ctx.translate(W / 2, y + h / 2)
      ctx.rotate(-0.035)
      ctx.shadowColor = 'rgb(0 0 0 / 40%)'
      ctx.shadowBlur = 24
      ctx.shadowOffsetY = 10
      const n = h * 0.32
      ctx.beginPath()
      ctx.moveTo(-w / 2, -h / 2)
      ctx.lineTo(w / 2, -h / 2)
      ctx.lineTo(w / 2 - n, 0)
      ctx.lineTo(w / 2, h / 2)
      ctx.lineTo(-w / 2, h / 2)
      ctx.lineTo(-w / 2 + n, 0)
      ctx.closePath()
      ctx.fillStyle = RED
      ctx.fill()
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = '#fff'
      ctx.font = `800 ${size}px ${DISPLAY}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, 0, 3)
      ctx.restore()
    },
  }
}

/** Texto con palabras *resaltadas* en mostaza, centrado y en varias líneas. */
function titleBlock(ctx, W, text, maxLines = 3) {
  const tokens = []
  text.split(/(\*[^*]+\*)/).forEach((part) => {
    const hl = part.startsWith('*')
    part
      .replace(/\*/g, '')
      .split(' ')
      .filter(Boolean)
      .forEach((w) => tokens.push({ w, hl }))
  })
  let size = 124
  let lines
  for (; size >= 72; size -= 6) {
    ctx.font = `800 ${size}px ${DISPLAY}`
    lines = wrapTokens(ctx, tokens, W - 140)
    if (lines.length <= maxLines) break
  }
  const lh = size * 1.04
  return {
    h: lines.length * lh,
    draw(y) {
      ctx.font = `800 ${size}px ${DISPLAY}`
      ctx.textBaseline = 'top'
      ctx.textAlign = 'left'
      const space = ctx.measureText(' ').width
      lines.forEach((line, i) => {
        const width = line.reduce((a, t) => a + ctx.measureText(t.w).width, 0) + space * (line.length - 1)
        let x = (W - width) / 2
        line.forEach((t) => {
          ctx.save()
          ctx.shadowColor = 'rgb(0 0 0 / 45%)'
          ctx.shadowOffsetY = 6
          ctx.shadowBlur = 0
          ctx.fillStyle = t.hl ? MUSTARD : '#fff'
          ctx.fillText(t.w, x, y + i * lh)
          ctx.restore()
          x += ctx.measureText(t.w).width + space
        })
      })
    },
  }
}

function wrapTokens(ctx, tokens, maxW) {
  const lines = [[]]
  const space = ctx.measureText(' ').width
  let width = 0
  tokens.forEach((t) => {
    const tw = ctx.measureText(t.w).width
    const line = lines[lines.length - 1]
    if (line.length && width + space + tw > maxW) {
      lines.push([t])
      width = tw
    } else {
      width += (line.length ? space : 0) + tw
      line.push(t)
    }
  })
  return lines
}

function wrapText(ctx, text, maxW) {
  return wrapTokens(
    ctx,
    text
      .split(' ')
      .filter(Boolean)
      .map((w) => ({ w })),
    maxW,
  ).map((l) => l.map((t) => t.w).join(' '))
}

function paragraphBlock(ctx, W, text, { size = 44, color = 'rgb(255 255 255 / 88%)', maxLines = 2, weight = 500 } = {}) {
  ctx.font = `${weight} ${size}px ${BODY}`
  let lines = wrapText(ctx, text, W - 180)
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '…')
  }
  const lh = size * 1.3
  return {
    h: lines.length * lh,
    draw(y) {
      ctx.font = `${weight} ${size}px ${BODY}`
      ctx.fillStyle = color
      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      lines.forEach((l, i) => ctx.fillText(l, W / 2, y + i * lh))
    },
  }
}

function checkMark(ctx, cx, cy, r) {
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = MUSTARD
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.45, cy + r * 0.02)
  ctx.lineTo(cx - r * 0.1, cy + r * 0.36)
  ctx.lineTo(cx + r * 0.48, cy - r * 0.34)
  ctx.lineWidth = r * 0.26
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#2a180d'
  ctx.stroke()
}

/**
 * Lista con checks mostaza. Cada ítem puede llevar un valor a la derecha
 * (precio u horario) unido con puntos. Achica la letra o resume con "+N más" si no cabe.
 */
function listBlock(ctx, W, raw, maxH) {
  if (!raw?.length) return null
  const items = raw.map((t) => (typeof t === 'string' ? { name: t } : t))
  const hasValue = items.some((t) => t.value)
  const avail = W - 150
  const widths = (sz) => {
    ctx.font = `700 ${sz}px ${BODY}`
    const n = Math.max(...items.map((t) => ctx.measureText(t.name).width))
    ctx.font = `800 ${sz}px ${DISPLAY}`
    const v = Math.max(0, ...items.map((t) => (t.value ? ctx.measureText(t.value).width : 0)))
    return { n, v }
  }
  const need = (sz) => {
    const { n, v } = widths(sz)
    return sz * 1.25 + n + (hasValue ? v + sz * 1.4 : 0)
  }
  let size = 60
  while (size > 44 && items.length * size * 1.42 > maxH) size -= 2
  while (size > 44 && need(size) > avail) size -= 2
  const lh = size * 1.42
  let shown = items
  if (items.length * lh > maxH) {
    const n = Math.max(1, Math.floor(maxH / lh) - 1)
    shown = [...items.slice(0, n), { name: `+ ${items.length - n} más en la tienda`, more: true }]
  }
  const { v: valueW } = widths(size)
  const blockW = Math.min(avail, need(size))
  return {
    h: shown.length * lh,
    draw(y) {
      const x = (W - blockW) / 2
      const nameX = x + size * 1.25
      const nameMax = blockW - size * 1.25 - (hasValue ? valueW + size * 1.4 : 0)
      ctx.textBaseline = 'middle'
      shown.forEach((t, i) => {
        const cy = y + i * lh + lh / 2
        ctx.save()
        ctx.shadowColor = 'rgb(0 0 0 / 40%)'
        ctx.shadowOffsetY = 4
        if (t.more) {
          ctx.font = `600 ${size * 0.8}px ${BODY}`
          ctx.fillStyle = MUSTARD
          ctx.textAlign = 'left'
          ctx.fillText(t.name, x, cy + 2)
          ctx.restore()
          return
        }
        ctx.restore()
        checkMark(ctx, x + size * 0.45, cy, size * 0.45)
        ctx.save()
        ctx.shadowColor = 'rgb(0 0 0 / 40%)'
        ctx.shadowOffsetY = 4
        ctx.font = `700 ${size}px ${BODY}`
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'left'
        let label = t.name
        while (ctx.measureText(label).width > nameMax && label.length > 4) label = label.slice(0, -2).trimEnd() + '…'
        ctx.fillText(label, nameX, cy + 2)
        const nameEnd = nameX + ctx.measureText(label).width
        if (t.value) {
          ctx.font = `800 ${size}px ${DISPLAY}`
          ctx.fillStyle = MUSTARD
          ctx.textAlign = 'right'
          ctx.fillText(t.value, x + blockW, cy + 2)
          const valueStart = x + blockW - ctx.measureText(t.value).width
          // Puntos que unen el plato con su precio
          ctx.shadowColor = 'transparent'
          ctx.fillStyle = 'rgb(255 255 255 / 35%)'
          for (let dx = nameEnd + size * 0.35; dx < valueStart - size * 0.35; dx += size * 0.32) {
            ctx.beginPath()
            ctx.arc(dx, cy + size * 0.22, size * 0.05, 0, Math.PI * 2)
            ctx.fill()
          }
        }
        ctx.restore()
      })
    },
  }
}

/** Pasos numerados, o con emoji si el paso trae `icon`. */
function stepsBlock(ctx, W, raw) {
  const steps = raw.map((s) => (typeof s === 'string' ? { text: s } : s))
  const size = 50
  const lh = size * 1.25
  ctx.font = `700 ${size}px ${BODY}`
  const rows = steps.map((s) => wrapText(ctx, s.text, W - 330))
  const gap = 34
  const h = rows.reduce((a, r) => a + Math.max(110, r.length * lh), 0) + gap * (rows.length - 1)
  return {
    h,
    draw(y) {
      const x = 120
      let cy = y
      rows.forEach((lines, i) => {
        const rowH = Math.max(110, lines.length * lh)
        const mid = cy + rowH / 2
        ctx.beginPath()
        ctx.arc(x + 50, mid, 50, 0, Math.PI * 2)
        ctx.fillStyle = steps[i].icon ? 'rgb(255 255 255 / 14%)' : MUSTARD
        ctx.fill()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        if (steps[i].icon) {
          ctx.lineWidth = 4
          ctx.strokeStyle = MUSTARD
          ctx.stroke()
          // Opaco: con relleno transparente el emoji también saldría transparente
          ctx.fillStyle = '#fff'
          ctx.font = `52px ${EMOJI}`
          ctx.fillText(steps[i].icon, x + 50, mid + 4)
        } else {
          ctx.fillStyle = '#2a180d'
          ctx.font = `800 56px ${DISPLAY}`
          ctx.fillText(String(i + 1), x + 50, mid + 3)
        }
        ctx.font = `700 ${size}px ${BODY}`
        ctx.textAlign = 'left'
        ctx.fillStyle = '#fff'
        const ty = cy + (rowH - lines.length * lh) / 2 + lh / 2
        lines.forEach((l, j) => ctx.fillText(l, x + 140, ty + j * lh + 2))
        cy += rowH + gap
      })
    },
  }
}

function drawCover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height)
  const iw = img.width * s
  const ih = img.height * s
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih)
}

/** Foto redonda con aro blanco y mostaza, como el plato de la portada. */
function photoBlock(ctx, W, img, { price, badge, min = 320, max = 760 } = {}) {
  if (!img && !badge) return null
  return {
    flex: true,
    min,
    draw(y, h) {
      const d = Math.min(h, max)
      const r = d / 2 - 24
      const cx = W / 2
      const cy = y + h / 2
      if (img) {
        ctx.save()
        ctx.shadowColor = 'rgb(0 0 0 / 50%)'
        ctx.shadowBlur = 50
        ctx.shadowOffsetY = 24
        ctx.beginPath()
        ctx.arc(cx, cy, r + 24, 0, Math.PI * 2)
        ctx.fillStyle = MUSTARD
        ctx.fill()
        ctx.restore()
        ctx.beginPath()
        ctx.arc(cx, cy, r + 12, 0, Math.PI * 2)
        ctx.fillStyle = '#fff'
        ctx.fill()
        ctx.save()
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.clip()
        drawCover(ctx, img, cx - r, cy - r, r * 2, r * 2)
        ctx.restore()
      }
      const tag = price || badge
      if (tag) {
        const br = img ? Math.max(100, r * 0.36) : Math.min(h / 2 - 10, 230)
        const bx = img ? cx + r * 0.68 : cx
        const by = img ? cy + r * 0.62 : cy
        ctx.save()
        ctx.shadowColor = 'rgb(0 0 0 / 45%)'
        ctx.shadowBlur = 30
        ctx.shadowOffsetY = 12
        ctx.beginPath()
        ctx.arc(bx, by, br, 0, Math.PI * 2)
        ctx.fillStyle = RED
        ctx.fill()
        ctx.restore()
        ctx.lineWidth = 8
        ctx.strokeStyle = '#fff'
        ctx.stroke()
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        let size = br * 0.62
        ctx.font = `800 ${size}px ${DISPLAY}`
        while (ctx.measureText(tag).width > br * 1.6 && size > 20) ctx.font = `800 ${(size -= 4)}px ${DISPLAY}`
        ctx.fillText(tag, bx, by + 4)
      }
    },
  }
}

function waIcon(ctx, cx, cy, r) {
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = WA
  ctx.fill()
  ctx.lineWidth = r * 0.12
  ctx.strokeStyle = '#fff'
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.62, 0.75 * Math.PI, 2.6 * Math.PI)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.42, cy + r * 0.44)
  ctx.lineTo(cx - r * 0.58, cy + r * 0.72)
  ctx.lineTo(cx - r * 0.22, cy + r * 0.6)
  ctx.closePath()
  ctx.fillStyle = '#fff'
  ctx.fill()
  // Auricular
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(-0.6)
  roundRect(ctx, -r * 0.12, -r * 0.34, r * 0.24, r * 0.68, r * 0.1)
  ctx.fill()
  ctx.restore()
}

const FOOTER_H = 330

/** Código QR (módulos negros sobre blanco) que abre `text`, dentro de un cuadro blanco redondeado. */
function qrBlock(ctx, text, x, y, size) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  ctx.save()
  ctx.shadowColor = 'rgb(0 0 0 / 35%)'
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 8
  roundRect(ctx, x, y, size, size, 28)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.restore()
  // Margen blanco alrededor para que el lector lo encuentre fácil
  const pad = 22
  const cell = Math.floor((size - pad * 2) / n)
  const off = (size - cell * n) / 2
  ctx.fillStyle = '#1b120b'
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect(x + off + c * cell, y + off + r * cell, cell, cell)
    }
  }
}

/** Escribe `text` centrado en `cx`, achicando la letra hasta que quepa en `maxW`. */
function fitText(ctx, text, cx, cy, maxW, { weight = 800, size = 100, min = 30, family = DISPLAY } = {}) {
  let sz = size
  ctx.font = `${weight} ${sz}px ${family}`
  while (sz > min && ctx.measureText(text).width > maxW) {
    sz -= 2
    ctx.font = `${weight} ${sz}px ${family}`
  }
  ctx.fillText(text, cx, cy)
  return sz
}

function drawFooter(ctx, W, H, { phone, link, nequi }) {
  const y0 = H - FOOTER_H
  ctx.save()
  ctx.shadowColor = 'rgb(0 0 0 / 45%)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = -10
  ctx.beginPath()
  ctx.moveTo(0, y0 + 26)
  ctx.lineTo(W, y0)
  ctx.lineTo(W, H)
  ctx.lineTo(0, H)
  ctx.closePath()
  const g = ctx.createLinearGradient(0, y0, 0, H)
  g.addColorStop(0, '#e03131')
  g.addColorStop(1, '#a51d1d')
  ctx.fillStyle = g
  ctx.fill()
  ctx.restore()

  // QR a la derecha; los datos de contacto ocupan el resto
  const qrSize = 252
  const qrX = W - 54 - qrSize
  const qrY = y0 + 44
  if (link) qrBlock(ctx, link, qrX, qrY, qrSize)
  const left = 48
  const right = link ? qrX - 36 : W - 48
  const cx = (left + right) / 2
  const maxW = right - left

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = MUSTARD
  fitText(ctx, 'PEDIDOS POR WHATSAPP', cx, y0 + 80, maxW, { size: 44 })

  // Teléfono con el ícono de WhatsApp, del tamaño que quepa
  const iconGap = 22
  let size = 100
  ctx.font = `800 ${size}px ${DISPLAY}`
  while (size > 60 && size + iconGap + ctx.measureText(phone).width > maxW) {
    size -= 2
    ctx.font = `800 ${size}px ${DISPLAY}`
  }
  const iconR = size / 2
  const total = iconR * 2 + iconGap + ctx.measureText(phone).width
  const x = cx - total / 2
  waIcon(ctx, x + iconR, y0 + 172, iconR)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  ctx.save()
  ctx.shadowColor = 'rgb(0 0 0 / 30%)'
  ctx.shadowOffsetY = 5
  ctx.fillText(phone, x + iconR * 2 + iconGap, y0 + 178)
  ctx.restore()

  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgb(255 255 255 / 92%)'
  if (link) {
    fitText(ctx, `Escanea o entra a ${prettyLink(link)}`, cx, y0 + 258, maxW, { weight: 600, size: 34, min: 24, family: BODY })
    if (nequi) {
      ctx.fillStyle = MUSTARD
      fitText(ctx, 'Pagos por Nequi', cx, y0 + 300, maxW, { weight: 700, size: 30, min: 22, family: BODY })
    }
  } else {
    fitText(ctx, nequi ? 'Pagos por Nequi' : '', cx, y0 + 268, maxW, { weight: 600, size: 40, min: 24, family: BODY })
  }
}

/** Dibuja la pieza en un canvas nuevo. `scale` < 1 para miniaturas. */
export async function renderPost(store, template, { product, scale = 1, extra } = {}) {
  await fontsReady()
  const d = template.data ? template.data(store) : {}
  const spec = template.spec(store, d, product, extra)
  const W = POST_W
  const H = POST_H
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * scale)
  canvas.height = Math.round(H * scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)

  const photoSrc = spec.photo ? sized(fullUrl(spec.photo), 1080) : ''
  const img = await loadImage(photoSrc)

  drawWood(ctx, W, H)
  const logo = store.config.logoStyle !== 'emoji' ? await loadImage(LOGO_SRC) : null
  const top = 90 + brandSign(ctx, W, 90, store.config.name, store.config.logoEmoji || '🔥', logo) + 56
  const bottom = H - FOOTER_H - 50

  const blocks = [ribbonBlock(ctx, W, spec.ribbon)]
  const layout = spec.layout || 'list'
  const title = titleBlock(ctx, W, spec.title, layout === 'photo' ? 2 : 3)
  const sub = spec.subtitle ? paragraphBlock(ctx, W, spec.subtitle) : null

  if (layout === 'photo') {
    blocks.push(photoBlock(ctx, W, img, { price: spec.price, min: 420, max: 820 }), title, sub)
  } else {
    blocks.push(title, sub)
    if (layout === 'steps') blocks.push(stepsBlock(ctx, W, spec.steps))
    if (layout === 'list') {
      const used = blocks.filter(Boolean).reduce((a, b) => a + b.h, 0) + 40 * blocks.length
      blocks.push(listBlock(ctx, W, spec.list || [], bottom - top - used - 40))
    }
    blocks.push(photoBlock(ctx, W, img, { badge: spec.badge, min: 250, max: 640 }))
  }

  // Apilar: los bloques fijos miden lo suyo, la foto (flex) usa lo que sobre
  let list = blocks.filter(Boolean)
  const GAP = 44
  const fixed = () => list.filter((b) => !b.flex).reduce((a, b) => a + b.h, 0) + GAP * (list.length - 1)
  let free = bottom - top - fixed()
  const flex = list.find((b) => b.flex)
  if (flex && free < flex.min) {
    list = list.filter((b) => b !== flex)
    free = bottom - top - fixed()
  }
  const hasFlex = list.some((b) => b.flex)
  let y = top + (hasFlex ? 0 : Math.max(0, free) / 2)
  list.forEach((b) => {
    const h = b.flex ? free : b.h
    b.draw(y, h)
    y += h + GAP
  })

  drawFooter(ctx, W, H, { phone: campaignPhone(store.config), link: campaignLink(store.config), nequi: store.config.payments?.nequi })
  return canvas
}

export const canvasToBlob = (canvas, quality = 0.9) =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('imagen'))), 'image/jpeg', quality))

/** Datos de la plantilla para armar el texto sugerido. */
export function captionFor(store, template, product, extra) {
  const d = template.data ? template.data(store) : {}
  return template.caption(store, d, campaignLink(store.config), product, extra)
}

export const templateEmpty = (store, template) => (template.data ? template.data(store).empty : false)
