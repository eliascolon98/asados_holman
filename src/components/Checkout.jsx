import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Bike,
  Check,
  ChevronDown,
  Copy,
  Landmark,
  LocateFixed,
  Loader2,
  MapPin,
  Smartphone,
  Store,
  X,
} from 'lucide-react'
import { useStore } from '../lib/store'
import { forgetCustomer, loadCustomer, saveCustomer, saveLastOrder, useCart } from '../lib/cart'
import { useToast } from '../lib/toast'
import { useEscape, useLockBody, useMediaQuery } from '../lib/hooks'
import { formatPhone, isValidPhone, money, phoneDigits, prettyTime, vibrate } from '../lib/format'
import { buildOrderMessage, computeTotals, newOrderId, PAYMENT_LABELS, waLink } from '../lib/whatsapp'
import { logOrder, orderRecord } from '../lib/orders'
import { discountFor, forgetCoupon, loadCoupon, maxPct } from '../lib/coupon'
import { couponCheck, couponSpend, newGameCode, prettyCode } from '../lib/game-api'
import { Backdrop, FoodImage, RollingNumber, WhatsAppIcon } from './ui'
import { BrandLogo } from './Logo'

const STEPS = ['Entrega', 'Pago', 'Confirmar']
const PAY_ICONS = { cash: Banknote, nequi: Smartphone, daviplata: Smartphone, transfer: Landmark }
const KITCHEN_CHIPS = ['Salsas aparte', 'Sin cebolla', 'Bien caliente', 'Timbre dañado, llamar']

function Field({ label, error, hint, children, optional }) {
  return (
    <label className={`field ${error ? 'has-error' : ''}`}>
      <span className="field-label">
        {label} {optional && <em>(opcional)</em>}
      </span>
      {children}
      <AnimatePresence initial={false}>
        {error ? (
          <motion.span className="field-error" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {error}
          </motion.span>
        ) : hint ? (
          <span className="field-hint">{hint}</span>
        ) : null}
      </AnimatePresence>
    </label>
  )
}

function pickupSlots(config, now = new Date()) {
  const s = config.schedule?.[now.getDay()]
  if (!s?.open) return []
  const [th, tm] = s.to.split(':').map(Number)
  const end = th * 60 + tm
  const start = Math.ceil((now.getHours() * 60 + now.getMinutes() + 30) / 30) * 30
  const [fh, fm] = s.from.split(':').map(Number)
  const out = []
  for (let m = Math.max(start, fh * 60 + fm); m <= end - 15 && out.length < 8; m += 30) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0')
    const mm = String(m % 60).padStart(2, '0')
    out.push(prettyTime(`${hh}:${mm}`))
  }
  return out
}

function cashOptions(total) {
  const opts = new Set()
  for (const step of [10000, 20000, 50000, 100000]) {
    const v = Math.ceil(total / step) * step
    if (v > total) opts.add(v)
  }
  return [...opts].sort((a, b) => a - b).slice(0, 3)
}

const slide = {
  enter: (dir) => ({ x: dir > 0 ? 60 : -60, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir) => ({ x: dir > 0 ? -60 : 60, opacity: 0 }),
}

export default function Checkout({ status, onClose, onDone }) {
  const { config, imageFor } = useStore()
  const cart = useCart()
  const { toast } = useToast()
  const isDesktop = useMediaQuery('(min-width: 860px)')
  useLockBody(true)
  useEscape(onClose)

  const [saved, setSaved] = useState(loadCustomer)
  // Guardar los datos en este celular es opcional; si ya los guardó antes, sigue activo
  const [remember, setRemember] = useState(() => !!saved)
  const firstMode = config.deliveryEnabled ? 'delivery' : 'pickup'
  const enabledPayments = Object.keys(PAYMENT_LABELS).filter((k) => config.payments?.[k])
  // La casilla solo sale cuando la base ya tiene dónde guardarla (supabase/promos.sql)
  const consentReady = !!config.campaign?.consentReady

  const [[step, dir], setStep] = useState([0, 1])
  const [customer, setCustomer] = useState({
    name: '',
    phone: '',
    address: '',
    barrio: '',
    reference: '',
    location: '',
    promos: false,
    ...saved,
  })
  const [order, setOrder] = useState({
    mode: saved?.mode && config[saved.mode === 'delivery' ? 'deliveryEnabled' : 'pickupEnabled'] ? saved.mode : firstMode,
    pickupTime: 'asap',
    payment: enabledPayments.includes(saved?.payment) ? saved.payment : enabledPayments[0] || 'cash',
    cashWith: 0,
    notes: '',
    cutlery: false,
  })
  const [errors, setErrors] = useState({})
  const [geo, setGeo] = useState(customer.location ? 'ok' : 'idle')

  const forgetMe = () => {
    forgetCustomer()
    setSaved(null)
    setRemember(false)
    setCustomer({ name: '', phone: '', address: '', barrio: '', reference: '', location: '', promos: false })
    setGeo('idle')
    toast('Borramos tus datos de este celular', { icon: '🧹' })
  }

  // En el teclado del celular, "Siguiente" pasa al próximo campo
  const nextField = (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT' || e.target.type === 'checkbox' || e.target.form) return
    e.preventDefault()
    const fields = [...e.currentTarget.querySelectorAll('input:not([type=checkbox])')]
    const next = fields[fields.indexOf(e.target) + 1]
    if (next) next.focus()
    else e.target.blur()
  }
  const [showMsg, setShowMsg] = useState(false)

  // Cupón ganado en el mini juego: se valida con el servidor y se usa una sola vez
  const [coupon, setCoupon] = useState(null)
  const [useCoupon, setUseCoupon] = useState(true)
  const [couponInput, setCouponInput] = useState('')
  const [couponMsg, setCouponMsg] = useState('')
  const [couponBusy, setCouponBusy] = useState(false)
  useEffect(() => {
    const saved = loadCoupon()
    if (!saved) return
    couponCheck(saved.code)
      .then((r) => (r.ok ? setCoupon(r) : forgetCoupon()))
      .catch(() => {})
  }, [])
  const applyCoupon = async () => {
    setCouponBusy(true)
    setCouponMsg('')
    try {
      const r = await couponCheck(couponInput)
      if (r.ok) {
        setCoupon(r)
        setUseCoupon(true)
        setCouponInput('')
      } else setCouponMsg(r.reason === 'used' ? 'Ese cupón ya se usó' : r.reason === 'expired' ? 'Ese cupón ya venció' : 'Ese cupón no existe')
    } catch {
      setCouponMsg('No pudimos revisar el cupón. Revisa tu conexión.')
    } finally {
      setCouponBusy(false)
    }
  }
  const applied = coupon && useCoupon ? coupon : null
  const totals = computeTotals(config, cart.subtotal, order.mode, applied ? discountFor(cart.subtotal, applied.pct) : 0)
  const slots = useMemo(() => pickupSlots(config), [config])
  const canSend = status.open || config.allowOrdersWhenClosed

  const setC = (k) => (e) => {
    setCustomer((c) => ({ ...c, [k]: e.target.value }))
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }))
  }
  const setO = (patch) => setOrder((o) => ({ ...o, ...patch }))

  const validate = (s) => {
    const e = {}
    if (s === 0) {
      if (customer.name.trim().length < 2) e.name = 'Cuéntanos tu nombre'
      if (!isValidPhone(customer.phone)) e.phone = 'Debe ser un celular de 10 dígitos (empieza por 3)'
      if (order.mode === 'delivery' && customer.address.trim().length < 5) e.address = '¿A dónde te lo llevamos?'
    }
    if (s === 1) {
      if (!order.payment) e.payment = 'Elige cómo vas a pagar'
      if (order.payment === 'cash' && order.cashWith && order.cashWith < totals.total) e.cashWith = 'El valor es menor al total'
    }
    setErrors(e)
    if (Object.keys(e).length) vibrate([10, 40, 10])
    return !Object.keys(e).length
  }

  const go = (to) => {
    if (to > step) {
      for (let s = step; s < to; s++) if (!validate(s)) return setStep([s, 1])
    }
    setStep([to, to > step ? 1 : -1])
    document.querySelector('.checkout-body')?.scrollTo({ top: 0 })
  }

  const locate = () => {
    if (!navigator.geolocation) return setGeo('error')
    setGeo('loading')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords
        setCustomer((c) => ({ ...c, location: `https://maps.google.com/?q=${latitude.toFixed(6)},${longitude.toFixed(6)}` }))
        setGeo('ok')
        vibrate()
      },
      () => setGeo('error'),
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const id = useMemo(() => newOrderId(), [])
  const gameOn = config.game?.enabled !== false && maxPct(config.game?.tiers) > 0
  const gameCode = useMemo(() => newGameCode(), [])
  const gamePath = `#/juego?c=${gameCode}`
  const gameUrl = gameOn ? `${window.location.origin}${window.location.pathname}${gamePath}` : ''
  const message = buildOrderMessage({ id, config, items: cart.items, customer, order, totals, coupon: applied, gameUrl, gameCode: prettyCode(gameCode) })

  // Un solo envío: mientras la hoja se cierra el botón sigue en pantalla, y un segundo
  // toque abría otro WhatsApp y registraba un pedido vacío.
  const sent = useRef(false)
  const send = () => {
    if (sent.current || !cart.items.length) return
    if (!validate(0)) return setStep([0, -1])
    if (!validate(1)) return setStep([1, -1])
    if (!canSend) return
    sent.current = true
    const url = waLink(config.whatsapp, message)
    if (remember) saveCustomer({ ...customer, mode: order.mode, payment: order.payment })
    else forgetCustomer()
    saveLastOrder({ items: cart.items, date: Date.now(), total: totals.total })
    window.open(url, '_blank', 'noopener')
    logOrder(orderRecord({ id, items: cart.items, customer, order, totals, gameCode: gameOn ? gameCode : null, coupon: applied, consent: consentReady ? !!customer.promos : undefined }))
    if (applied) {
      couponSpend(applied.code, id)
      forgetCoupon()
    }
    vibrate([20, 60, 20])
    onDone({ id, url, total: totals.total, name: customer.name.trim().split(' ')[0], gameUrl: gameOn ? gamePath : '', gameCode: gameOn ? prettyCode(gameCode) : '' })
  }

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text.replace(/\s/g, ''))
      toast('Número copiado', { icon: '📋' })
    } catch {
      toast('No pudimos copiar', { tone: 'error' })
    }
  }

  const sheetMotion = isDesktop
    ? { initial: { opacity: 0, scale: 0.95, y: 20 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 0.96 } }
    : { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Finalizar pedido">
      <Backdrop onClick={onClose} />
      <motion.div className="sheet checkout" {...sheetMotion} transition={{ type: 'spring', stiffness: 360, damping: 36 }}>
        {/* Encabezado con progreso */}
        <div className="checkout-head">
          <button className="icon-btn" onClick={() => (step ? go(step - 1) : onClose())} aria-label={step ? 'Atrás' : 'Cerrar'}>
            {step ? <ArrowLeft size={20} /> : <X size={20} />}
          </button>
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li key={s} className={`${i === step ? 'is-current' : ''} ${i < step ? 'is-done' : ''}`}>
                <button onClick={() => i < step && go(i)} disabled={i > step}>
                  <span className="step-dot">
                    <AnimatePresence mode="wait" initial={false}>
                      {i < step ? (
                        <motion.span key="c" initial={{ scale: 0 }} animate={{ scale: 1 }}>
                          <Check size={13} strokeWidth={3.5} />
                        </motion.span>
                      ) : (
                        <motion.span key="n" initial={{ scale: 0 }} animate={{ scale: 1 }}>
                          {i + 1}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </span>
                  <span className="step-name">{s}</span>
                </button>
              </li>
            ))}
            <motion.span className="steps-fill" animate={{ width: `${(step / (STEPS.length - 1)) * 100}%` }} transition={{ type: 'spring', stiffness: 200, damping: 26 }} />
          </ol>
        </div>

        <div className="checkout-body">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div key={step} custom={dir} variants={slide} initial="enter" animate="center" exit="exit" transition={{ duration: 0.22 }} className="step-panel" onKeyDown={nextField}>
              {step === 0 && (
                <>
                  <h3 className="step-title">{saved?.name ? `¡Hola de nuevo, ${saved.name.split(' ')[0]}! 👋` : '¿Cómo recibes tu almuerzo?'}</h3>
                  {saved?.name && (
                    <p className="step-sub">
                      Llenamos tus datos de la última vez.{' '}
                      <button type="button" className="link-btn forget-me" onClick={forgetMe}>
                        ¿No eres {saved.name.split(' ')[0]}? Borrar mis datos
                      </button>
                    </p>
                  )}

                  {config.deliveryEnabled && config.pickupEnabled && (
                    <div className="mode-toggle">
                      {[
                        { id: 'delivery', icon: Bike, title: 'Domicilio', sub: totals.deliveryFee === null && order.mode === 'delivery' ? 'Valor a convenir' : config.deliveryFeeMode === 'confirm' ? 'Valor a convenir' : config.freeDeliveryFrom && cart.subtotal >= config.freeDeliveryFrom ? '¡Gratis!' : money(config.deliveryFee) },
                        { id: 'pickup', icon: Store, title: 'Recoger', sub: 'Sin costo' },
                      ].map((m) => (
                        <button key={m.id} type="button" className={`mode-card ${order.mode === m.id ? 'is-on' : ''}`} onClick={() => setO({ mode: m.id })}>
                          {order.mode === m.id && <motion.span layoutId="mode-bg" className="mode-bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                          <m.icon size={26} />
                          <span>
                            <strong>{m.title}</strong>
                            <small>{m.sub}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="form-grid">
                    <Field label="Tu nombre" error={errors.name}>
                      <input value={customer.name} onChange={setC('name')} placeholder="Ej: Laura Gómez" autoComplete="name" autoCapitalize="words" enterKeyHint="next" />
                    </Field>
                    <Field label="Tu WhatsApp" error={errors.phone} hint="Por aquí te confirmamos el pedido">
                      <div className="input-prefix">
                        <span>🇨🇴 +57</span>
                        <input
                          value={formatPhone(customer.phone)}
                          onChange={(e) => setC('phone')({ target: { value: phoneDigits(e.target.value) } })}
                          placeholder="300 123 4567"
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel-national"
                          enterKeyHint="next"
                        />
                      </div>
                    </Field>
                  </div>

                  <AnimatePresence mode="wait" initial={false}>
                    {order.mode === 'delivery' ? (
                      <motion.div key="del" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="form-grid">
                        <Field label="Dirección" error={errors.address}>
                          <input value={customer.address} onChange={setC('address')} placeholder="Ej: Calle 45 # 12-30, apto 302" autoComplete="street-address" enterKeyHint="next" />
                        </Field>
                        <Field label="Barrio" optional>
                          <input value={customer.barrio} onChange={setC('barrio')} placeholder="Ej: Chapinero" autoComplete="address-level3" enterKeyHint="next" />
                        </Field>
                        <Field label="Punto de referencia" optional>
                          <input value={customer.reference} onChange={setC('reference')} placeholder="Ej: frente a la droguería, portón negro" enterKeyHint="done" />
                        </Field>
                        <div className="field">
                          <span className="field-label">
                            Ubicación <em>(opcional, ayuda al domiciliario)</em>
                          </span>
                          <motion.button type="button" className={`geo-btn geo-${geo}`} onClick={locate} whileTap={{ scale: 0.97 }}>
                            {geo === 'loading' ? <Loader2 size={18} className="spin" /> : geo === 'ok' ? <Check size={18} /> : <LocateFixed size={18} />}
                            {geo === 'loading' ? 'Buscando tu ubicación…' : geo === 'ok' ? 'Ubicación agregada · actualizar' : geo === 'error' ? 'No pudimos ubicarte · reintentar' : 'Compartir mi ubicación actual'}
                          </motion.button>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div key="pick" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                        <div className="pickup-card">
                          <MapPin size={20} />
                          <div>
                            <strong>Te esperamos en</strong>
                            <p>{config.address}</p>
                          </div>
                        </div>
                        <span className="field-label">¿A qué hora pasas?</span>
                        <div className="chips">
                          {['asap', ...slots].map((t) => (
                            <button key={t} type="button" className={`chip ${order.pickupTime === t ? 'is-on' : ''}`} onClick={() => setO({ pickupTime: t })}>
                              {t === 'asap' ? 'Lo antes posible' : t}
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {consentReady && (
                    <label className="switch-row promos-row">
                      <span>
                        <strong>Quiero recibir el menú y promociones por WhatsApp</strong>
                        <small>
                          Autorizo a {config.name} a escribirme a este número con su menú, recomendaciones y promociones. Puedo pedir que no me escriban más en cualquier momento.
                        </small>
                      </span>
                      <input type="checkbox" className="switch" checked={!!customer.promos} onChange={(e) => setCustomer((c) => ({ ...c, promos: e.target.checked }))} />
                    </label>
                  )}

                  <label className="switch-row remember-row">
                    <span>
                      <strong>Recordar mis datos en este celular</strong>
                      <small>Así no los escribes la próxima vez. Solo quedan guardados aquí y los puedes borrar cuando quieras.</small>
                    </span>
                    <input type="checkbox" className="switch" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                  </label>
                </>
              )}

              {step === 1 && (
                <>
                  <h3 className="step-title">¿Cómo vas a pagar?</h3>
                  <p className="step-sub">Pagas al recibir o por transferencia cuando te confirmemos.</p>
                  <div className="pay-grid">
                    {enabledPayments.map((p) => {
                      const Icon = PAY_ICONS[p]
                      return (
                        <motion.button key={p} type="button" className={`pay-card ${order.payment === p ? 'is-on' : ''}`} onClick={() => setO({ payment: p })} whileTap={{ scale: 0.96 }}>
                          <Icon size={22} />
                          <span>{PAYMENT_LABELS[p]}</span>
                          <span className="pay-radio">{order.payment === p && <motion.span layoutId="pay-dot" />}</span>
                        </motion.button>
                      )
                    })}
                  </div>
                  {errors.payment && <p className="field-error">{errors.payment}</p>}

                  <AnimatePresence mode="wait" initial={false}>
                    {order.payment === 'cash' && (
                      <motion.div key="cash" className="pay-detail" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                        <span className="field-label">¿Con cuánto pagas? (para llevarte el cambio)</span>
                        <div className="chips">
                          <button type="button" className={`chip ${order.cashWith === totals.total ? 'is-on' : ''}`} onClick={() => setO({ cashWith: totals.total })}>
                            Pago exacto
                          </button>
                          {cashOptions(totals.total).map((v) => (
                            <button key={v} type="button" className={`chip ${order.cashWith === v ? 'is-on' : ''}`} onClick={() => setO({ cashWith: v })}>
                              {money(v)}
                            </button>
                          ))}
                        </div>
                        <Field label="Otro valor" error={errors.cashWith} optional>
                          <div className="input-prefix">
                            <span>$</span>
                            <input
                              inputMode="numeric"
                              value={order.cashWith ? order.cashWith.toLocaleString('es-CO') : ''}
                              onChange={(e) => setO({ cashWith: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                              placeholder="50.000"
                            />
                          </div>
                        </Field>
                        <AnimatePresence>
                          {order.cashWith > totals.total && (
                            <motion.p className="change-note" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                              Te llevamos <strong>{money(order.cashWith - totals.total)}</strong> de cambio 👌
                            </motion.p>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    )}
                    {(order.payment === 'nequi' || order.payment === 'daviplata' || order.payment === 'transfer') && (
                      <motion.div key={order.payment} className="pay-detail" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                        {config.paymentInfo?.[order.payment] ? (
                          <div className="pay-info">
                            <div>
                              <small>{PAYMENT_LABELS[order.payment]}</small>
                              <strong>{config.paymentInfo[order.payment]}</strong>
                            </div>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(config.paymentInfo[order.payment])}>
                              <Copy size={15} /> Copiar
                            </button>
                          </div>
                        ) : null}
                        <p className="field-hint">Paga cuando te confirmemos el pedido por WhatsApp y envíanos el comprobante.</p>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="field">
                    <span className="field-label">
                      ¿Algo más para la cocina? <em>(opcional)</em>
                    </span>
                    <div className="chips">
                      {KITCHEN_CHIPS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={`chip ${order.notes.includes(c) ? 'is-on' : ''}`}
                          onClick={() => setO({ notes: order.notes.includes(c) ? order.notes.replace(new RegExp(`(, )?${c}`), '').replace(/^, /, '') : order.notes ? `${order.notes}, ${c}` : c })}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                    <textarea rows={2} maxLength={200} value={order.notes} onChange={(e) => setO({ notes: e.target.value })} placeholder="Escribe aquí cualquier detalle" />
                  </div>

                  <label className="switch-row">
                    <span>
                      <strong>¿Incluimos cubiertos?</strong>
                      <small>Si estás en casa, ayúdanos a reducir plástico 🌱</small>
                    </span>
                    <input type="checkbox" className="switch" checked={order.cutlery} onChange={(e) => setO({ cutlery: e.target.checked })} />
                  </label>
                </>
              )}

              {step === 2 && (
                <>
                  <h3 className="step-title">Revisa y envía 🚀</h3>
                  <div className="ticket">
                    <div className="ticket-head">
                      <span className="ticket-logo"><BrandLogo /></span>
                      <div>
                        <strong>{config.name}</strong>
                        <small>Pedido #{id}</small>
                      </div>
                    </div>
                    <ul className="ticket-items">
                      {cart.items.map((it) => (
                        <li key={it.key}>
                          <span className="ticket-thumb">
                            <FoodImage {...imageFor(it)} width={200} emoji={it.emoji} alt="" />
                          </span>
                          <span className="ticket-item">
                            <strong>
                              {it.qty}x {it.name}
                            </strong>
                            {it.lines.length > 0 && <small>{it.lines.flatMap((l) => l.options.map((o) => o.name)).join(' · ')}</small>}
                            {it.note && <small>📝 {it.note}</small>}
                          </span>
                          <span>{money(it.qty * it.unitPrice)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="ticket-cut" />
                    {coupon ? (
                      <div className={`coupon-apply ${useCoupon ? 'is-on' : ''}`}>
                        <span className="coupon-apply-icon">🎟️</span>
                        <span>
                          <strong>{useCoupon ? `Cupón de ${coupon.pct}% aplicado` : `Tienes un cupón de ${coupon.pct}%`}</strong>
                          <small>{coupon.code} · ganado jugando a Chispa</small>
                        </span>
                        <button type="button" className="link-btn" onClick={() => setUseCoupon((v) => !v)}>
                          {useCoupon ? 'No usar' : 'Usar'}
                        </button>
                      </div>
                    ) : (
                      gameOn && (
                        <form
                          className="coupon-entry"
                          onSubmit={(e) => {
                            e.preventDefault()
                            if (couponInput.trim()) applyCoupon()
                          }}
                        >
                          <input value={couponInput} onChange={(e) => (setCouponInput(e.target.value.toUpperCase()), setCouponMsg(''))} placeholder="¿Tienes un cupón? FOGON-…" autoCapitalize="characters" spellCheck={false} />
                          <button type="submit" className="btn btn-ghost btn-sm" disabled={couponBusy || !couponInput.trim()}>
                            {couponBusy ? '…' : 'Aplicar'}
                          </button>
                          {couponMsg && <small className="coupon-entry-error">{couponMsg}</small>}
                        </form>
                      )
                    )}
                    <div className="ticket-sum">
                      <div>
                        <span>Subtotal</span>
                        <span>{money(totals.subtotal)}</span>
                      </div>
                      {order.mode === 'delivery' && (
                        <div>
                          <span>Domicilio</span>
                          <span>{totals.deliveryFee === null ? 'Por confirmar' : totals.deliveryFee === 0 ? 'Gratis 🎉' : money(totals.deliveryFee)}</span>
                        </div>
                      )}
                      {totals.discount > 0 && (
                        <div className="ticket-discount">
                          <span>🎟️ Cupón {applied.pct}%</span>
                          <span>-{money(totals.discount)}</span>
                        </div>
                      )}
                      <div className="ticket-total">
                        <span>Total</span>
                        <RollingNumber value={money(totals.total)} />
                      </div>
                    </div>
                    <div className="ticket-cut" />
                    <div className="ticket-meta">
                      <button onClick={() => go(0)}>
                        <span>{order.mode === 'delivery' ? '🛵 Domicilio' : '🏪 Recoger'}</span>
                        <small>{order.mode === 'delivery' ? `${customer.address}${customer.barrio ? ', ' + customer.barrio : ''}` : order.pickupTime === 'asap' ? 'Lo antes posible' : order.pickupTime}</small>
                        <em>Cambiar</em>
                      </button>
                      <button onClick={() => go(0)}>
                        <span>👤 {customer.name}</span>
                        <small>{formatPhone(customer.phone)}</small>
                        <em>Cambiar</em>
                      </button>
                      <button onClick={() => go(1)}>
                        <span>💳 {PAYMENT_LABELS[order.payment]}</span>
                        <small>
                          {order.payment === 'cash' && order.cashWith > totals.total ? `Paga con ${money(order.cashWith)}` : order.payment === 'cash' && order.cashWith ? 'Pago exacto' : 'Al confirmar'}
                        </small>
                        <em>Cambiar</em>
                      </button>
                    </div>
                  </div>

                  {totals.deliveryFee === null && order.mode === 'delivery' && <p className="note-info">💡 El valor del domicilio te lo confirmamos por WhatsApp según tu dirección.</p>}

                  <button className="msg-toggle" onClick={() => setShowMsg((v) => !v)}>
                    <WhatsAppIcon size={16} /> Ver el mensaje que se enviará
                    <motion.span animate={{ rotate: showMsg ? 180 : 0 }}>
                      <ChevronDown size={16} />
                    </motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {showMsg && (
                      <motion.pre className="wa-preview" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                        {message}
                      </motion.pre>
                    )}
                  </AnimatePresence>

                  {!canSend && (
                    <div className="closed-banner small">
                      <span className="closed-emoji">😴</span>
                      <div>
                        <strong>Estamos cerrados</strong>
                        <p>{status.detail}. Guardamos tu pedido para que lo envíes cuando abramos.</p>
                      </div>
                    </div>
                  )}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="checkout-foot">
          <div className="foot-total">
            <small>Total{totals.deliveryFee === null && order.mode === 'delivery' ? ' + domicilio' : ''}</small>
            <strong>
              <RollingNumber value={money(totals.total)} />
            </strong>
          </div>
          {step < 2 ? (
            <motion.button className="btn btn-primary btn-lg" whileTap={{ scale: 0.97 }} onClick={() => go(step + 1)}>
              {step === 0 ? 'Elegir pago' : 'Revisar pedido'} <ArrowRight size={18} />
            </motion.button>
          ) : (
            <motion.button className="btn btn-wa btn-lg" whileTap={{ scale: 0.97 }} whileHover={{ y: -2 }} onClick={send} disabled={!canSend}>
              <WhatsAppIcon size={20} /> {canSend ? (status.open ? 'Enviar por WhatsApp' : 'Programar por WhatsApp') : 'Cerrado ahora'}
            </motion.button>
          )}
        </div>
      </motion.div>
    </div>
  )
}
