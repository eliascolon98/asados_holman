import { useCallback, useRef, useState } from 'react'
import { AnimatePresence, motion, useAnimate, useDragControls } from 'motion/react'
import { Check, MessageSquarePlus, X } from 'lucide-react'
import { resolveSelections, useCart } from '../lib/cart'
import { useStore } from '../lib/store'
import { useToast } from '../lib/toast'
import { useEscape, useLockBody, useMediaQuery } from '../lib/hooks'
import { availableToday, daysLabel, money, vibrate } from '../lib/format'
import { flyToCart } from '../lib/fly'
import { BADGES } from '../data/defaultData'
import { Backdrop, FoodImage, QtyStepper, RollingNumber } from './ui'

const NOTE_CHIPS = ['Sin cebolla', 'Sin sal', 'Salsas aparte', 'Bien caliente', 'Poco arroz']

export default function ProductSheet({ product, editing, onClose }) {
  const isDesktop = useMediaQuery('(min-width: 860px)')
  const cart = useCart()
  const { imageFor } = useStore()
  const img = imageFor(product)
  const { toast } = useToast()
  const [sel, setSel] = useState(editing?.sel ?? {})
  const [qty, setQty] = useState(editing?.qty ?? 1)
  const [note, setNote] = useState(editing?.note ?? '')
  const [showNote, setShowNote] = useState(Boolean(editing?.note))
  const [alertId, setAlertId] = useState(null)
  const [bodyScope, animateBody] = useAnimate()
  const groupRefs = useRef({})
  const ctaRef = useRef(null)
  const mediaRef = useRef(null)
  // En el celular la foto se encoge al bajar para dejar más espacio a las opciones
  const shrinkMedia = (e) => {
    if (isDesktop || !mediaRef.current) return
    mediaRef.current.style.height = `${Math.max(96, 230 - e.currentTarget.scrollTop)}px`
  }
  const drag = useDragControls()

  useLockBody(true)
  useEscape(onClose)

  const groups = product.optionGroups || []
  const { unitPrice } = resolveSelections(product, sel)
  const missing = groups.filter((g) => g.required && !(sel[g.id]?.length))
  const canOrder = availableToday(product)

  const focusGroup = useCallback((g) => {
    groupRefs.current[g.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  const shakeGroup = (id) => {
    setAlertId(id)
    animateBody(`[data-group="${id}"]`, { x: [0, -10, 10, -6, 6, 0] }, { duration: 0.45 })
    setTimeout(() => setAlertId((cur) => (cur === id ? null : cur)), 1400)
  }

  const toggle = (g, o) => {
    vibrate(8)
    const cur = sel[g.id] || []
    if (g.type === 'single') {
      const next = { ...sel, [g.id]: [o.id] }
      setSel(next)
      // Guía: al completar un grupo obligatorio, pasa al siguiente pendiente
      const nextMissing = groups.find((x) => x.required && !(next[x.id]?.length))
      if (nextMissing && !cur.length) setTimeout(() => focusGroup(nextMissing), 220)
      return
    }
    if (cur.includes(o.id)) return setSel({ ...sel, [g.id]: cur.filter((x) => x !== o.id) })
    if (g.max && cur.length >= g.max) {
      shakeGroup(g.id)
      toast(`Máximo ${g.max} en ${g.name.toLowerCase()}`, { icon: '✋' })
      return
    }
    setSel({ ...sel, [g.id]: [...cur, o.id] })
  }

  const submit = () => {
    if (!canOrder) return
    if (missing.length) {
      const g = missing[0]
      focusGroup(g)
      shakeGroup(g.id)
      vibrate([10, 40, 10])
      return
    }
    if (editing) {
      cart.edit(editing.key, product, sel, qty, note)
      toast('Pedido actualizado', { icon: '✏️' })
    } else {
      cart.add(product, sel, qty, note)
      flyToCart(ctaRef.current, { image: img.src, emoji: product.emoji })
      toast(`${qty > 1 ? qty + 'x ' : ''}${product.name} agregado`, { icon: '✅' })
    }
    vibrate()
    onClose()
  }

  const addNoteChip = (c) => {
    setNote((n) => (n.toLowerCase().includes(c.toLowerCase()) ? n : n ? `${n}, ${c.toLowerCase()}` : c))
  }

  const sheetMotion = isDesktop
    ? {
        initial: { opacity: 0, scale: 0.94, y: 30 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: 0.96, y: 20 },
      }
    : { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={product.name}>
      <Backdrop onClick={onClose} />
      <motion.div
        className="sheet product-sheet"
        {...sheetMotion}
        transition={{ type: 'spring', stiffness: 380, damping: 36 }}
        drag={isDesktop ? false : 'y'}
        dragControls={drag}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.7 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 120 || info.velocity.y > 600) onClose()
        }}
      >
        <div className="sheet-media" ref={mediaRef} onPointerDown={(e) => !isDesktop && drag.start(e)}>
          <span className="grabber" />
          <FoodImage {...img} width={900} priority emoji={product.emoji} alt={product.name} />
          <button className="icon-btn sheet-close" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="sheet-body" ref={bodyScope} onScroll={shrinkMedia}>
          <div className="sheet-head">
            {product.badges?.length > 0 && (
              <div className="product-badges static">
                {product.badges.map((b) =>
                  BADGES[b] ? (
                    <span key={b} className={`badge badge-${b}`}>
                      {BADGES[b].emoji} {BADGES[b].label}
                    </span>
                  ) : null,
                )}
              </div>
            )}
            <h2>{product.name}</h2>
            <p>{product.description}</p>
            <span className="sheet-price">{money(product.price)}</span>
            {!canOrder && (
              <div className="sheet-warning">
                {product.available ? `${daysLabel(product.days)} — hoy no está disponible.` : 'Se nos agotó por hoy 😔'}
              </div>
            )}
          </div>

          {groups.map((g) => {
            const chosen = sel[g.id] || []
            const done = chosen.length > 0
            return (
              <fieldset
                key={g.id}
                data-group={g.id}
                ref={(el) => (groupRefs.current[g.id] = el)}
                className={`opt-group ${alertId === g.id ? 'is-alert' : ''}`}
                disabled={!canOrder}
              >
                <legend className="opt-head">
                  <span>
                    <strong>{g.name}</strong>
                    <small>
                      {g.type === 'single' ? 'Elige 1' : `Elige hasta ${g.max || g.options.length}`}
                      {g.type === 'multi' && ` · ${chosen.length}/${g.max || g.options.length}`}
                    </small>
                  </span>
                  <AnimatePresence mode="wait" initial={false}>
                    {g.required && !done ? (
                      <motion.span key="req" className="tag tag-req" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}>
                        Obligatorio
                      </motion.span>
                    ) : done ? (
                      <motion.span key="ok" className="tag tag-ok" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }}>
                        <Check size={13} strokeWidth={3} /> Listo
                      </motion.span>
                    ) : (
                      <motion.span key="opt" className="tag" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                        Opcional
                      </motion.span>
                    )}
                  </AnimatePresence>
                </legend>
                <div className="opt-list">
                  {g.options.map((o) => {
                    const on = chosen.includes(o.id)
                    const full = g.type === 'multi' && g.max && chosen.length >= g.max && !on
                    return (
                      <motion.button
                        type="button"
                        key={o.id}
                        className={`opt ${on ? 'is-on' : ''} ${full ? 'is-full' : ''} ${g.type}`}
                        onClick={() => toggle(g, o)}
                        whileTap={{ scale: 0.97 }}
                        aria-pressed={on}
                      >
                        <span className="opt-check">
                          <AnimatePresence>
                            {on && (
                              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 600, damping: 25 }}>
                                <Check size={14} strokeWidth={3.2} />
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </span>
                        <span className="opt-name">{o.name}</span>
                        {o.price > 0 && <span className="opt-price">+{money(o.price)}</span>}
                      </motion.button>
                    )
                  })}
                </div>
              </fieldset>
            )
          })}

          <div className="note-block">
            <AnimatePresence initial={false} mode="wait">
              {showNote ? (
                <motion.div key="note" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                  <label className="field-label" htmlFor="note">
                    Indicaciones para la cocina
                  </label>
                  <div className="chips">
                    {NOTE_CHIPS.map((c) => (
                      <button key={c} type="button" className="chip" onClick={() => addNoteChip(c)}>
                        {c}
                      </button>
                    ))}
                  </div>
                  <textarea id="note" rows={2} maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej: la carne bien asada, por favor" />
                </motion.div>
              ) : (
                <motion.button key="btn" type="button" className="link-btn" onClick={() => setShowNote(true)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <MessageSquarePlus size={18} /> Agregar una indicación (sin cebolla, salsas aparte…)
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className="sheet-foot">
          <QtyStepper value={qty} onChange={setQty} min={1} />
          <motion.button
            ref={ctaRef}
            className={`btn btn-primary btn-block ${missing.length || !canOrder ? 'is-pending' : ''}`}
            onClick={submit}
            whileTap={{ scale: 0.97 }}
            disabled={!canOrder}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={missing[0]?.id || 'ready'} className="cta-label" initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -12, opacity: 0 }} transition={{ duration: 0.18 }}>
                {!canOrder ? 'No disponible hoy' : missing.length ? `Elige ${missing[0].name.toLowerCase()}` : editing ? 'Guardar cambios' : 'Agregar'}
              </motion.span>
            </AnimatePresence>
            {/* Mientras falta elegir algo solo se muestra el aviso: el precio ya está arriba y en el móvil no cabe todo */}
            {canOrder && !missing.length && <RollingNumber value={money(unitPrice * qty)} className="cta-price" />}
          </motion.button>
        </div>
      </motion.div>
    </div>
  )
}
