/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { DEFAULT_DATA } from '../data/defaultData'
import { readableOn } from './format'

// Capa de datos. Hoy persiste en localStorage; cuando haya backend solo
// cambian load()/persist() y el resto de la app queda igual.
const KEY = 'almuerzos:data:v2'
const StoreCtx = createContext(null)

const clone = (o) => JSON.parse(JSON.stringify(o))

/** Categoría de bebidas: marcada en el admin o, si no, por su nombre. */
export const isDrinkCategory = (c) => (c?.type ? c.type === 'drink' : /bebida|jugo|drink/i.test(c?.name || ''))

function normalize(d = {}) {
  const base = clone(DEFAULT_DATA)
  const c = d.config || {}
  return {
    config: {
      ...base.config,
      ...c,
      schedule: { ...base.config.schedule, ...c.schedule },
      payments: { ...base.config.payments, ...c.payments },
      paymentInfo: { ...base.config.paymentInfo, ...c.paymentInfo },
    },
    categories: Array.isArray(d.categories) ? d.categories : base.categories,
    products: Array.isArray(d.products) ? d.products : base.products,
  }
}

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? normalize(JSON.parse(raw)) : clone(DEFAULT_DATA)
  } catch {
    return clone(DEFAULT_DATA)
  }
}

const swap = (arr, i, j) => {
  if (j < 0 || j >= arr.length) return arr
  const next = [...arr]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

function reducer(state, a) {
  switch (a.type) {
    case 'replace':
      return normalize(a.data)
    case 'config':
      return { ...state, config: { ...state.config, ...a.patch } }
    case 'upsertCategory': {
      const exists = state.categories.some((c) => c.id === a.category.id)
      return {
        ...state,
        categories: exists
          ? state.categories.map((c) => (c.id === a.category.id ? a.category : c))
          : [...state.categories, a.category],
      }
    }
    case 'deleteCategory':
      return {
        ...state,
        categories: state.categories.filter((c) => c.id !== a.id),
        products: state.products.filter((p) => p.categoryId !== a.id),
      }
    case 'moveCategory': {
      const i = state.categories.findIndex((c) => c.id === a.id)
      return { ...state, categories: swap(state.categories, i, i + a.dir) }
    }
    case 'upsertProduct': {
      const exists = state.products.some((p) => p.id === a.product.id)
      return {
        ...state,
        products: exists
          ? state.products.map((p) => (p.id === a.product.id ? a.product : p))
          : [...state.products, a.product],
      }
    }
    case 'patchProduct':
      return {
        ...state,
        products: state.products.map((p) => (p.id === a.id ? { ...p, ...a.patch } : p)),
      }
    case 'deleteProduct':
      return { ...state, products: state.products.filter((p) => p.id !== a.id) }
    case 'moveProduct': {
      // Mueve el plato antes/después del vecino de su misma categoría
      const list = state.products
      const i = list.findIndex((p) => p.id === a.id)
      if (i < 0) return state
      let j = i + a.dir
      while (j >= 0 && j < list.length && list[j].categoryId !== list[i].categoryId) j += a.dir
      return { ...state, products: swap(list, i, j) }
    }
    default:
      return state
  }
}

export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, undefined, load)
  const [saveError, setSaveError] = useState(false)
  const [savedAt, setSavedAt] = useState(null)
  const skipWrite = useRef(true)

  // Persistir
  useEffect(() => {
    if (skipWrite.current) {
      skipWrite.current = false
      return
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
      setSaveError(false)
      setSavedAt(Date.now())
    } catch {
      setSaveError(true)
    }
  }, [state])

  // Sincronizar entre pestañas: editas en /admin y la tienda se actualiza sola
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== KEY) return
      skipWrite.current = true
      dispatch({ type: 'replace', data: e.newValue ? JSON.parse(e.newValue) : DEFAULT_DATA })
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Tema
  const { brandColor, name } = state.config
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--brand', brandColor)
    root.style.setProperty('--brand-ink', readableOn(brandColor))
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', brandColor)
  }, [brandColor])
  useEffect(() => {
    document.title = `${name} · Pide tu almuerzo`
  }, [name])

  const value = useMemo(
    () => ({
      ...state,
      dispatch,
      saveError,
      savedAt,
      updateConfig: (patch) => dispatch({ type: 'config', patch }),
      // Foto de un plato (o de un ítem del carrito) con la foto por defecto como respaldo
      imageFor: (p) => {
        if (!p) return {}
        const prod = 'productId' in p ? state.products.find((x) => x.id === p.productId) : p
        const cat = state.categories.find((c) => c.id === (prod?.categoryId ?? p.categoryId))
        const fallback = isDrinkCategory(cat) ? state.config.defaultDrinkImage : state.config.defaultFoodImage
        return { src: prod?.image || p.image || fallback, fallback }
      },
      reset: () => dispatch({ type: 'replace', data: clone(DEFAULT_DATA) }),
      importData: (data) => dispatch({ type: 'replace', data }),
    }),
    [state, saveError, savedAt],
  )

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>
}

export const useStore = () => useContext(StoreCtx)
