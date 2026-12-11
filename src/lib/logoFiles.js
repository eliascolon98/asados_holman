// Archivos del logo para descargar desde Marca: foto de perfil de WhatsApp,
// insignia sola (fondo transparente) y logo horizontal con el nombre.
import { canvasToBlob, drawWood, loadImage, LOGO_SRC } from './posts'

const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif'

async function ready() {
  await Promise.all([document.fonts.load(`800 120px ${DISPLAY}`)]).catch(() => {})
  const logo = await loadImage(LOGO_SRC)
  if (!logo) throw new Error('logo')
  return logo
}

const canvas = (w, h) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')]
}

/** Foto de perfil de WhatsApp: la insignia sobre madera (WhatsApp la recorta en círculo). */
export async function profilePng() {
  const logo = await ready()
  const [c, ctx] = canvas(1080, 1080)
  drawWood(ctx, 1080, 1080)
  ctx.shadowColor = 'rgb(0 0 0 / 45%)'
  ctx.shadowBlur = 50
  ctx.shadowOffsetY = 18
  ctx.drawImage(logo, 160, 150, 760, 760)
  return canvasToBlob(c, 0.95)
}

/** La insignia sola, con fondo transparente. */
export async function badgePng() {
  const logo = await ready()
  const [c, ctx] = canvas(1024, 1024)
  ctx.drawImage(logo, 0, 0, 1024, 1024)
  return new Promise((r) => c.toBlob(r, 'image/png'))
}

/** Logo horizontal: insignia + "El Fogón de Jholman" sobre fondo café oscuro. */
export async function horizontalPng(name = 'El Fogón de Jholman') {
  const logo = await ready()
  // "El Fogón" arriba y "de Jholman" abajo, si el nombre tiene esa forma
  const m = name.match(/^(.*?)\s+(de\s+.+)$/i)
  const main = m ? m[1] : name
  const sub = m ? m[2] : ''
  const [, pctx] = canvas(10, 10)
  pctx.font = `800 150px ${DISPLAY}`
  const mainW = pctx.measureText(main).width
  pctx.font = `800 76px ${DISPLAY}`
  const subW = sub ? pctx.measureText(sub).width : 0
  const tw = Math.max(mainW, subW)
  const H = 440
  const W = Math.round(60 + 320 + 50 + tw + 80)
  const [c, ctx] = canvas(W, H)
  ctx.fillStyle = '#2a180d'
  ctx.beginPath()
  ctx.roundRect(0, 0, W, H, 60)
  ctx.fill()
  ctx.drawImage(logo, 60, 60, 320, 320)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  const x = 60 + 320 + 50
  // La primera palabra en blanco y el resto en mostaza: "El" + "Fogón"
  ctx.font = `800 150px ${DISPLAY}`
  const words = main.split(' ')
  const first = words.length > 1 ? words[0] + ' ' : ''
  ctx.fillStyle = '#fff'
  ctx.fillText(first, x, sub ? 230 : 270)
  ctx.fillStyle = '#F5B800'
  ctx.fillText(words.length > 1 ? words.slice(1).join(' ') : main, x + ctx.measureText(first).width, sub ? 230 : 270)
  if (sub) {
    ctx.font = `800 76px ${DISPLAY}`
    ctx.fillStyle = '#F5B800'
    ctx.fillText(sub, x + 4, 330)
  }
  return new Promise((r) => c.toBlob(r, 'image/png'))
}

export function download(blob, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
