// Piezas de la campaña "Del fogón a tu mesa" para estados de WhatsApp e historias
// (1080 × 1920). Se dibujan en un <canvas> con los platos de la tienda y el
// estilo de los menús impresos: madera, cinta roja, mostaza y el número abajo.
import { availableToday, DAYS, money, prettyTime } from './format'
import { fullUrl, sized } from './images'
import { isDrinkCategory } from './store'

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

function dishes(store, test) {
  const cats = store.categories.filter(test)
  const ids = new Set(cats.map((c) => c.id))
  const all = store.products.filter((p) => ids.has(p.categoryId))
  const today = all.filter((p) => p.available && availableToday(p))
  return { today, all, list: today.length ? today : all, empty: !today.length }
}

const imageOf = (store, p) => p?.image || store.config.defaultFoodImage

/**
 * Las plantillas del banco. Cada una sabe si aplica a esta tienda (`when`),
 * qué dibujar (`spec`) y el texto sugerido para acompañarla (`caption`).
 */
export const TEMPLATES = [
  {
    id: 'menu',
    name: 'Menú del día',
    hint: 'Los almuerzos disponibles hoy',
    when: () => true,
    data: (s) => dishes(s, (c) => !isDrinkCategory(c) && !isBreakfast(c)),
    spec: (s, d) => {
      const day = new Date().getDay()
      const h = s.config.schedule?.[day]
      return {
        ribbon: 'MENÚ DEL DÍA',
        title: 'Hoy en el *fogón*',
        subtitle: h?.open ? `${DAYS[day]} · de ${prettyTime(h.from)} a ${prettyTime(h.to)}` : DAYS[day],
        list: d.list.map((p) => p.name),
        photo: s.config.heroImage,
      }
    },
    caption: (s, d, link) =>
      `¡Buenos días! ☀️ Hoy en el fogón:\n${d.list
        .slice(0, 8)
        .map((p) => `✅ ${p.name}`)
        .join('\n')}\nPide temprano y almuerza a tiempo 👉 ${link}`,
  },
  {
    id: 'plato',
    name: 'Plato estrella',
    hint: 'Un plato con su foto y precio',
    pickProduct: true,
    when: (s) => s.products.length > 0,
    data: (s) => dishes(s, (c) => !isDrinkCategory(c)),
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
    id: 'desayuno',
    name: 'Desayunos',
    hint: 'Para publicar temprano',
    when: (s) => s.categories.some(isBreakfast),
    data: (s) => dishes(s, isBreakfast),
    spec: (s, d) => ({
      ribbon: 'DESAYUNOS',
      title: '¿Ya *desayunaste?*',
      subtitle: 'Calientito y con sabor casero',
      list: d.list.map((p) => p.name),
      photo: imageOf(s, d.list.find((p) => p.image)),
    }),
    caption: (s, d, link) =>
      `☕ ¿Ya desayunaste? Hoy hay ${d.list
        .slice(0, 6)
        .map((p) => p.name.toLowerCase())
        .join(', ')}.\nPide y te lo llevamos calientito 👉 ${link}`,
  },
  {
    id: 'pescado',
    name: 'Viernes de pescado',
    hint: 'Pescado frito entero',
    when: (s) => s.categories.some(isFish),
    data: (s) => dishes(s, isFish),
    spec: (s, d) => ({
      ribbon: 'VIERNES DE PESCADO',
      title: 'Pescado frito *entero*',
      subtitle: 'Crocante, con limón y patacón',
      list: d.list.map((p) => p.name),
      photo: imageOf(s, d.list.find((p) => p.image)),
    }),
    caption: (s, d, link) =>
      `🐟 Viernes de pescado frito: ${d.list.map((p) => p.name.toLowerCase()).join(', ')}.\nSe acaba rápido, aparta el tuyo 👉 ${link}`,
  },
  {
    id: 'alcanzas',
    name: 'Todavía alcanzas',
    hint: 'Para la tarde, si queda comida',
    when: () => true,
    data: (s) => dishes(s, (c) => !isDrinkCategory(c) && !isBreakfast(c)),
    spec: (s, d) => ({
      ribbon: '¡TODAVÍA ALCANZAS!',
      title: 'Quedan pocas *porciones*',
      subtitle: 'Pide ya y te lo llevamos',
      list: d.list.slice(0, 4).map((p) => p.name),
      photo: imageOf(s, d.list.find((p) => p.image)),
    }),
    caption: (s, d, link) =>
      `⏰ ¡Todavía alcanzas! Quedan pocas porciones de ${d.list
        .slice(0, 2)
        .map((p) => p.name.toLowerCase())
        .join(' y ')}.\nPídelo ya 👉 ${link}`,
  },
  {
    id: 'lanzamiento',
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
    id: 'chispa',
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

function drawWood(ctx, W, H) {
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

function brandSign(ctx, W, y, name, emoji) {
  ctx.font = `800 64px ${DISPLAY}`
  const tw = ctx.measureText(name).width
  const w = Math.min(W - 100, tw + 200)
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
  ctx.font = `60px ${EMOJI}`
  ctx.fillText(emoji, x + 46, y + h / 2 + 4)
  ctx.font = `800 64px ${DISPLAY}`
  ctx.lineWidth = 8
  ctx.strokeStyle = '#2a180d'
  ctx.lineJoin = 'round'
  const tx = x + 130
  const fit = Math.min(1, (w - 170) / tw)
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

/** Lista con checks mostaza; achica la letra o resume con "+N más" si no cabe. */
function listBlock(ctx, W, items, maxH) {
  if (!items.length) return null
  let size = 60
  let shown = items
  const fits = () => {
    const lh = size * 1.42
    return shown.length * lh <= maxH
  }
  while (size > 44 && !fits()) size -= 2
  // Que el plato más largo quepa en una línea antes de recortarlo
  const longest = (sz) => {
    ctx.font = `700 ${sz}px ${BODY}`
    return Math.max(...items.map((t) => ctx.measureText(t).width))
  }
  while (size > 44 && longest(size) > W - 300) size -= 2
  if (!fits()) {
    const lh = size * 1.42
    const n = Math.max(1, Math.floor(maxH / lh) - 1)
    shown = [...items.slice(0, n), `+ ${items.length - n} más en la tienda`]
  }
  const lh = size * 1.42
  ctx.font = `700 ${size}px ${BODY}`
  const textW = Math.min(W - 260, Math.max(...shown.map((t) => ctx.measureText(t).width)))
  const blockW = textW + size * 1.5
  return {
    h: shown.length * lh,
    draw(y) {
      const x = (W - blockW) / 2
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      shown.forEach((t, i) => {
        const cy = y + i * lh + lh / 2
        const more = t.startsWith('+ ')
        if (!more) checkMark(ctx, x + size * 0.45, cy, size * 0.45)
        ctx.font = `${more ? 600 : 700} ${more ? size * 0.8 : size}px ${BODY}`
        ctx.fillStyle = more ? MUSTARD : '#fff'
        ctx.save()
        ctx.shadowColor = 'rgb(0 0 0 / 40%)'
        ctx.shadowOffsetY = 4
        let label = t
        while (ctx.measureText(label).width > textW && label.length > 4) label = label.slice(0, -2) + '…'
        ctx.fillText(label, x + (more ? 0 : size * 1.25), cy + 2)
        ctx.restore()
      })
    },
  }
}

function stepsBlock(ctx, W, steps) {
  const size = 50
  const lh = size * 1.25
  ctx.font = `700 ${size}px ${BODY}`
  const rows = steps.map((s) => wrapText(ctx, s, W - 330))
  const gap = 34
  const h = rows.reduce((a, r) => a + Math.max(110, r.length * lh), 0) + gap * (rows.length - 1)
  return {
    h,
    draw(y) {
      const x = 120
      let cy = y
      rows.forEach((lines, i) => {
        const rowH = Math.max(110, lines.length * lh)
        ctx.beginPath()
        ctx.arc(x + 50, cy + rowH / 2, 50, 0, Math.PI * 2)
        ctx.fillStyle = MUSTARD
        ctx.fill()
        ctx.fillStyle = '#2a180d'
        ctx.font = `800 56px ${DISPLAY}`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(i + 1), x + 50, cy + rowH / 2 + 3)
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

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = MUSTARD
  ctx.font = `800 44px ${DISPLAY}`
  ctx.fillText('PEDIDOS POR WHATSAPP', W / 2, y0 + 78)

  ctx.font = `800 104px ${DISPLAY}`
  const pw = ctx.measureText(phone).width
  const iconR = 50
  const total = iconR * 2 + 26 + pw
  const x = (W - total) / 2
  waIcon(ctx, x + iconR, y0 + 170, iconR)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  ctx.save()
  ctx.shadowColor = 'rgb(0 0 0 / 30%)'
  ctx.shadowOffsetY = 5
  ctx.fillText(phone, x + iconR * 2 + 26, y0 + 176)
  ctx.restore()

  ctx.textAlign = 'center'
  ctx.font = `600 40px ${BODY}`
  ctx.fillStyle = 'rgb(255 255 255 / 92%)'
  ctx.fillText(`${prettyLink(link)}${nequi ? '  ·  Pagos por Nequi' : ''}`, W / 2, y0 + 268)
}

/** Dibuja la pieza en un canvas nuevo. `scale` < 1 para miniaturas. */
export async function renderPost(store, template, { product, scale = 1 } = {}) {
  await fontsReady()
  const d = template.data ? template.data(store) : {}
  const spec = template.spec(store, d, product)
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
  const top = 90 + brandSign(ctx, W, 90, store.config.name, store.config.logoEmoji || '🔥') + 56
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
export function captionFor(store, template, product) {
  const d = template.data ? template.data(store) : {}
  return template.caption(store, d, campaignLink(store.config), product)
}

export const templateEmpty = (store, template) => (template.data ? template.data(store).empty : false)
