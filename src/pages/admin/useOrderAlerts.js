// Escucha pedidos nuevos mientras el panel está abierto (en cualquier pestaña):
// campanita, aviso en pantalla, notificación y contador de "por atender".
import { useCallback, useEffect, useRef, useState } from 'react'
import { audioReady, chime, keepAwake, notify, onAudioReady } from '../../lib/alerts'
import { countPending, subscribeOrders } from '../../lib/orders'
import { money } from '../../lib/format'
import { useToast } from '../../lib/toast'
import { pushActive } from '../../lib/push'

const PREFS_KEY = 'almuerzos:alerts'
const DEFAULTS = { sound: true, repeat: true, notify: false, awake: false }
const REPEAT_MS = 30000

const loadPrefs = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS_KEY)) }
  } catch {
    return DEFAULTS
  }
}

export function useOrderAlerts(enabled) {
  const { toast } = useToast()
  const [prefs, setPrefsState] = useState(loadPrefs)
  const [pending, setPending] = useState(0)
  const [tick, setTick] = useState(0) // sube con cada pedido nuevo: la sección Pedidos recarga
  const [audioOk, setAudioOk] = useState(audioReady)
  const prefsRef = useRef(prefs)
  const toastRef = useRef(toast)
  useEffect(() => {
    prefsRef.current = prefs
    toastRef.current = toast
  })

  useEffect(() => onAudioReady(() => setAudioOk(true)), [])

  const refreshPending = useCallback(() => {
    countPending()
      .then(setPending)
      .catch(() => {})
  }, [])

  // Pedidos nuevos en vivo + revisar el contador cada minuto (por si otro admin atendió)
  useEffect(() => {
    if (!enabled) return
    refreshPending()
    const sync = setInterval(refreshPending, 60000)
    const stop = subscribeOrders((o) => {
      setTick((t) => t + 1)
      setPending((p) => p + 1)
      const who = o.customer_name || 'Cliente'
      if (prefsRef.current.sound) chime()
      toastRef.current(`Nuevo pedido · ${who} · ${money(o.total)}`, { icon: '🔔', duration: 6000 })
      // Si este celular ya recibe notificaciones push, esa llega sola: no repetirla
      if (prefsRef.current.notify && !pushActive()) notify(`🔔 Nuevo pedido #${o.code}`, `${who} · ${money(o.total)} · ${o.mode === 'delivery' ? 'Domicilio' : 'Recoge en el local'}`, `pedido-${o.code}`)
    })
    return () => {
      clearInterval(sync)
      stop()
    }
  }, [enabled, refreshPending])

  // Repetir la campanita mientras haya pedidos sin atender
  useEffect(() => {
    if (!enabled || !prefs.sound || !prefs.repeat || !pending) return
    const t = setInterval(chime, REPEAT_MS)
    return () => clearInterval(t)
  }, [enabled, prefs.sound, prefs.repeat, pending])

  // Pantalla encendida (tablet de cocina)
  useEffect(() => {
    if (!enabled || !prefs.awake) return
    keepAwake(true)
    return () => void keepAwake(false)
  }, [enabled, prefs.awake])

  // "(2) Pedidos nuevos" en el título de la pestaña
  useEffect(() => {
    if (!enabled || !pending) return
    const prev = document.title
    document.title = `(${pending}) ${pending === 1 ? 'Pedido nuevo' : 'Pedidos nuevos'} · ${prev}`
    return () => {
      document.title = prev
    }
  }, [enabled, pending])

  const setPrefs = useCallback((patch) => {
    setPrefsState((p) => {
      const next = { ...p, ...patch }
      localStorage.setItem(PREFS_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  return { pending, tick, prefs, setPrefs, audioOk, refreshPending }
}
