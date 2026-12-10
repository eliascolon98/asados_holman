// Avisos del panel: campanita (sin archivos de audio), notificación del
// navegador y pantalla siempre encendida para la tablet de la cocina.

let ctx
const listeners = new Set()
export const audioReady = () => ctx?.state === 'running'
export const onAudioReady = (fn) => (listeners.add(fn), () => listeners.delete(fn))

// Los navegadores solo dejan sonar audio después de que la persona toca la página
function unlock() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)()
    ctx.resume().then(() => listeners.forEach((fn) => fn()))
  } catch {
    /* navegador sin Web Audio */
  }
}
if (typeof window !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, unlock, { passive: true })
}

/** Campanita de dos tonos, repetida dos veces. */
export function chime() {
  if (!audioReady()) return false
  const now = ctx.currentTime
  const master = ctx.createGain()
  master.gain.value = 0.9
  master.connect(ctx.destination)
  ;[0, 0.55].forEach((offset) => {
    ;[
      [988, 0],
      [1319, 0.14],
    ].forEach(([freq, delay]) => {
      const t = now + offset + delay
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.5, t + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
      osc.connect(gain).connect(master)
      osc.start(t)
      osc.stop(t + 1)
    })
  })
  return true
}

/* ---------------- Notificaciones del navegador ---------------- */
export const notifySupported = () => typeof Notification !== 'undefined'
export const notifyAllowed = () => notifySupported() && Notification.permission === 'granted'
export async function askNotify() {
  if (!notifySupported()) return false
  return (await Notification.requestPermission()) === 'granted'
}
export function notify(title, body, tag = 'pedido-nuevo') {
  if (!notifyAllowed() || document.visibilityState === 'visible') return
  try {
    const n = new Notification(title, { body, icon: '/icon-192.png', tag, renotify: true })
    n.onclick = () => (window.focus(), n.close())
  } catch {
    /* algunos celulares solo permiten notificaciones desde una app instalada */
  }
}

/* ---------------- Pantalla siempre encendida ---------------- */
export const wakeSupported = () => 'wakeLock' in navigator
let lock
let wanted = false
async function acquire() {
  try {
    lock = await navigator.wakeLock.request('screen')
  } catch {
    lock = null
  }
}
if (typeof document !== 'undefined') {
  // El navegador la suelta al cambiar de pestaña: se pide otra vez al volver
  document.addEventListener('visibilitychange', () => wanted && document.visibilityState === 'visible' && acquire())
}
export async function keepAwake(on) {
  wanted = on
  if (!wakeSupported()) return false
  if (on) await acquire()
  else {
    await lock?.release()
    lock = null
  }
  return !on || Boolean(lock)
}

/** Sonido corto para el juego (no suena si el audio aún no está activo). */
export function tone(freq = 660, dur = 0.12, type = 'sine', vol = 0.25, slideTo) {
  if (!audioReady()) return
  const t = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
  gain.gain.setValueAtTime(vol, t)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}
