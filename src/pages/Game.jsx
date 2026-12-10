// Mini juego "Chispa": una llamita que vuela entre torres de ollas.
// Se abre desde el link del mensaje de WhatsApp (#/juego?p=<pedido>) y
// premia con un cupón para el próximo pedido según el puntaje.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Check, Copy, Loader2, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { useStore } from '../lib/store'
import { tone } from '../lib/alerts'
import { loadBest, loadCoupon, maxPct, nextTier, rememberCoupon, saveBest, sortTiers } from '../lib/coupon'
import { gameFinish, gameStart, gameStatus, normalizeCode, prettyCode, REASONS } from '../lib/game-api'
import { vibrate } from '../lib/format'
import '../styles/game.css'

/* ---------------- Motor ---------------- */
const H = 640 // alto lógico del mundo (el ancho depende de la pantalla)
const GROUND = 74
const R = 17 // radio de Chispa
const GRAVITY = 1750
const FLAP = -540
const MAX_FALL = 920
const POT_W = 84
const POT_H = 48
const SPACING = 250

const rand = (a, b) => a + Math.random() * (b - a)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

function shade(hex, amt) {
  const n = parseInt(hex.replace('#', ''), 16)
  const f = (c) => clamp(Math.round(c + (amt > 0 ? (255 - c) * amt : c * amt)), 0, 255)
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`
}

function newWorld(W) {
  return { W, phase: 'ready', t: 0, y: H * 0.2, vy: 0, x: Math.min(W * 0.3, 150), pots: [], score: 0, sparks: [], steam: [], pops: [], shake: 0, scroll: 0, deadAt: 0 }
}

const speedFor = (score) => Math.min(300, 180 + score * 3.6)
const gapFor = (score) => Math.max(138, 205 - score * 1.6)

function spawn(w) {
  const gap = gapFor(w.score)
  const margin = 70
  const center = rand(margin + gap / 2, H - GROUND - margin - gap / 2)
  w.pots.push({ x: w.W + 20, top: center - gap / 2, bottom: center + gap / 2, passed: false })
}

function hits(w) {
  const r = R * 0.78 // un poco de tolerancia: se siente más justo
  if (w.y + r > H - GROUND) return true
  for (const p of w.pots) {
    if (w.x + r < p.x + 6 || w.x - r > p.x + POT_W - 6) continue
    if (w.y - r < p.top || w.y + r > p.bottom) return true
  }
  return false
}

/* ---------------- Dibujo ---------------- */
function drawBackground(ctx, w, brand) {
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#fff4e6')
  g.addColorStop(1, '#ffe0c2')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w.W, H)

  // Baldosas de la cocina (se mueven lento)
  const tile = 46
  const off = -(w.scroll * 0.25) % tile
  ctx.strokeStyle = 'rgba(214, 160, 120, 0.18)'
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let x = off; x < w.W; x += tile) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, H - GROUND)
  }
  for (let y = 0; y < H - GROUND; y += tile) {
    ctx.moveTo(0, y)
    ctx.lineTo(w.W, y)
  }
  ctx.stroke()

  // Vapor
  for (const s of w.steam) {
    ctx.fillStyle = `rgba(255,255,255,${s.a})`
    ctx.beginPath()
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
    ctx.fill()
  }

  // Mesón de madera
  const gy = H - GROUND
  const wood = ctx.createLinearGradient(0, gy, 0, H)
  wood.addColorStop(0, '#c98a55')
  wood.addColorStop(1, '#8f5a32')
  ctx.fillStyle = wood
  ctx.fillRect(0, gy, w.W, GROUND)
  ctx.fillStyle = shade(brand, -0.15)
  ctx.fillRect(0, gy, w.W, 8)
  ctx.strokeStyle = 'rgba(80, 45, 20, 0.25)'
  ctx.lineWidth = 2
  const step = 60
  const woff = -w.scroll % step
  ctx.beginPath()
  for (let x = woff; x < w.W + step; x += step) {
    ctx.moveTo(x, gy + 22)
    ctx.lineTo(x + 34, gy + 22)
    ctx.moveTo(x + 20, gy + 46)
    ctx.lineTo(x + 50, gy + 46)
  }
  ctx.stroke()
}

/** Una olla esmaltada. `lid`: tapa con perilla hacia el hueco. `flip`: torre de arriba. */
function drawPot(ctx, x, y, brand, { lid = false, flip = false } = {}) {
  ctx.save()
  if (flip) {
    ctx.translate(0, y * 2 + POT_H)
    ctx.scale(1, -1)
  }
  const bx = x + 8
  const bw = POT_W - 16
  // Asas
  ctx.fillStyle = '#3b3530'
  ctx.beginPath()
  ctx.roundRect(x, y + 14, 12, 10, 4)
  ctx.roundRect(x + POT_W - 12, y + 14, 12, 10, 4)
  ctx.fill()
  // Cuerpo
  const g = ctx.createLinearGradient(bx, 0, bx + bw, 0)
  g.addColorStop(0, shade(brand, -0.35))
  g.addColorStop(0.35, shade(brand, 0.15))
  g.addColorStop(1, shade(brand, -0.4))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.roundRect(bx, y + 6, bw, POT_H - 8, [4, 4, 12, 12])
  ctx.fill()
  // Borde crema
  ctx.fillStyle = '#fff3e3'
  ctx.beginPath()
  ctx.roundRect(bx - 3, y + 2, bw + 6, 8, 4)
  ctx.fill()
  // Brillo
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  ctx.fillRect(bx + 10, y + 14, 6, POT_H - 22)
  if (lid) {
    ctx.fillStyle = shade(brand, -0.2)
    ctx.beginPath()
    ctx.ellipse(x + POT_W / 2, y + 2, bw / 2 + 2, 7, 0, Math.PI, 0)
    ctx.fill()
    ctx.fillStyle = '#3b3530'
    ctx.beginPath()
    ctx.roundRect(x + POT_W / 2 - 7, y - 10, 14, 7, 3)
    ctx.fill()
  }
  ctx.restore()
}

function drawPots(ctx, w, brand) {
  for (const p of w.pots) {
    // Torre de abajo: desde el hueco hacia el mesón
    let first = true
    for (let y = p.bottom + 10; y < H - GROUND; y += POT_H) {
      drawPot(ctx, p.x, y, brand, { lid: first })
      first = false
    }
    // Torre de arriba: desde el hueco hacia el techo, volteada
    first = true
    for (let y = p.top - POT_H - 10; y > -POT_H; y -= POT_H) {
      drawPot(ctx, p.x, y, brand, { lid: first, flip: true })
      first = false
    }
  }
}

function drawChispa(ctx, w) {
  const { x, y, t } = w
  const rot = w.phase === 'ready' ? Math.sin(t * 3) * 0.08 : clamp(w.vy / 900, -0.45, 1.1)
  const wob = Math.sin(t * 18) * 2.5
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  // Resplandor
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, R * 2.6)
  glow.addColorStop(0, 'rgba(255, 190, 80, 0.45)')
  glow.addColorStop(1, 'rgba(255, 190, 80, 0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(0, 0, R * 2.6, 0, Math.PI * 2)
  ctx.fill()
  // Llama exterior (la punta se va hacia atrás, como si volara)
  const flame = (s, c1, c2) => {
    const g = ctx.createRadialGradient(0, R * 0.4 * s, 2, 0, 0, R * 1.8 * s)
    g.addColorStop(0, c1)
    g.addColorStop(1, c2)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(-R * 1.25 * s, -R * 1.75 * s + wob)
    ctx.bezierCurveTo(-R * 0.2 * s, -R * 1.2 * s, R * 1.25 * s, -R * 0.6 * s, R * 1.05 * s, R * 0.45 * s)
    ctx.bezierCurveTo(R * 0.85 * s, R * 1.2 * s, -R * 0.85 * s, R * 1.2 * s, -R * 1.05 * s, R * 0.45 * s)
    ctx.bezierCurveTo(-R * 1.25 * s, -R * 0.2 * s, -R * 0.6 * s, -R * 0.7 * s, -R * 1.25 * s, -R * 1.75 * s + wob)
    ctx.fill()
  }
  flame(1, '#ffb21a', '#e4572e')
  flame(0.62, '#fff4a8', '#ffb21a')
  // Ojos
  const dead = w.phase === 'dying' || w.phase === 'over'
  for (const ex of [-5, 6]) {
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.ellipse(ex, -1, 4.2, 5, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = ctx.fillStyle = '#2a1a12'
    if (dead) {
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(ex - 2.5, -3.5)
      ctx.lineTo(ex + 2.5, 1.5)
      ctx.moveTo(ex + 2.5, -3.5)
      ctx.lineTo(ex - 2.5, 1.5)
      ctx.stroke()
    } else {
      ctx.beginPath()
      ctx.arc(ex + 1.4, 0, 2.3, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // Cachetes y boca
  ctx.fillStyle = 'rgba(228, 87, 46, 0.45)'
  ctx.beginPath()
  ctx.arc(-9, 6, 2.6, 0, Math.PI * 2)
  ctx.arc(11, 6, 2.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#2a1a12'
  ctx.lineWidth = 1.8
  ctx.beginPath()
  if (dead) ctx.arc(1, 11, 3, Math.PI * 1.15, Math.PI * 1.85)
  else ctx.arc(1, 6, 3.2, Math.PI * 0.15, Math.PI * 0.85)
  ctx.stroke()
  ctx.restore()
}

function drawFx(ctx, w) {
  for (const s of w.sparks) {
    ctx.fillStyle = `rgba(255, ${140 + s.hue}, 40, ${s.life})`
    ctx.beginPath()
    ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.textAlign = 'center'
  ctx.font = '800 22px "Bricolage Grotesque", system-ui, sans-serif'
  for (const p of w.pops) {
    ctx.fillStyle = `rgba(228, 87, 46, ${p.life})`
    ctx.fillText(p.text, p.x, p.y)
  }
}

/* ---------------- Componente ---------------- */
export default function Game() {
  const { config } = useStore()
  const [params] = useSearchParams()
  const cfg = config.game
  const tiers = sortTiers(cfg?.tiers)
  const top = maxPct(tiers)

  const canvasRef = useRef(null)
  const stageRef = useRef(null)
  const worldRef = useRef(null)
  const startRef = useRef(null)
  const [phase, setPhase] = useState('gate') // gate → ready → playing → dying → over
  const [mode, setMode] = useState('practice') // prize: juega por premio con código · practice: sin premio
  const [score, setScore] = useState(0)
  const [muted, setMuted] = useState(() => localStorage.getItem('almuerzos:game:mute') === '1')
  const [copied, setCopied] = useState(false)

  // Código del pedido y su estado en el servidor
  const [codeInput, setCodeInput] = useState(() => prettyCode(params.get('c') || ''))
  const [check, setCheck] = useState(null) // respuesta de gameStatus
  const [checking, setChecking] = useState(false)
  const [session, setSession] = useState(null) // { code, attemptsLeft, attempts, best, coupon }
  const [result, setResult] = useState(null) // respuesta de gameFinish
  const [saving, setSaving] = useState(false)
  const [practiceBest, setPracticeBest] = useState(() => loadBest('_practice'))

  const mutedRef = useRef(muted)
  const modeRef = useRef(mode)
  useEffect(() => {
    mutedRef.current = muted
    modeRef.current = mode
  }, [muted, mode])
  const brand = /^#[0-9a-f]{6}$/i.test(config.brandColor) ? config.brandColor : '#E4572E'
  const sfx = useCallback((...a) => !mutedRef.current && tone(...a), [])

  const validate = useCallback(
    async (raw) => {
      const code = normalizeCode(raw)
      if (code.length !== 8) return setCheck({ ok: false, reason: 'invalid' })
      setChecking(true)
      try {
        setCheck(await gameStatus(code, cfg))
      } catch {
        setCheck({ ok: false, reason: 'error' })
      } finally {
        setChecking(false)
      }
    },
    [cfg],
  )

  // Si el link trae el código, revisarlo de una vez
  useEffect(() => {
    const c = params.get('c')
    if (c) validate(c)
    // solo al abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const ready = useCallback(() => {
    worldRef.current = newWorld(worldRef.current?.W || 400)
    startRef.current = null
    setScore(0)
    setResult(null)
    setCopied(false)
    setPhase('ready')
  }, [])

  const playForPrize = () => {
    setSession({ code: normalizeCode(codeInput), attemptsLeft: check.attempts_left, attempts: check.attempts, best: check.best, coupon: check.coupon })
    setMode('prize')
    ready()
  }
  const practice = () => {
    setMode('practice')
    ready()
  }

  const finish = useCallback(
    async (final) => {
      if (mode === 'practice') {
        setPracticeBest(saveBest('_practice', final))
        setPhase('over')
        return
      }
      setPhase('over')
      setSaving(true)
      try {
        const started = await startRef.current
        const r = started?.ok ? await gameFinish(session.code, final, cfg) : started || { ok: false, reason: 'not_started' }
        setResult({ ...r, before: session.coupon })
        if (r.ok) {
          setSession((s) => ({ ...s, attemptsLeft: r.attempts_left, best: r.best, coupon: r.coupon || s.coupon }))
          if (r.coupon) rememberCoupon(r.coupon)
        }
      } catch {
        setResult({ ok: false, reason: 'error' })
      } finally {
        setSaving(false)
      }
    },
    [mode, session, cfg],
  )
  const finishRef = useRef(finish)
  useEffect(() => {
    finishRef.current = finish
  }, [finish])

  const flap = useCallback(() => {
    const w = worldRef.current
    if (!w) return
    if (w.phase === 'ready') {
      w.phase = 'playing'
      setPhase('playing')
      // El intento por premio empieza a contar en el servidor desde el primer toque
      if (mode === 'prize') startRef.current = gameStart(session.code, cfg).catch(() => ({ ok: false, reason: 'error' }))
    }
    if (w.phase !== 'playing') return
    w.vy = FLAP
    sfx(520, 0.09, 'triangle', 0.18, 760)
    for (let i = 0; i < 6; i++) w.sparks.push({ x: w.x - 10, y: w.y + 10, vx: rand(-140, -40), vy: rand(20, 120), r: rand(2, 4), life: 1, hue: Math.random() * 80 })
  }, [sfx, mode, session, cfg])

  // Lienzo, tamaño y ciclo del juego
  useEffect(() => {
    const canvas = canvasRef.current
    const stage = stageRef.current
    const ctx = canvas.getContext('2d')
    let scale = 1
    let raf
    let last = performance.now()

    const resize = () => {
      const { width, height } = stage.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      scale = height / H
      ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0)
      const W = width / scale
      if (!worldRef.current) worldRef.current = newWorld(W)
      else worldRef.current.W = W
    }
    resize()
    if (import.meta.env.DEV) window.__chispa = worldRef // solo en desarrollo, para pruebas
    const ro = new ResizeObserver(resize)
    ro.observe(stage)

    const step = (now) => {
      const dt = Math.min(0.033, (now - last) / 1000)
      last = now
      const w = worldRef.current
      w.t += dt

      // Vapor de fondo
      if (Math.random() < dt * 2) w.steam.push({ x: rand(0, w.W), y: H - GROUND, r: rand(10, 26), a: 0.5, vy: rand(-30, -14) })
      w.steam = w.steam.filter((s) => ((s.y += s.vy * dt), (s.r += dt * 6), (s.a -= dt * 0.12), s.a > 0))

      if (w.phase === 'ready') {
        w.y = H * 0.2 + Math.sin(w.t * 3) * 10
        w.scroll += 60 * dt
      } else if (w.phase === 'playing') {
        const speed = speedFor(w.score)
        w.scroll += speed * dt
        w.vy = Math.min(MAX_FALL, w.vy + GRAVITY * dt)
        w.y += w.vy * dt
        if (w.y < R) {
          w.y = R
          w.vy = 0
        }
        for (const p of w.pots) p.x -= speed * dt
        w.pots = w.pots.filter((p) => p.x > -POT_W - 10)
        const lastPot = w.pots[w.pots.length - 1]
        if (!lastPot || lastPot.x < w.W - SPACING) spawn(w)
        for (const p of w.pots) {
          if (!p.passed && p.x + POT_W < w.x - R) {
            p.passed = true
            w.score += 1
            setScore(w.score)
            w.pops.push({ text: '+1', x: w.x, y: w.y - 30, life: 1 })
            const reached = modeRef.current === 'prize' && tiers.find((t) => t.score === w.score)
            if (reached) {
              w.pops.push({ text: `🎟️ ${reached.pct}%`, x: w.x + 40, y: w.y - 60, life: 1.6 })
              sfx(880, 0.12, 'sine', 0.25, 1320)
              setTimeout(() => sfx(1320, 0.2, 'sine', 0.22, 1760), 110)
              vibrate(30)
            } else sfx(990, 0.07, 'sine', 0.14)
          }
        }
        if (hits(w)) {
          w.phase = 'dying'
          w.shake = 1
          w.vy = Math.min(w.vy, -200)
          setPhase('dying')
          sfx(180, 0.35, 'sawtooth', 0.22, 60)
          vibrate([40, 30, 60])
        }
      } else if (w.phase === 'dying') {
        w.vy = Math.min(MAX_FALL, w.vy + GRAVITY * dt)
        w.y = Math.min(H - GROUND - R * 0.6, w.y + w.vy * dt)
        if (w.y >= H - GROUND - R * 0.6) {
          w.phase = 'over'
          finishRef.current(w.score)
        }
      }

      // Chispitas siempre salen de la llama
      if (w.phase !== 'over' && Math.random() < dt * 30) w.sparks.push({ x: w.x - 8, y: w.y + rand(-4, 10), vx: rand(-90, -30), vy: rand(-30, 30), r: rand(1.5, 3), life: 1, hue: Math.random() * 90 })
      w.sparks = w.sparks.filter((s) => ((s.x += s.vx * dt), (s.y += s.vy * dt), (s.life -= dt * 2.2), s.life > 0))
      w.pops = w.pops.filter((p) => ((p.y -= 40 * dt), (p.life -= dt * 1.2), p.life > 0))
      w.shake = Math.max(0, w.shake - dt * 3)

      // Dibujar
      ctx.save()
      if (w.shake) ctx.translate(rand(-6, 6) * w.shake, rand(-6, 6) * w.shake)
      drawBackground(ctx, w, brand)
      drawPots(ctx, w, brand)
      drawFx(ctx, w)
      drawChispa(ctx, w)
      ctx.restore()

      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
    // tiers/brand: el ciclo los lee en cada vuelta; reiniciarlo cortaría la partida
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Teclado: espacio / flecha arriba para volar
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT') return
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault()
        flap()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flap])

  const best = mode === 'prize' ? session?.best || 0 : practiceBest
  const next = mode === 'prize' ? nextTier(Math.max(score, 0), tiers) : null
  const toggleMute = () => {
    localStorage.setItem('almuerzos:game:mute', muted ? '0' : '1')
    setMuted(!muted)
  }
  const savedCoupon = loadCoupon()
  const wonNow = result?.ok && result.coupon && (!result.before || result.coupon.pct > result.before.pct)
  const coupon = mode === 'prize' ? session?.coupon : null
  const outOfTries = mode === 'prize' && session?.attemptsLeft === 0

  const copyCoupon = async (code) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      /* sin portapapeles */
    }
  }

  return (
    <div className="game">
      <header className="game-top">
        <Link to="/" className="game-btn" aria-label="Volver a la tienda">
          <ArrowLeft size={20} />
        </Link>
        <div className="game-title">
          <strong>Chispa</strong>
          <small>{config.name}</small>
        </div>
        <button className="game-btn" onClick={toggleMute} aria-label={muted ? 'Activar sonido' : 'Silenciar'}>
          {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
      </header>

      <div className="game-stage" ref={stageRef} onPointerDown={(e) => (phase === 'ready' || phase === 'playing') && (e.preventDefault(), flap())}>
        <canvas ref={canvasRef} />

        {(phase === 'playing' || phase === 'dying') && (
          <div className="game-score" aria-live="polite">
            <motion.span key={score} initial={{ scale: 1.4 }} animate={{ scale: 1 }}>
              {score}
            </motion.span>
            {next && phase === 'playing' && (
              <small>
                {next.score - score} para {next.pct}% 🎟️
              </small>
            )}
          </div>
        )}

        <AnimatePresence mode="wait">
          {phase === 'gate' && (
            <motion.div key="gate" className="game-card game-intro" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}>
              <h1>¿Mientras llega tu almuerzo?</h1>
              <p>Ayuda a Chispa a pasar entre las ollas. Con el código de tu pedido ganas descuento para tu próxima compra.</p>
              {top > 0 && (
                <ul className="game-tiers">
                  {tiers.map((t, i) => (
                    <li key={`${t.score}-${i}`}>
                      <b>{t.score}</b> puntos <span>→ {t.pct}% de descuento</span>
                    </li>
                  ))}
                </ul>
              )}
              <form
                className="game-code"
                onSubmit={(e) => {
                  e.preventDefault()
                  validate(codeInput)
                }}
              >
                <input
                  value={codeInput}
                  onChange={(e) => (setCodeInput(prettyCode(e.target.value).slice(0, 9)), setCheck(null))}
                  placeholder="Código del pedido · ABCD-1234"
                  aria-label="Código del pedido"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                />
                <button className="btn btn-ghost" type="submit" disabled={checking || normalizeCode(codeInput).length !== 8}>
                  {checking ? <Loader2 size={18} className="spin" /> : 'Validar'}
                </button>
              </form>
              {check &&
                (check.ok ? (
                  <div className="game-check is-ok">
                    <Check size={16} strokeWidth={3} /> Código del pedido #{check.order}: {check.attempts_left === 1 ? 'te queda 1 intento' : `tienes ${check.attempts_left} intentos`}
                    {check.best > 0 && ` · récord ${check.best}`}
                  </div>
                ) : (
                  <div className="game-check">{REASONS[check.reason] || REASONS.error}</div>
                ))}
              {check?.ok ? (
                <button className="btn btn-primary btn-lg btn-block" onClick={playForPrize}>
                  🎟️ Jugar por premio
                </button>
              ) : (
                check?.reason === 'pending' && (
                  <button className="btn btn-ghost btn-block" onClick={() => validate(codeInput)} disabled={checking}>
                    Revisar otra vez
                  </button>
                )
              )}
              {check?.coupon && !check.ok && (
                <p className="game-note">
                  Tu cupón: <b>{check.coupon.code}</b> ({check.coupon.pct}%)
                </p>
              )}
              <button className="link-btn game-practice" onClick={practice}>
                Practicar sin premio
              </button>
            </motion.div>
          )}

          {phase === 'ready' && (
            <motion.div key="ready" className="game-card game-intro game-ready" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}>
              <span className={`game-mode ${mode}`}>
                {mode === 'prize' ? `🎟️ Por premio · intento ${session.attempts - session.attemptsLeft + 1} de ${session.attempts}` : '🎮 Práctica · sin premio'}
              </span>
              <div className="game-tap">
                <span className="game-hand">👆</span> Toca la pantalla para volar
              </div>
              {best > 0 && <small className="game-best">Tu récord: {best}</small>}
            </motion.div>
          )}

          {phase === 'over' && (
            <motion.div key="over" className="game-card game-over" initial={{ opacity: 0, y: 30, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 26 }}>
              {saving ? (
                <div className="game-saving">
                  <Loader2 size={28} className="spin" />
                  <p>Guardando tu puntaje…</p>
                </div>
              ) : (
                <>
                  <span className="game-emoji">{wonNow ? '🎉' : '🔥'}</span>
                  <h2>{wonNow ? (result.before ? '¡Mejoraste tu cupón!' : '¡Ganaste un cupón!') : score > 0 && score >= best ? '¡Nuevo récord!' : '¡Uy, te quemaste!'}</h2>
                  <div className="game-nums">
                    <div>
                      <small>Puntos</small>
                      <strong>{mode === 'prize' && result?.ok ? result.score : score}</strong>
                    </div>
                    <div>
                      <small>Récord</small>
                      <strong>{best}</strong>
                    </div>
                  </div>

                  {mode === 'prize' && result && !result.ok && <p className="game-check">{REASONS[result.reason] || REASONS.error}</p>}

                  {coupon ? (
                    <div className="coupon">
                      <small>{coupon.pct}% de descuento en tu próximo pedido</small>
                      <button className="coupon-code" onClick={() => copyCoupon(coupon.code)}>
                        {coupon.code} <Copy size={15} />
                      </button>
                      <p>{copied ? '¡Copiado!' : 'Se aplica solo cuando vuelvas a pedir desde este celular, o escríbelo al pagar. Se usa una vez.'}</p>
                    </div>
                  ) : (
                    next &&
                    mode === 'prize' && (
                      <p className="game-note">
                        Te faltaron <b>{next.score - (result?.score ?? score)}</b> puntos para ganar <b>{next.pct}%</b> de descuento.
                      </p>
                    )
                  )}

                  {mode === 'prize' && (
                    <p className="game-tries">{outOfTries ? `Usaste tus ${session.attempts} intentos por premio.` : session.attemptsLeft === 1 ? 'Te queda 1 intento por premio.' : `Te quedan ${session.attemptsLeft} intentos por premio.`}</p>
                  )}
                  {mode === 'practice' && savedCoupon && <p className="game-note">Tienes un cupón de {savedCoupon.pct}% guardado para tu próximo pedido 🎟️</p>}

                  <div className="game-actions">
                    {mode === 'prize' && !outOfTries ? (
                      <button className="btn btn-primary btn-lg" onClick={ready}>
                        <RotateCcw size={18} /> Intentar otra vez
                      </button>
                    ) : (
                      <button className="btn btn-primary btn-lg" onClick={practice}>
                        <RotateCcw size={18} /> {mode === 'prize' ? 'Seguir practicando' : 'Jugar otra vez'}
                      </button>
                    )}
                    {mode === 'practice' && (
                      <button className="link-btn" onClick={() => setPhase('gate')}>
                        Tengo un código: jugar por premio
                      </button>
                    )}
                    <Link to="/" className="link-btn">
                      Ir al menú
                    </Link>
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
