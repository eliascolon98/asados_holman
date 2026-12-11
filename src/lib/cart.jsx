/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState } from 'react'
import { useStore } from './store'
import { availableToday } from './format'

const CART_KEY = 'almuerzos:cart'
const CUSTOMER_KEY = 'almuerzos:customer'
const LAST_KEY = 'almuerzos:last-order'

const CartCtx = createContext(null)
// Acciones del carrito (agregar, cambiar cantidad): nunca cambian, así las tarjetas
// del menú no se vuelven a dibujar todas cada vez que alguien toca "+".
const CartActionsCtx = createContext(null)

const read = (k, fallback) => {
  try {
    const raw = localStorage.getItem(k)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* sin espacio: ignoramos */
  }
}

export const loadCustomer = () => read(CUSTOMER_KEY, null)
export const saveCustomer = (c) => write(CUSTOMER_KEY, c)
export const forgetCustomer = () => localStorage.removeItem(CUSTOMER_KEY)
export const loadLastOrder = () => read(LAST_KEY, null)
export const saveLastOrder = (o) => write(LAST_KEY, o)

/** Resuelve las selecciones {groupId: [optionId]} contra el producto. */
export function resolveSelections(product, sel = {}) {
  const lines = []
  let extra = 0
  for (const g of product.optionGroups || []) {
    const ids = sel[g.id] || []
    const opts = g.options.filter((o) => ids.includes(o.id))
    if (!opts.length) continue
    extra += opts.reduce((s, o) => s + (Number(o.price) || 0), 0)
    lines.push({ group: g.name, options: opts.map((o) => ({ name: o.name, price: Number(o.price) || 0 })) })
  }
  return { lines, unitPrice: (Number(product.price) || 0) + extra }
}

export const itemKey = (productId, sel = {}, note = '') =>
  productId +
  '|' +
  Object.keys(sel)
    .sort()
    .map((k) => k + ':' + [...sel[k]].sort().join(','))
    .join(';') +
  '|' +
  note.trim().toLowerCase()

export function buildItem(product, sel, qty, note = '') {
  const { lines, unitPrice } = resolveSelections(product, sel)
  return {
    key: itemKey(product.id, sel, note),
    productId: product.id,
    name: product.name,
    image: product.image,
    emoji: product.emoji,
    sel,
    lines,
    note: note.trim(),
    qty,
    unitPrice,
  }
}

const mergeInto = (items, item, at = items.length) => {
  const i = items.findIndex((x) => x.key === item.key)
  if (i >= 0) return items.map((x, j) => (j === i ? { ...x, qty: x.qty + item.qty } : x))
  const next = [...items]
  next.splice(at, 0, item)
  return next
}

function reducer(items, a) {
  switch (a.type) {
    case 'add':
      return mergeInto(items, a.item)
    case 'edit': {
      const at = items.findIndex((x) => x.key === a.oldKey)
      const rest = items.filter((x) => x.key !== a.oldKey)
      return mergeInto(rest, a.item, at < 0 ? rest.length : at)
    }
    case 'qty':
      return items.map((x) => (x.key === a.key ? { ...x, qty: a.qty } : x)).filter((x) => x.qty > 0)
    case 'dec':
      return items.map((x) => (x.key === a.key ? { ...x, qty: x.qty - a.n } : x)).filter((x) => x.qty > 0)
    case 'remove':
      return items.filter((x) => x.key !== a.key)
    case 'set':
      return a.items
    case 'clear':
      return []
    default:
      return items
  }
}

export function CartProvider({ children }) {
  const { products } = useStore()
  const [raw, dispatch] = useReducer(reducer, undefined, () => read(CART_KEY, []))
  const [bump, setBump] = useState(0)

  useEffect(() => write(CART_KEY, raw), [raw])

  // Si el admin elimina o agota un plato, sale del carrito. Y el precio, el nombre y
  // las opciones se toman siempre del menú actual: el carrito queda guardado en el
  // celular y no puede cobrar el precio de ayer.
  const items = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]))
    return raw.flatMap((it) => {
      const p = byId.get(it.productId)
      if (!p || !availableToday(p)) return []
      const { lines, unitPrice } = resolveSelections(p, it.sel)
      return [{ ...it, name: p.name, image: p.image, emoji: p.emoji, lines, unitPrice }]
    })
  }, [raw, products])

  const add = useCallback((product, sel = {}, qty = 1, note = '') => {
    const item = buildItem(product, sel, qty, note)
    dispatch({ type: 'add', item })
    setBump((b) => b + 1)
    return item
  }, [])

  const value = useMemo(() => {
    const count = items.reduce((s, x) => s + x.qty, 0)
    const subtotal = items.reduce((s, x) => s + x.qty * x.unitPrice, 0)
    const qtyOf = (productId) => items.filter((x) => x.productId === productId).reduce((s, x) => s + x.qty, 0)
    return {
      items,
      count,
      subtotal,
      bump,
      qtyOf,
      add,
      edit: (oldKey, product, sel, qty, note) =>
        dispatch({ type: 'edit', oldKey, item: buildItem(product, sel, qty, note) }),
      setQty: (key, qty) => dispatch({ type: 'qty', key, qty }),
      remove: (key) => dispatch({ type: 'remove', key }),
      decrement: (key, n = 1) => dispatch({ type: 'dec', key, n }),
      setItems: (list) => dispatch({ type: 'set', items: list }),
      clear: () => dispatch({ type: 'clear' }),
    }
  }, [items, bump, add])

  const actions = useMemo(() => ({ add, setQty: (key, qty) => dispatch({ type: 'qty', key, qty }) }), [add])

  return (
    <CartActionsCtx.Provider value={actions}>
      <CartCtx.Provider value={value}>{children}</CartCtx.Provider>
    </CartActionsCtx.Provider>
  )
}

export const useCart = () => useContext(CartCtx)
export const useCartActions = () => useContext(CartActionsCtx)
