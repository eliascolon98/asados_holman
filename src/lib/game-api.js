// Códigos de juego y cupones. Con Supabase todo se valida en el servidor
// (supabase/juego.sql); sin Supabase se imitan las mismas reglas en este
// navegador, solo para probar.
import { CLOUD, getSupabase, headers, SUPABASE_URL } from './supabase'

/* ---------------- Códigos ---------------- */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // sin 0/O, 1/I/L para que no se confundan

export function newGameCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}
export const normalizeCode = (c = '') => c.toUpperCase().replace(/[^A-Z0-9]/g, '')
export const prettyCode = (c = '') => {
  const n = normalizeCode(c)
  return n.length === 8 ? `${n.slice(0, 4)}-${n.slice(4)}` : n
}

/* ---------------- Llamadas al servidor ---------------- */
async function rpc(fn, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { ...headers(), 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) throw new Error(`rpc ${fn}: ${res.status}`)
  return res.json()
}

/* ---------------- Imitación local (sin Supabase) ---------------- */
const LOCAL = 'almuerzos:juego'
const readJSON = (k, f) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? f
  } catch {
    return f
  }
}
const db = () => readJSON(LOCAL, { partidas: {}, cupones: {} })
const save = (d) => localStorage.setItem(LOCAL, JSON.stringify(d))
const premio = (score, cfg) =>
  Math.max(0, ...(cfg?.tiers || []).filter((t) => t.score > 0 && t.pct > 0 && score >= t.score).map((t) => t.pct))
const couponOut = (c) => (c ? { code: c.code, pct: c.pct, expires_at: c.expires_at } : null)

function localEstado(code, cfg) {
  if (cfg?.enabled === false) return { ok: false, reason: 'off' }
  const ped = readJSON('almuerzos:orders', []).find((o) => o.game_code === code)
  if (!ped) return { ok: false, reason: 'invalid' }
  const status = ped.status || 'nuevo'
  if (status === 'cancelado') return { ok: false, reason: 'cancelled' }
  if (status === 'nuevo') return { ok: false, reason: 'pending', order: ped.code }
  const max = Math.max(1, cfg?.attempts || 3)
  const d = db()
  const par = d.partidas[code] || { attempts: 0, best: 0 }
  const cup = Object.values(d.cupones).find((c) => c.game_code === code)
  if (par.attempts >= max) return { ok: false, reason: 'used', best: par.best, coupon: couponOut(cup), order: ped.code }
  return { ok: true, order: ped.code, attempts_left: max - par.attempts, attempts: max, best: par.best, coupon: couponOut(cup) }
}

/* ---------------- API ---------------- */

/** ¿Este código puede jugar por premio? */
export async function gameStatus(code, cfg) {
  const c = normalizeCode(code)
  return CLOUD ? rpc('juego_estado', { p_code: c }) : localEstado(c, cfg)
}

/** Empieza un intento por premio. */
export async function gameStart(code, cfg) {
  const c = normalizeCode(code)
  if (CLOUD) return rpc('juego_iniciar', { p_code: c })
  const st = localEstado(c, cfg)
  if (!st.ok) return st
  const d = db()
  d.partidas[c] = { ...(d.partidas[c] || { attempts: 0, best: 0 }), started_at: Date.now() }
  save(d)
  return st
}

/** Termina el intento: el servidor guarda el puntaje y entrega el cupón si lo ganó. */
export async function gameFinish(code, score, cfg) {
  const c = normalizeCode(code)
  if (CLOUD) return rpc('juego_terminar', { p_code: c, p_score: score })
  const st = localEstado(c, cfg)
  if (!st.ok) return st
  const d = db()
  const par = d.partidas[c]
  if (!par?.started_at) return { ok: false, reason: 'not_started' }
  const allowed = Math.floor(((Date.now() - par.started_at) / 1000) * 1.3) + 2
  const s = Math.min(Math.max(0, score), allowed, 500)
  par.attempts += 1
  par.best = Math.max(par.best, s)
  par.started_at = null
  let cup = Object.values(d.cupones).find((x) => x.game_code === c)
  const pct = premio(par.best, cfg)
  if (pct > 0) {
    if (!cup) {
      const code6 = newGameCode().slice(0, 6)
      cup = { code: `FOGON-${code6}`, game_code: c, pct, expires_at: new Date(Date.now() + (cfg?.validDays || 30) * 86400000).toISOString(), used_at: null }
      d.cupones[cup.code] = cup
    } else if (!cup.used_at && pct > cup.pct) cup.pct = pct
  }
  save(d)
  return { ok: true, score: s, best: par.best, attempts_left: Math.max(0, st.attempts - par.attempts), coupon: couponOut(cup) }
}

/** ¿El cupón sirve todavía? */
export async function couponCheck(code) {
  const c = (code || '').trim().toUpperCase()
  if (!c) return { ok: false, reason: 'invalid' }
  if (CLOUD) return rpc('cupon_validar', { p_code: c })
  const cup = db().cupones[c]
  if (!cup) return { ok: false, reason: 'invalid' }
  if (cup.used_at) return { ok: false, reason: 'used' }
  if (new Date(cup.expires_at) < new Date()) return { ok: false, reason: 'expired' }
  return { ok: true, ...couponOut(cup) }
}

/** Canjea el cupón en un pedido (una sola vez). No hace esperar al cliente. */
export function couponSpend(code, orderId) {
  const c = (code || '').trim().toUpperCase()
  if (CLOUD) {
    fetch(`${SUPABASE_URL}/rest/v1/rpc/cupon_usar`, {
      method: 'POST',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_code: c, p_pedido: orderId }),
      keepalive: true,
    }).catch(() => {})
    return
  }
  const d = db()
  if (d.cupones[c]) {
    d.cupones[c].used_at = new Date().toISOString()
    d.cupones[c].used_in = orderId
    save(d)
  }
}

/** Para el admin: cómo va el juego de un pedido y si su cupón ya se usó. */
export async function gameInfo(code) {
  const c = normalizeCode(code)
  if (!c) return null
  if (!CLOUD) {
    const d = db()
    return { partida: d.partidas[c] || null, cupon: Object.values(d.cupones).find((x) => x.game_code === c) || null }
  }
  const sb = await getSupabase()
  const [{ data: partida }, { data: cupon }] = await Promise.all([
    sb.from('juego_partidas').select('attempts,best').eq('game_code', c).maybeSingle(),
    sb.from('cupones').select('code,pct,expires_at,used_at,used_in').eq('game_code', c).maybeSingle(),
  ])
  return { partida, cupon }
}

/** Mensaje para cada motivo por el que no se puede jugar por premio. */
export const REASONS = {
  invalid: 'Ese código no existe. Revísalo en el mensaje de tu pedido.',
  pending: 'Tu código se activa apenas el restaurante confirme tu pedido. Mientras tanto puedes practicar 😉',
  cancelled: 'Ese pedido fue cancelado, así que el código no tiene premio.',
  expired: 'Este código ya venció (dura 7 días desde el pedido).',
  used: 'Ya usaste todos los intentos de este código.',
  off: 'Los premios del juego no están activos en este momento.',
  not_started: 'No pudimos registrar tu intento. Revisa tu conexión.',
  error: 'No pudimos revisar el código. Revisa tu conexión e inténtalo otra vez.',
}
