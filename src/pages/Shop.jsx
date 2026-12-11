import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { useStore } from '../lib/store'
import { loadLastOrder, useCart } from '../lib/cart'
import { useToast } from '../lib/toast'
import { availableToday, getStoreStatus, DAYS, prettyTime } from '../lib/format'
import { waLink } from '../lib/whatsapp'
import Header, { AnnouncementBar } from '../components/Header'
import Hero from '../components/Hero'
import Promises from '../components/Promises'
import Menu from '../components/Menu'
import ProductSheet from '../components/ProductSheet'
import { CartBar, CartDrawer } from '../components/Cart'
import Checkout from '../components/Checkout'
import Success from '../components/Success'
import { WhatsAppIcon } from '../components/ui'
import { BrandLogo } from '../components/Logo'

function useStatus(config) {
  const [status, setStatus] = useState(() => getStoreStatus(config))
  useEffect(() => {
    setStatus(getStoreStatus(config))
    const t = setInterval(() => setStatus(getStoreStatus(config)), 30000)
    return () => clearInterval(t)
  }, [config])
  return status
}

export default function Shop() {
  const { config, products } = useStore()
  const cart = useCart()
  const { toast } = useToast()
  const status = useStatus(config)
  const [sheet, setSheet] = useState(null) // { product, editing? }
  const [cartOpen, setCartOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [done, setDone] = useState(null)
  const [lastOrder, setLastOrder] = useState(() => loadLastOrder())

  const repeat = () => {
    const list = (lastOrder?.items || []).filter((it) => {
      const p = products.find((x) => x.id === it.productId)
      return p && availableToday(p)
    })
    if (!list.length) return toast('Esos platos no están disponibles hoy', { icon: '😔' })
    cart.setItems(list)
    setCartOpen(true)
    if (list.length < lastOrder.items.length) toast('Algunos platos no están hoy, los quitamos', { icon: 'ℹ️' })
  }

  // Estable: las tarjetas del menú están memorizadas y no deben redibujarse por esto
  const openProduct = useCallback((product) => setSheet({ product }), [])

  const editItem = (it) => {
    const product = products.find((p) => p.id === it.productId)
    if (!product) return
    setSheet({ product, editing: { key: it.key, sel: it.sel, qty: it.qty, note: it.note } })
  }

  const finish = (order) => {
    setCheckoutOpen(false)
    setCartOpen(false)
    cart.clear()
    setLastOrder(loadLastOrder())
    setDone(order)
  }

  const overlayOpen = Boolean(sheet || cartOpen || checkoutOpen || done)

  return (
    <div className="shop">
      <AnnouncementBar />
      <Header status={status} onCart={() => setCartOpen(true)} />
      <main>
        <Hero lastOrder={lastOrder} onRepeat={repeat} onExplore={() => document.getElementById('menu')?.scrollIntoView({ behavior: 'smooth' })} />
        <Promises />
        <Menu status={status} onOpen={openProduct} />
      </main>

      <footer className="site-footer">
        <div className="container">
          <div className="team-card">
            <span className="team-emoji" aria-hidden="true">👔</span>
            <div>
              <strong>¿Almuerzo para todo el equipo?</strong>
              <p>Arma un solo pedido con los platos de todos y te lo llevamos junto a la oficina.</p>
            </div>
            <a className="btn btn-primary" href="#menu" onClick={(e) => (e.preventDefault(), document.getElementById('menu')?.scrollIntoView({ behavior: 'smooth' }))}>
              Armar pedido
            </a>
          </div>
        </div>
        <div className="container footer-grid">
          <div>
            <div className="brand">
              <span className="brand-logo"><BrandLogo /></span>
              <span className="brand-name">{config.name}</span>
            </div>
            <p className="footer-slogan">Del fogón a tu mesa · ¡Buen provecho!</p>
            <p>{config.tagline}.</p>
            <p>📍 {config.address}</p>
          </div>
          <div>
            <h4>Horario</h4>
            <ul className="hours">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const s = config.schedule[d]
                return (
                  <li key={d} className={new Date().getDay() === d ? 'is-today' : ''}>
                    <span>{DAYS[d]}</span>
                    <span>{s?.open ? `${prettyTime(s.from)} – ${prettyTime(s.to)}` : 'Cerrado'}</span>
                  </li>
                )
              })}
            </ul>
          </div>
          <div>
            <h4>¿Dudas?</h4>
            <a className="btn btn-wa" href={waLink(config.whatsapp, `Hola ${config.name} 👋, tengo una pregunta`)} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon /> Escríbenos
            </a>
            {/* Carga completa (no navegación interna): así el celular lee el ícono y manifiesto del admin */}
            <a href="/?app=admin#/admin" className="admin-link">
              Administrar
            </a>
          </div>
        </div>
      </footer>

      <CartBar onOpen={() => setCartOpen(true)} hidden={overlayOpen} />

      <AnimatePresence>
        {cartOpen && (
          <CartDrawer
            key="cart"
            onClose={() => setCartOpen(false)}
            onCheckout={() => setCheckoutOpen(true)}
            onEdit={editItem}
            onOpenProduct={(product) => setSheet({ product })}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{checkoutOpen && <Checkout key="checkout" status={status} onClose={() => setCheckoutOpen(false)} onDone={finish} />}</AnimatePresence>
      <AnimatePresence>
        {sheet && <ProductSheet key={sheet.product.id + (sheet.editing?.key || '')} product={sheet.product} editing={sheet.editing} onClose={() => setSheet(null)} />}
      </AnimatePresence>
      <AnimatePresence>{done && <Success key="done" order={done} onNew={() => setDone(null)} />}</AnimatePresence>
    </div>
  )
}
