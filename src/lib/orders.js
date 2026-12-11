// Registro de pedidos enviados a WhatsApp.
// Con Supabase se guardan en la tabla `pedidos` (los clientes solo pueden
// agregar; solo los admins los leen). Sin Supabase, quedan en este navegador.
import { CLOUD, getSupabase, headers, SUPABASE_URL } from './supabase'
import { phoneDigits } from './format'

const LOCAL_KEY = 'almuerzos:orders'
const LOCAL_MAX = 300

const readLocal = () => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY)) || []
  } catch {
    return []
  }
}

/** Arma la fila que se guarda: compacta, sin fotos ni datos de más. */
export function orderRecord({ id, items, customer, order, totals, gameCode, coupon, consent }) {
  const delivery = order.mode === 'delivery'
  return {
    code: id,
    customer_name: customer.name.trim().slice(0, 80),
    customer_phone: phoneDigits(customer.phone),
    mode: delivery ? 'delivery' : 'pickup',
    payment: order.payment,
    address: delivery ? [customer.address, customer.barrio].map((x) => x?.trim()).filter(Boolean).join(' — ').slice(0, 240) : null,
    items: items.map((it) => ({
      productId: it.productId,
      name: it.name,
      qty: it.qty,
      unitPrice: it.unitPrice,
      options: it.lines.map((l) => `${l.group}: ${l.options.map((o) => o.name).join(', ')}`).join(' · '),
      note: it.note || undefined,
    })),
    item_count: items.reduce((n, it) => n + it.qty, 0),
    subtotal: totals.subtotal,
    delivery_fee: delivery ? totals.deliveryFee : null,
    total: totals.total,
    // Mini juego: código para jugar y cupón canjeado (solo si existen, para no romper bases sin juego.sql)
    ...(gameCode ? { game_code: gameCode } : {}),
    ...(coupon && totals.discount ? { coupon_code: coupon.code, discount: totals.discount } : {}),
    // Autorización de promociones: solo si la base ya tiene la columna (supabase/promos.sql)
    ...(typeof consent === 'boolean' ? { acepta_promos: consent } : {}),
  }
}

/** Guarda el pedido sin hacer esperar al cliente (si falla, el pedido igual sale por WhatsApp). */
export function logOrder(record) {
  if (!CLOUD) {
    const list = [{ ...record, id: Date.now(), status: 'nuevo', created_at: new Date().toISOString() }, ...readLocal()].slice(0, LOCAL_MAX)
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(list))
    } catch {
      /* sin espacio */
    }
    return
  }
  fetch(`${SUPABASE_URL}/rest/v1/pedidos`, {
    method: 'POST',
    headers: { ...headers(), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(record),
    keepalive: true, // sigue aunque el navegador cambie a WhatsApp
  }).catch(() => {})
}

/** Pedidos desde `since` (más recientes primero). Solo funciona con un admin conectado. */
export async function fetchOrders(since) {
  if (!CLOUD) return readLocal().filter((o) => new Date(o.created_at) >= since)
  const sb = await getSupabase()
  const { data, error } = await sb
    .from('pedidos')
    .select('*')
    .gte('created_at', since.toISOString())
    .order('created_at', { ascending: false })
    .limit(2000)
  if (error) throw error
  return data
}

export async function deleteOrder(id) {
  if (!CLOUD) return localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().filter((o) => o.id !== id)))
  const sb = await getSupabase()
  const { error } = await sb.from('pedidos').delete().eq('id', id)
  if (error) throw error
}

/* ---------------- Estados ---------------- */

export const STATUS_ORDER = ['nuevo', 'confirmado', 'listo', 'entregado', 'cancelado']

/** Nombre del estado; "listo" depende de si es domicilio o recoger. */
export function statusLabel(status = 'nuevo', mode) {
  if (status === 'listo') return mode === 'delivery' ? 'En camino' : 'Listo para recoger'
  return { nuevo: 'Nuevo', confirmado: 'Confirmado', entregado: 'Entregado', cancelado: 'Cancelado' }[status] || status
}

/** Siguiente paso y el texto del botón para darlo. */
export function nextStep(status = 'nuevo', mode) {
  if (status === 'nuevo') return { to: 'confirmado', label: 'Confirmar pedido' }
  if (status === 'confirmado') return { to: 'listo', label: mode === 'delivery' ? 'Enviar (en camino)' : 'Marcar listo' }
  if (status === 'listo') return { to: 'entregado', label: 'Marcar entregado' }
  return null
}

export const isActive = (o) => o.status !== 'cancelado'

export async function setOrderStatus(id, status) {
  const status_at = new Date().toISOString()
  if (!CLOUD) {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(readLocal().map((o) => (o.id === id ? { ...o, status, status_at } : o))))
    return status_at
  }
  const sb = await getSupabase()
  const { error } = await sb.from('pedidos').update({ status, status_at }).eq('id', id)
  if (error) throw error
  return status_at
}

/** Pedidos nuevos sin atender (últimas 48 h). */
/** Desde cuándo cuenta un pedido "sin atender" (aviso, campanita y contador): últimas 48 h. */
export const pendingSince = () => new Date(Date.now() - 2 * 86400000)

export async function countPending() {
  const since = pendingSince()
  if (!CLOUD) return readLocal().filter((o) => (o.status || 'nuevo') === 'nuevo' && new Date(o.created_at) >= since).length
  const sb = await getSupabase()
  const { count, error } = await sb
    .from('pedidos')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'nuevo')
    .gte('created_at', since.toISOString())
  if (error) throw error
  return count || 0
}

/**
 * Avisa de cada pedido nuevo. Usa tiempo real de Supabase y, por si la
 * conexión se cae, revisa también cada 30 s. Devuelve la función para dejar de escuchar.
 */
export function subscribeOrders(onNew) {
  const seen = new Set()
  let since = new Date().toISOString()
  const emit = (o) => {
    if (!o || seen.has(o.id)) return
    seen.add(o.id)
    if (Date.parse(o.created_at) > Date.parse(since)) since = o.created_at
    onNew(o)
  }

  if (!CLOUD) {
    // Modo local: la tienda abierta en otra pestaña de este navegador
    const onStorage = (e) => {
      if (e.key !== LOCAL_KEY) return
      readLocal()
        .filter((o) => Date.parse(o.created_at) > Date.parse(since))
        .reverse()
        .forEach(emit)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }

  let channel
  let client
  let stopped = false
  getSupabase().then((sb) => {
    if (stopped) return
    client = sb
    // Nombre único: Supabase reutiliza canales con el mismo nombre y no deja volver a suscribirlos
    channel = sb
      .channel(`pedidos-nuevos-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pedidos' }, (p) => emit(p.new))
      .subscribe()
  })
  const poll = setInterval(async () => {
    try {
      const sb = await getSupabase()
      const { data } = await sb.from('pedidos').select('*').gt('created_at', since).order('created_at').limit(50)
      data?.forEach(emit)
    } catch {
      /* se reintenta en la próxima vuelta */
    }
  }, 30000)

  return () => {
    stopped = true
    clearInterval(poll)
    if (channel) client.removeChannel(channel)
  }
}
