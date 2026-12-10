import { useEffect } from 'react'
import { AnimatePresence, motion, useAnimate } from 'motion/react'
import { ArrowRight, Pencil, Plus, ShoppingBag, Trash2, X } from 'lucide-react'
import { isDrinkCategory, useStore } from '../lib/store'
import { useCart } from '../lib/cart'
import { useToast } from '../lib/toast'
import { useEscape, useLockBody, useMediaQuery } from '../lib/hooks'
import { availableToday, money, vibrate } from '../lib/format'
import { Backdrop, FoodImage, QtyStepper, RollingNumber } from './ui'

function Progress({ label, value, goal, done }) {
  const pct = Math.min(100, (value / goal) * 100)
  return (
    <div className={`goal ${pct >= 100 ? 'is-done' : ''}`}>
      <div className="goal-label">{pct >= 100 ? done : label}</div>
      <div className="goal-track">
        <motion.div className="goal-fill" initial={false} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
      </div>
    </div>
  )
}

export function CartGoals() {
  const { config } = useStore()
  const { subtotal } = useCart()
  const showMin = config.minOrder > 0 && subtotal < config.minOrder
  const showFree = config.deliveryEnabled && config.deliveryFeeMode === 'fixed' && config.freeDeliveryFrom > 0
  if (!showMin && !showFree) return null
  return showMin ? (
    <Progress
      value={subtotal}
      goal={config.minOrder}
      label={
        <>
          Te faltan <b>{money(config.minOrder - subtotal)}</b> para el pedido mínimo
        </>
      }
      done="¡Listo el pedido mínimo!"
    />
  ) : (
    <Progress
      value={subtotal}
      goal={config.freeDeliveryFrom}
      label={
        <>
          Agrega <b>{money(config.freeDeliveryFrom - subtotal)}</b> y el domicilio va gratis 🛵
        </>
      }
      done="🎉 ¡Tu domicilio va gratis!"
    />
  )
}

/** Barra flotante inferior con el resumen del pedido. */
export function CartBar({ onOpen, hidden }) {
  const { count, subtotal, bump } = useCart()
  const [scope, animate] = useAnimate()

  useEffect(() => {
    if (bump && scope.current) animate(scope.current, { scale: [1, 1.04, 1] }, { duration: 0.35 })
  }, [bump, animate, scope])

  return (
    <AnimatePresence>
      {count > 0 && !hidden && (
        <motion.div
          className="cart-bar-wrap"
          initial={{ y: 120, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 120, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        >
          <button ref={scope} className="cart-bar" onClick={onOpen} data-cart-target>
            <span className="cart-bar-count">
              <ShoppingBag size={18} />
              <RollingNumber value={count} />
            </span>
            <span className="cart-bar-label">Ver mi pedido</span>
            <span className="cart-bar-total">
              <RollingNumber value={money(subtotal)} />
              <ArrowRight size={18} />
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function Upsell({ onOpenProduct }) {
  const { products, categories, imageFor } = useStore()
  const { items, add } = useCart()
  const { toast } = useToast()
  const inCart = new Set(items.map((i) => i.productId))
  const extraCats = categories.filter((c) => isDrinkCategory(c) || /postre|adicional/i.test(c.name)).map((c) => c.id)
  const list = products.filter((p) => extraCats.includes(p.categoryId) && availableToday(p) && !inCart.has(p.id)).slice(0, 8)
  if (!list.length) return null
  return (
    <div className="upsell">
      <h4>¿Le sumamos algo?</h4>
      <div className="upsell-row">
        {list.map((p) => (
          <motion.button
            key={p.id}
            className="upsell-card"
            whileTap={{ scale: 0.95 }}
            layout
            onClick={() => {
              if (p.optionGroups?.length) return onOpenProduct(p)
              add(p)
              vibrate()
              toast(`${p.name} agregado`, { icon: '✅' })
            }}
          >
            <FoodImage {...imageFor(p)} emoji={p.emoji} alt="" />
            <span className="upsell-name">{p.name}</span>
            <span className="upsell-price">
              {money(p.price)} <Plus size={14} strokeWidth={3} />
            </span>
          </motion.button>
        ))}
      </div>
    </div>
  )
}

export function CartDrawer({ onClose, onCheckout, onEdit, onOpenProduct }) {
  const { config, imageFor } = useStore()
  const cart = useCart()
  const { toast } = useToast()
  const isDesktop = useMediaQuery('(min-width: 860px)')
  useLockBody(true)
  useEscape(onClose)

  const belowMin = config.minOrder > 0 && cart.subtotal < config.minOrder

  const clearAll = () => {
    const backup = cart.items
    cart.clear()
    toast('Vaciamos tu pedido', { icon: '🗑️', action: { label: 'Deshacer', onClick: () => cart.setItems(backup) } })
  }

  const removeItem = (it) => {
    cart.remove(it.key)
    const backup = cart.items
    toast(`Quitamos ${it.name}`, { icon: '🗑️', action: { label: 'Deshacer', onClick: () => cart.setItems(backup) } })
  }

  const motionProps = isDesktop
    ? { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } }
    : { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } }

  return (
    <div className="overlay overlay-right" role="dialog" aria-modal="true" aria-label="Tu pedido">
      <Backdrop onClick={onClose} />
      <motion.aside className="sheet drawer" {...motionProps} transition={{ type: 'spring', stiffness: 380, damping: 38 }}>
        <div className="drawer-head">
          <div>
            <h2>Tu pedido</h2>
            <p>
              {cart.count} {cart.count === 1 ? 'producto' : 'productos'}
            </p>
          </div>
          <div className="drawer-head-actions">
            {cart.count > 0 && (
              <button className="link-btn danger" onClick={clearAll}>
                Vaciar
              </button>
            )}
            <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
              <X size={20} />
            </button>
          </div>
        </div>

        {cart.count === 0 ? (
          <div className="empty-cart">
            <motion.span className="empty-emoji" animate={{ rotate: [0, -10, 10, 0] }} transition={{ duration: 2, repeat: Infinity, repeatDelay: 1 }}>
              🍽️
            </motion.span>
            <h3>Tu plato está vacío</h3>
            <p>Agrega algo rico del menú y aparecerá aquí.</p>
            <button className="btn btn-primary" onClick={onClose}>
              Ver el menú
            </button>
          </div>
        ) : (
          <>
            <div className="drawer-body">
              <ul className="cart-list">
                <AnimatePresence initial={false}>
                  {cart.items.map((it) => (
                    <motion.li
                      key={it.key}
                      layout
                      className="cart-item"
                      initial={{ opacity: 0, x: 30 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -60, height: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 36 }}
                    >
                      <div className="cart-thumb">
                        <FoodImage {...imageFor(it)} emoji={it.emoji} alt="" />
                      </div>
                      <div className="cart-info">
                        <div className="cart-row">
                          <strong>{it.name}</strong>
                          <span className="cart-price">
                            <RollingNumber value={money(it.unitPrice * it.qty)} />
                          </span>
                        </div>
                        {it.lines.length > 0 && <p className="cart-lines">{it.lines.flatMap((l) => l.options.map((o) => o.name)).join(' · ')}</p>}
                        {it.note && <p className="cart-note">📝 {it.note}</p>}
                        <div className="cart-row cart-actions">
                          <QtyStepper value={it.qty} onChange={(q) => (q === 0 ? removeItem(it) : cart.setQty(it.key, q))} size="sm" />
                          <div className="cart-item-btns">
                            <button className="icon-btn sm" onClick={() => onEdit(it)} aria-label={`Editar ${it.name}`}>
                              <Pencil size={15} />
                            </button>
                            <button className="icon-btn sm" onClick={() => removeItem(it)} aria-label={`Quitar ${it.name}`}>
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              <Upsell onOpenProduct={onOpenProduct} />
            </div>

            <div className="drawer-foot">
              <CartGoals />
              <div className="total-row">
                <span>Subtotal</span>
                <strong>
                  <RollingNumber value={money(cart.subtotal)} />
                </strong>
              </div>
              <motion.button className="btn btn-primary btn-block btn-lg" whileTap={{ scale: 0.97 }} disabled={belowMin} onClick={onCheckout}>
                {belowMin ? `Mínimo ${money(config.minOrder)}` : 'Continuar con mis datos'}
                {!belowMin && <ArrowRight size={18} />}
              </motion.button>
            </div>
          </>
        )}
      </motion.aside>
    </div>
  )
}
