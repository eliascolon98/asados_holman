import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useAnimate } from 'motion/react'
import { ShoppingBag, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { useCart } from '../lib/cart'
import { useScrolled } from '../lib/hooks'
import { money } from '../lib/format'
import { RollingNumber } from './ui'
import { BrandLogo } from './Logo'

export function StatusPill({ status, compact = false }) {
  return (
    <span className={`status-pill ${status.open ? 'is-open' : 'is-closed'} ${status.closingSoon ? 'is-soon' : ''}`}>
      <span className="status-dot" />
      <strong>{status.label}</strong>
      {!compact && <span className="status-detail">· {status.detail}</span>}
    </span>
  )
}

export function AnnouncementBar() {
  const { config } = useStore()
  const [hidden, setHidden] = useState(false)
  return (
    <AnimatePresence initial={false}>
      {config.announcement && !hidden && (
        <motion.div
          className="announcement"
          initial={{ height: 0 }}
          animate={{ height: 'auto' }}
          exit={{ height: 0 }}
          transition={{ duration: 0.25 }}
        >
          <div className="announcement-inner">
            <div className="marquee">
              <span>{config.announcement}</span>
              <span aria-hidden="true">{config.announcement}</span>
            </div>
            <button className="announcement-close" onClick={() => setHidden(true)} aria-label="Ocultar anuncio">
              <X size={16} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default function Header({ status, onCart }) {
  const { config } = useStore()
  const { count, subtotal, bump } = useCart()
  const scrolled = useScrolled(24)
  const [scope, animate] = useAnimate()

  useEffect(() => {
    if (bump && scope.current) {
      animate(scope.current, { scale: [1, 1.18, 0.94, 1], rotate: [0, -6, 4, 0] }, { duration: 0.5 })
    }
  }, [bump, animate, scope])

  return (
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="container header-inner">
        <a href="#top" className="brand" onClick={(e) => (e.preventDefault(), window.scrollTo({ top: 0, behavior: 'smooth' }))}>
          <motion.span className="brand-logo" whileHover={{ rotate: [0, -12, 10, 0] }} transition={{ duration: 0.5 }}>
            <BrandLogo />
          </motion.span>
          <span className="brand-text">
            <span className="brand-name">{config.name}</span>
            <StatusPill status={status} compact />
          </span>
        </a>

        <div className="header-status">
          <StatusPill status={status} />
        </div>

        <button ref={scope} className={`cart-btn ${count ? 'has-items' : ''}`} data-cart-target onClick={onCart} aria-label={`Ver pedido, ${count} productos`}>
          <ShoppingBag size={20} strokeWidth={2.2} />
          <AnimatePresence>
            {count > 0 && (
              <motion.span className="cart-badge" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                <RollingNumber value={count} />
              </motion.span>
            )}
          </AnimatePresence>
          <span className="cart-btn-total">{count ? money(subtotal) : 'Tu pedido'}</span>
        </button>
      </div>
    </header>
  )
}
