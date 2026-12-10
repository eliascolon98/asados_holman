// Registro de pedidos enviados a WhatsApp.
// Con Supabase se guardan en la tabla `pedidos` (los clientes solo pueden
// agregar; solo los admins los leen). Sin Supabase, quedan en este navegador.
import { CLOUD, getSupabase, headers, SUPABASE_URL } from './supabase'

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
export function orderRecord({ id, items, customer, order, totals }) {
  const delivery = order.mode === 'delivery'
  return {
    code: id,
    customer_name: customer.name.trim().slice(0, 80),
    customer_phone: customer.phone.replace(/\D/g, '').slice(0, 20),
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
  }
}

/** Guarda el pedido sin hacer esperar al cliente (si falla, el pedido igual sale por WhatsApp). */
export function logOrder(record) {
  if (!CLOUD) {
    const list = [{ ...record, id: Date.now(), created_at: new Date().toISOString() }, ...readLocal()].slice(0, LOCAL_MAX)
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
