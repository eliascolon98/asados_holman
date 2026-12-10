import { motion, useMotionValue, useSpring, useTransform } from 'motion/react'
import { ArrowDown, Bike, Clock, RotateCcw, Store } from 'lucide-react'
import { useStore } from '../lib/store'
import { DAYS, money } from '../lib/format'
import { FoodImage } from './ui'

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  show: (i = 0) => ({ opacity: 1, y: 0, transition: { delay: 0.08 * i, type: 'spring', stiffness: 260, damping: 26 } }),
}

export default function Hero({ lastOrder, onRepeat, onExplore }) {
  const { config, products, categories } = useStore()
  const today = DAYS[new Date().getDay()].toLowerCase()
  const mains = products.filter((p) => p.available && p.categoryId === categories[0]?.id)
  const cheapest = (mains.length ? mains : products.filter((p) => p.available)).sort((a, b) => a.price - b.price)[0]
  const featured = products.find((p) => p.badges?.includes('popular') && p.available) || products[0]

  // Parallax suave con el mouse (escritorio)
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 120, damping: 18 })
  const sy = useSpring(my, { stiffness: 120, damping: 18 })
  const rotX = useTransform(sy, [-0.5, 0.5], [8, -8])
  const rotY = useTransform(sx, [-0.5, 0.5], [-10, 10])
  const chipX = useTransform(sx, [-0.5, 0.5], [-16, 16])
  const chipY = useTransform(sy, [-0.5, 0.5], [-12, 12])

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    mx.set((e.clientX - r.left) / r.width - 0.5)
    my.set((e.clientY - r.top) / r.height - 0.5)
  }

  const feeText =
    config.deliveryFeeMode === 'confirm' ? 'Domicilio a convenir' : config.deliveryFee ? `Domicilio ${money(config.deliveryFee)}` : 'Domicilio gratis'

  return (
    <section className="hero" id="top" onPointerMove={onMove} onPointerLeave={() => (mx.set(0), my.set(0))}>
      <div className="hero-bg" aria-hidden="true">
        <span className="blob blob-a" />
        <span className="blob blob-b" />
      </div>
      <div className="container hero-grid">
        <motion.div className="hero-copy" initial="hidden" animate="show">
          <motion.p className="eyebrow ribbon" variants={fadeUp} custom={0}>
            Menú del día · hoy es {today}
          </motion.p>
          <motion.h1 variants={fadeUp} custom={1}>
            Del <span className="hl">fogón
              <svg viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true">
                <motion.path
                  d="M4 14 C 70 4, 150 4, 296 12"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ delay: 0.6, duration: 0.8, ease: 'easeInOut' }}
                />
              </svg>
            </span>{' '}
            a tu mesa
          </motion.h1>
          <motion.p className="hero-lead" variants={fadeUp} custom={2}>
            {config.tagline}. Arma tu pedido en 30 segundos, te llega listo a nuestro WhatsApp
            {config.payments?.nequi ? ' y pagas por Nequi' : ''}.
          </motion.p>

          <motion.ul className="hero-chips" variants={fadeUp} custom={3}>
            <li>
              <Clock size={16} /> {config.deliveryTime}
            </li>
            {config.deliveryEnabled && (
              <li>
                <Bike size={16} /> {feeText}
              </li>
            )}
            {config.pickupEnabled && (
              <li>
                <Store size={16} /> Recoge en el local
              </li>
            )}
          </motion.ul>

          <motion.div className="hero-ctas" variants={fadeUp} custom={4}>
            <motion.button className="btn btn-primary btn-lg" whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={onExplore}>
              Ver el menú <ArrowDown size={18} />
            </motion.button>
            {lastOrder?.items?.length > 0 && (
              <motion.button className="btn btn-ghost btn-lg repeat-btn" whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={onRepeat}>
                <RotateCcw size={18} />
                <span>
                  Repetir mi último pedido
                  <small>{lastOrder.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}</small>
                </span>
              </motion.button>
            )}
          </motion.div>
        </motion.div>

        <motion.div
          className="hero-visual"
          initial={{ opacity: 0, scale: 0.85, rotate: -8 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 90, damping: 16, delay: 0.15 }}
          style={{ rotateX: rotX, rotateY: rotY }}
        >
          <div className="plate">
            <FoodImage src={config.heroImage} width={800} priority alt="Plato del día" emoji={config.logoEmoji} />
          </div>
          {cheapest && (
            <motion.div className="float-wrap chip-a" style={{ x: chipX, y: chipY }}>
              <motion.div className="float-chip" animate={{ y: [0, -8, 0] }} transition={{ duration: 4, repeat: Infinity }}>
                <span className="float-emoji">🍛</span>
                <span>
                  <small>Desde</small>
                  <strong>{money(cheapest.price)}</strong>
                </span>
              </motion.div>
            </motion.div>
          )}
          {featured && (
            <motion.div className="float-wrap chip-b" style={{ x: chipY, y: chipX }}>
              <motion.div className="float-chip" animate={{ y: [0, 8, 0] }} transition={{ duration: 5, repeat: Infinity }}>
                <span className="float-emoji">🔥</span>
                <span>
                  <small>El más pedido</small>
                  <strong>{featured.name}</strong>
                </span>
              </motion.div>
            </motion.div>
          )}
          <motion.div className="float-wrap float-chip chip-c" animate={{ rotate: [0, 6, 0] }} transition={{ duration: 6, repeat: Infinity }}>
            <span className="float-emoji">⏱️</span>
            <strong>{config.deliveryTime}</strong>
          </motion.div>
        </motion.div>
      </div>
    </section>
  )
}
