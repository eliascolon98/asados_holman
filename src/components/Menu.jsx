import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { Plus, Search, X } from 'lucide-react'
import { useStore } from '../lib/store'
import { itemKey, useCart, useCartActions } from '../lib/cart'
import { useToast } from '../lib/toast'
import { flyToCart } from '../lib/fly'
import { availableToday, daysLabel, money, vibrate } from '../lib/format'
import { BADGES } from '../data/defaultData'
import { FoodImage, QtyStepper } from './ui'

const normalize = (s = '') =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

// memo: la tarjeta solo se vuelve a dibujar si cambia su plato o su cantidad en el carrito
export const ProductCard = memo(function ProductCard({ product, onOpen, index = 0, total = 0, plainQty = 0 }) {
  const { add, setQty } = useCartActions()
  const { imageFor } = useStore()
  const img = imageFor(product)
  const { toast } = useToast()
  const imgRef = useRef(null)
  const canOrder = availableToday(product)
  const simple = !product.optionGroups?.length
  const plainKey = itemKey(product.id, {}, '')
  const restriction = !product.available ? 'Agotado' : !canOrder ? daysLabel(product.days) : ''

  const quickAdd = (e) => {
    e.stopPropagation()
    if (!canOrder) return
    if (!simple) return onOpen(product)
    add(product)
    flyToCart(imgRef.current, { image: img.src, emoji: product.emoji })
    vibrate()
    toast(`${product.name} agregado`, { icon: '✅' })
  }

  return (
    <motion.article
      className={`product-card ${!canOrder ? 'is-disabled' : ''} ${total ? 'in-cart' : ''}`}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ type: 'spring', stiffness: 260, damping: 28, delay: Math.min(index, 6) * 0.04 }}
      whileHover={canOrder ? { y: -4 } : undefined}
      onClick={() => onOpen(product)}
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(product)}
      aria-label={`${product.name}, ${money(product.price)}`}
    >
      <div className="product-media" ref={imgRef}>
        <FoodImage {...img} emoji={product.emoji} alt={product.name} />
        {product.badges?.length > 0 && (
          <div className="product-badges">
            {product.badges.map((b) =>
              BADGES[b] ? (
                <span key={b} className={`badge badge-${b}`}>
                  {BADGES[b].emoji} {BADGES[b].label}
                </span>
              ) : null,
            )}
          </div>
        )}
        {restriction && <span className="product-ribbon">{restriction}</span>}
        <AnimatePresence>
          {total > 0 && (
            <motion.span
              className="product-count"
              initial={{ scale: 0, rotate: -30 }}
              animate={{ scale: 1, rotate: 0 }}
              exit={{ scale: 0 }}
              key="count"
            >
              {total}
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      <div className="product-body">
        <h3>{product.name}</h3>
        <p className="product-desc">{product.description}</p>
        <div className="product-foot">
          <span className="product-price">
            {/* Un plato agotado sin precio no muestra "$0" */}
            {product.price > 0 || canOrder ? money(product.price) : ''}
            {!simple && <small>Personalizable</small>}
          </span>
          {canOrder &&
            (simple && plainQty ? (
              <QtyStepper value={plainQty} onChange={(q) => setQty(plainKey, q)} size="sm" />
            ) : (
              <motion.button
                className="add-btn"
                whileTap={{ scale: 0.85, rotate: 90 }}
                whileHover={{ scale: 1.08 }}
                onClick={quickAdd}
                aria-label={`Agregar ${product.name}`}
              >
                <Plus size={20} strokeWidth={2.8} />
              </motion.button>
            ))}
        </div>
      </div>
    </motion.article>
  )
})

function CategoryTabs({ categories, active, onSelect, query, setQuery }) {
  const scroller = useRef(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const inputRef = useRef(null)

  // Centrar el chip activo dentro del scroller horizontal
  useEffect(() => {
    const el = scroller.current?.querySelector(`[data-cat="${active}"]`)
    if (!el || !scroller.current) return
    const s = scroller.current
    s.scrollTo({ left: el.offsetLeft - s.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' })
  }, [active])

  useEffect(() => {
    if (searchOpen) inputRef.current?.focus()
  }, [searchOpen])

  return (
    <div className="cat-bar">
      <div className="container cat-bar-inner">
        <AnimatePresence initial={false} mode="popLayout">
          {searchOpen ? (
            <motion.div
              key="search"
              className="search-box"
              initial={{ opacity: 0, width: 40 }}
              animate={{ opacity: 1, width: '100%' }}
              exit={{ opacity: 0, width: 40 }}
            >
              <Search size={18} />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Busca ajiaco, pechuga, jugo…"
                aria-label="Buscar en el menú"
              />
              <button
                onClick={() => {
                  setQuery('')
                  setSearchOpen(false)
                }}
                aria-label="Cerrar búsqueda"
              >
                <X size={18} />
              </button>
            </motion.div>
          ) : (
            <motion.div key="tabs" className="cat-tabs-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <button className="search-toggle" onClick={() => setSearchOpen(true)} aria-label="Buscar">
                <Search size={18} />
              </button>
              <LayoutGroup id="cats">
                <nav className="cat-tabs" ref={scroller} aria-label="Categorías">
                  {categories.map((c) => (
                    <button
                      key={c.id}
                      data-cat={c.id}
                      className={`cat-tab ${active === c.id ? 'is-active' : ''}`}
                      onClick={() => onSelect(c.id)}
                    >
                      {active === c.id && (
                        <motion.span layoutId="cat-pill" className="cat-pill" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
                      )}
                      <span className="cat-emoji">{c.emoji}</span>
                      <span>{c.name}</span>
                    </button>
                  ))}
                </nav>
              </LayoutGroup>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

export default function Menu({ onOpen, status }) {
  const { categories, products, config } = useStore()
  const { items } = useCart()
  // Cantidad de cada plato en el carrito (total y "sin opciones") para las tarjetas
  const qty = useMemo(() => {
    const total = {}
    const plain = {}
    for (const it of items) {
      total[it.productId] = (total[it.productId] || 0) + it.qty
      if (it.key === itemKey(it.productId, {}, '')) plain[it.productId] = it.qty
    }
    return { total, plain }
  }, [items])
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(categories[0]?.id)
  const lock = useRef(false)

  const visibleCats = useMemo(
    () => categories.filter((c) => products.some((p) => p.categoryId === c.id)),
    [categories, products],
  )

  // Scroll-spy
  useEffect(() => {
    if (query) return
    const obs = new IntersectionObserver(
      (entries) => {
        if (lock.current) return
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (vis[0]) setActive(vis[0].target.dataset.section)
      },
      { rootMargin: '-140px 0px -55% 0px' },
    )
    document.querySelectorAll('[data-section]').forEach((el) => obs.observe(el))
    return () => obs.disconnect()
  }, [visibleCats, query])

  const select = (id) => {
    setActive(id)
    lock.current = true
    document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setTimeout(() => (lock.current = false), 800)
  }

  const results = useMemo(() => {
    const q = normalize(query.trim())
    if (!q) return null
    return products.filter((p) => normalize(p.name + ' ' + p.description).includes(q))
  }, [query, products])

  // Disponibles primero dentro de cada categoría
  const sortAvail = (list) => [...list].sort((a, b) => Number(availableToday(b)) - Number(availableToday(a)))

  return (
    <section className="menu" id="menu">
      <CategoryTabs categories={visibleCats} active={active} onSelect={select} query={query} setQuery={setQuery} />

      <div className="container">
        <AnimatePresence>
          {!status.open && (
            <motion.div className="closed-banner" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              {/* De mañana, antes de abrir, no decimos "ya cerramos por hoy" */}
              <span className="closed-emoji">{status.laterToday ? '☀️' : '😴'}</span>
              <div>
                <strong>{status.laterToday ? 'Todavía no abrimos la cocina' : config.closedMessage || 'Estamos cerrados por ahora'}</strong>
                <p>
                  {status.detail}.{' '}
                  {config.allowOrdersWhenClosed
                    ? 'Puedes dejar tu pedido programado y te confirmamos al abrir.'
                    : 'Puedes ir mirando el menú y armando tu pedido.'}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {results ? (
          <div className="menu-section">
            <div className="section-head">
              <h2>
                {results.length} {results.length === 1 ? 'resultado' : 'resultados'}
              </h2>
              <p>para “{query}”</p>
            </div>
            {results.length ? (
              <div className="product-grid">
                {results.map((p, i) => (
                  <ProductCard key={p.id} product={p} onOpen={onOpen} index={i} total={qty.total[p.id]} plainQty={qty.plain[p.id]} />
                ))}
              </div>
            ) : (
              <div className="empty-search">
                <span>🤔</span>
                <p>No encontramos eso. Prueba con otra palabra.</p>
              </div>
            )}
          </div>
        ) : (
          visibleCats.map((c) => {
            const list = sortAvail(products.filter((p) => p.categoryId === c.id))
            return (
              <div key={c.id} id={`cat-${c.id}`} data-section={c.id} className="menu-section">
                <div className="section-head">
                  <h2>
                    <span className="section-emoji">{c.emoji}</span> {c.name}
                  </h2>
                  <p>{((n) => `${n} ${n === 1 ? 'disponible' : 'disponibles'} hoy`)(list.filter((p) => availableToday(p)).length)}</p>
                </div>
                <div className="product-grid">
                  {list.map((p, i) => (
                    <ProductCard key={p.id} product={p} onOpen={onOpen} index={i} total={qty.total[p.id]} plainQty={qty.plain[p.id]} />
                  ))}
                </div>
              </div>
            )
          })
        )}
      </div>
    </section>
  )
}
