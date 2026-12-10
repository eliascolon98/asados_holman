/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { DEFAULT_DATA } from '../data/defaultData'
import { readableOn } from './format'
import { CLOUD, fetchTienda } from './supabase'

// Capa de datos. Con Supabase configurado, el menú publicado vive en la nube
// (localStorage queda como copia para cargar rápido). Sin Supabase, todo se
// guarda solo en este navegador, como en la primera versión.
const KEY = CLOUD ? 'almuerzos:cloud:v1' : 'almuerzos:data:v2'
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
      game: { ...base.config.game, ...c.game },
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

const sameTime = (a, b) => Boolean(a && b) && Date.parse(a) === Date.parse(b)

export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, undefined, load)
  // Sin copia guardada, en modo nube hay que esperar el menú real antes de mostrar nada
  const [ready, setReady] = useState(() => !CLOUD || localStorage.getItem(KEY) !== null)
  const [loadError, setLoadError] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState(null)
  const skipWrite = useRef(true)

  // Estado de la sincronización con la nube
  const stateRef = useRef(state)
  const writer = useRef(null) // función de guardado; solo existe con un admin conectado
  const timer = useRef(null)
  const version = useRef(0) // cambios hechos en este navegador
  const written = useRef(0) // último cambio confirmado por el servidor
  const remoteAt = useRef(null)
  const remoteEmpty = useRef(false)
  stateRef.current = state

  const pending = () => version.current !== written.current

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const save = writer.current
    if (!save || !pending()) return
    const v = version.current
    const data = stateRef.current
    setSaving(true)
    try {
      remoteAt.current = await save(data)
      remoteEmpty.current = false
      written.current = Math.max(written.current, v)
      setSaveError(false)
      setSavedAt(Date.now())
    } catch {
      setSaveError(true)
    } finally {
      setSaving(false)
    }
    if (pending() && writer.current) timer.current = setTimeout(flush, 700)
  }, [])

  // Persistir: copia local siempre; en la nube, con una pausa para agrupar cambios
  useEffect(() => {
    if (skipWrite.current) {
      skipWrite.current = false
      return
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
      if (!CLOUD) {
        setSaveError(false)
        setSavedAt(Date.now())
      }
    } catch {
      if (!CLOUD) setSaveError(true)
    }
    if (!CLOUD || !writer.current) return
    version.current += 1
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 700)
  }, [state, flush])

  // Traer el menú publicado (al abrir y cada vez que se vuelve a la pestaña)
  const refresh = useCallback(async () => {
    if (!CLOUD || pending()) return
    try {
      const row = await fetchTienda()
      setLoadError(false)
      remoteEmpty.current = !row
      if (row && !pending() && !sameTime(row.updated_at, remoteAt.current)) {
        remoteAt.current = row.updated_at
        skipWrite.current = true
        dispatch({ type: 'replace', data: row.data })
        try {
          localStorage.setItem(KEY, JSON.stringify(normalize(row.data)))
        } catch {
          /* sin espacio: no pasa nada, la copia local es solo para cargar rápido */
        }
      }
      setReady(true)
    } catch {
      setLoadError(true)
    }
  }, [])

  useEffect(() => {
    if (!CLOUD) return
    refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
      else flush() // al salir de la pestaña, guardar lo pendiente ya
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', flush)
    }
  }, [refresh, flush])

  /** El panel registra aquí cómo guardar en la nube cuando entra un admin. */
  const connectWriter = useCallback(
    (save) => {
      writer.current = save
      // Base recién creada: publicar de una vez lo que ve el admin
      if (remoteEmpty.current) {
        version.current += 1
        flush()
      }
      return () => {
        flush()
        writer.current = null
      }
    },
    [flush],
  )

  // Sincronizar entre pestañas: editas en /admin y la tienda se actualiza sola
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== KEY || !e.newValue) return
      skipWrite.current = true
      dispatch({ type: 'replace', data: JSON.parse(e.newValue) })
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
    if (ready) document.title = `${name} · Pide tu almuerzo`
  }, [name, ready])

  const value = useMemo(
    () => ({
      ...state,
      dispatch,
      cloud: CLOUD,
      saveError,
      saving,
      savedAt,
      connectWriter,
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
    [state, saveError, saving, savedAt, connectWriter],
  )

  if (!ready)
    return (
      <div className="boot">
        {loadError ? (
          <>
            <span className="boot-emoji">😕</span>
            <p>No pudimos cargar el menú. Revisa tu conexión.</p>
            <button className="btn btn-primary" onClick={refresh}>
              Reintentar
            </button>
          </>
        ) : (
          <>
            <span className="boot-emoji">🔥</span>
            <p>Cargando el menú…</p>
          </>
        )}
      </div>
    )

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>
}

export const useStore = () => useContext(StoreCtx)
