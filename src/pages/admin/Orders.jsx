// Sección "Pedidos": cuántos pedidos se enviaron a WhatsApp desde la tienda.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Bike, ChevronDown, MessageCircle, RefreshCw, Store, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { deleteOrder, fetchOrders } from '../../lib/orders'
import { CLOUD } from '../../lib/supabase'
import { DAYS_SHORT, formatPhone, money } from '../../lib/format'
import { PAYMENT_LABELS, waLink } from '../../lib/whatsapp'
import { useToast } from '../../lib/toast'
import { Card, Segmented } from './kit'

const DAY = 86400000
const startOfDay = (d = new Date()) => {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
const daysAgo = (n) => new Date(startOfDay().getTime() - n * DAY)

// Período actual y el anterior del mismo largo, para comparar
const RANGES = {
  today: { label: 'Hoy', days: 1, vs: 'ayer' },
  week: { label: '7 días', days: 7, vs: 'los 7 días anteriores' },
  month: { label: '30 días', days: 30, vs: 'los 30 días anteriores' },
}

const timeFmt = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit' })
const dateFmt = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' })
const when = (iso) => {
  const d = new Date(iso)
  return d >= startOfDay() ? timeFmt.format(d) : `${dateFmt.format(d)} · ${timeFmt.format(d)}`
}

function summarize(list) {
  const count = list.length
  const sales = list.reduce((s, o) => s + (o.total || 0), 0)
  const delivery = list.filter((o) => o.mode === 'delivery').length
  return { count, sales, avg: count ? sales / count : 0, delivery }
}

function Trend({ now, before, vs }) {
  if (!before && !now) return <span>Sin pedidos</span>
  if (!before) return <span>Primeros pedidos 🎉</span>
  const pct = Math.round(((now - before) / before) * 100)
  const up = pct >= 0
  return (
    <span className={`trend ${up ? 'is-up' : 'is-down'}`} title={`Comparado con ${vs}`}>
      {up ? <TrendingUp size={14} /> : <TrendingDown size={14} />} {up ? '+' : ''}
      {pct}% vs {vs}
    </span>
  )
}

/** Barras por hora (hoy) o por día (7/30 días). */
function Chart({ list, range }) {
  const bars = useMemo(() => {
    if (range === 'today') {
      const hours = list.map((o) => new Date(o.created_at).getHours())
      const from = Math.min(10, ...hours)
      const to = Math.max(16, ...hours)
      return Array.from({ length: to - from + 1 }, (_, i) => {
        const h = from + i
        return { key: h, label: `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`, title: `${h}:00`, value: hours.filter((x) => x === h).length }
      })
    }
    const days = RANGES[range].days
    return Array.from({ length: days }, (_, i) => {
      const start = daysAgo(days - 1 - i)
      const end = new Date(start.getTime() + DAY)
      const value = list.filter((o) => {
        const d = new Date(o.created_at)
        return d >= start && d < end
      }).length
      const label = days <= 7 ? DAYS_SHORT[start.getDay()] : i % 5 === 4 || i === days - 1 ? String(start.getDate()) : ''
      return { key: start.getTime(), label, title: dateFmt.format(start), value }
    })
  }, [list, range])

  const max = Math.max(1, ...bars.map((b) => b.value))
  return (
    <div className={`chart ${bars.length > 14 ? 'is-dense' : ''}`} role="img" aria-label="Pedidos por período">
      {bars.map((b, i) => (
        <div key={b.key} className="chart-col" title={`${b.title}: ${b.value} pedido${b.value === 1 ? '' : 's'}`}>
          <span className="chart-val">{b.value || ''}</span>
          <motion.span
            className={`chart-bar ${b.value ? '' : 'is-zero'}`}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ delay: i * 0.02, type: 'spring', stiffness: 260, damping: 26 }}
            style={{ height: `${Math.max(4, (b.value / max) * 100)}%` }}
          />
          <small>{b.label}</small>
        </div>
      ))}
    </div>
  )
}

function TopDishes({ list }) {
  const top = useMemo(() => {
    const map = new Map()
    for (const o of list)
      for (const it of o.items || []) {
        const cur = map.get(it.name) || { name: it.name, qty: 0, sales: 0 }
        cur.qty += it.qty
        cur.sales += it.qty * (it.unitPrice || 0)
        map.set(it.name, cur)
      }
    return [...map.values()].sort((a, b) => b.qty - a.qty).slice(0, 5)
  }, [list])

  if (!top.length) return <p className="a-empty">Aún no hay platos vendidos en este período.</p>
  const max = top[0].qty
  return (
    <ol className="top-dishes">
      {top.map((d, i) => (
        <li key={d.name}>
          <span className="top-rank">{i + 1}</span>
          <div>
            <div className="top-row">
              <strong>{d.name}</strong>
              <span>
                {d.qty} · {money(d.sales)}
              </span>
            </div>
            <span className="top-bar">
              <motion.span initial={{ width: 0 }} animate={{ width: `${(d.qty / max) * 100}%` }} transition={{ delay: i * 0.05 }} />
            </span>
          </div>
        </li>
      ))}
    </ol>
  )
}

function OrderRow({ o, onDelete }) {
  const [open, setOpen] = useState(false)
  const first = o.customer_name?.split(' ')[0] || ''
  return (
    <li className={`order-row ${open ? 'is-expanded' : ''}`}>
      <button className="order-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className={`order-mode ${o.mode}`} title={o.mode === 'delivery' ? 'Domicilio' : 'Recoge en el local'}>
          {o.mode === 'delivery' ? <Bike size={16} /> : <Store size={16} />}
        </span>
        <span className="order-main">
          <strong>{o.customer_name || 'Cliente'}</strong>
          <small>
            #{o.code} · {when(o.created_at)} · {o.item_count} ítem{o.item_count === 1 ? '' : 's'}
          </small>
        </span>
        <span className="order-total">{money(o.total)}</span>
        <ChevronDown size={18} className="order-chev" />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="order-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
            <ul className="order-items">
              {o.items.map((it, i) => (
                <li key={i}>
                  <span>
                    <b>{it.qty}×</b> {it.name}
                    {it.options && <small>{it.options}</small>}
                    {it.note && <small>📝 {it.note}</small>}
                  </span>
                  <span>{money(it.qty * it.unitPrice)}</span>
                </li>
              ))}
            </ul>
            <dl className="order-meta">
              <div>
                <dt>Entrega</dt>
                <dd>{o.mode === 'delivery' ? `Domicilio${o.address ? ` · ${o.address}` : ''}` : 'Recoge en el local'}</dd>
              </div>
              {o.mode === 'delivery' && (
                <div>
                  <dt>Domicilio</dt>
                  <dd>{o.delivery_fee === null ? 'Por confirmar' : o.delivery_fee === 0 ? 'Gratis' : money(o.delivery_fee)}</dd>
                </div>
              )}
              <div>
                <dt>Pago</dt>
                <dd>{PAYMENT_LABELS[o.payment] || o.payment || '—'}</dd>
              </div>
              {o.customer_phone && (
                <div>
                  <dt>WhatsApp</dt>
                  <dd>{formatPhone(o.customer_phone)}</dd>
                </div>
              )}
            </dl>
            <div className="order-actions">
              {o.customer_phone && (
                <a className="btn btn-wa btn-sm" href={waLink(o.customer_phone, `Hola ${first} 👋, te escribimos de tu pedido #${o.code}.`)} target="_blank" rel="noopener">
                  <MessageCircle size={16} /> Escribir al cliente
                </a>
              )}
              <button className="link-btn danger" onClick={() => onDelete(o)}>
                <Trash2 size={15} /> Borrar (pedido de prueba)
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}

export default function OrdersSection({ confirm }) {
  const { toast } = useToast()
  const [range, setRange] = useState('today')
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [shown, setShown] = useState(20)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setOrders(await fetchOrders(daysAgo(59)))
      setError(null)
    } catch (e) {
      setError(/pedidos|PGRST205|42P01/.test(`${e?.code} ${e?.message}`) ? 'missing' : 'failed')
    } finally {
      setLoading(false)
    }
  }, [])

  // Cargar al entrar y cada minuto mientras el panel esté a la vista
  useEffect(() => {
    load()
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 60000)
    return () => clearInterval(t)
  }, [load])

  const { current, previous } = useMemo(() => {
    const days = RANGES[range].days
    const start = daysAgo(days - 1)
    const prevStart = daysAgo(days * 2 - 1)
    const all = orders || []
    return {
      current: all.filter((o) => new Date(o.created_at) >= start),
      previous: all.filter((o) => {
        const d = new Date(o.created_at)
        return d >= prevStart && d < start
      }),
    }
  }, [orders, range])

  const now = summarize(current)
  const before = summarize(previous)
  const vs = RANGES[range].vs

  const remove = (o) =>
    confirm({
      title: `¿Borrar el pedido #${o.code}?`,
      message: 'Úsalo para pedidos de prueba. Dejará de contar en las estadísticas.',
      yes: 'Borrar',
      danger: true,
      emoji: '🗑️',
      onYes: async () => {
        try {
          await deleteOrder(o.id)
          setOrders((list) => list.filter((x) => x.id !== o.id))
          toast('Pedido borrado', { icon: '🗑️' })
        } catch {
          toast('No se pudo borrar', { tone: 'error' })
        }
      },
    })

  if (error === 'missing')
    return (
      <div className="a-notice">
        <strong>🧾 Falta un paso en Supabase</strong>
        <p>
          Para contar los pedidos, corre el archivo <b>supabase/pedidos.sql</b> en Supabase → SQL Editor. Después vuelve aquí y toca reintentar.
        </p>
        <button className="btn btn-primary btn-sm" onClick={load}>
          Reintentar
        </button>
      </div>
    )

  return (
    <>
      <div className="orders-toolbar">
        <Segmented id="orders-range" value={range} onChange={(r) => (setRange(r), setShown(20))} options={Object.entries(RANGES).map(([value, r]) => ({ value, label: r.label }))} />
        <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading} aria-label="Actualizar">
          <RefreshCw size={16} className={loading ? 'spin' : ''} /> <span>Actualizar</span>
        </button>
      </div>

      {error === 'failed' && <div className="a-notice is-error">No pudimos cargar los pedidos. Revisa tu conexión y toca Actualizar.</div>}

      <div className="stats stats-4">
        <div className="stat">
          <small>Pedidos</small>
          <strong>{orders ? now.count : '…'}</strong>
          {orders && <Trend now={now.count} before={before.count} vs={vs} />}
        </div>
        <div className="stat">
          <small>Ventas estimadas</small>
          <strong className="stat-money">{orders ? money(now.sales) : '…'}</strong>
          {orders && <Trend now={now.sales} before={before.sales} vs={vs} />}
        </div>
        <div className="stat">
          <small>Ticket promedio</small>
          <strong className="stat-money">{orders ? money(now.avg) : '…'}</strong>
          <span>por pedido</span>
        </div>
        <div className="stat">
          <small>Domicilio / Recoger</small>
          <strong>
            {orders ? now.delivery : '…'}
            <em> / {orders ? now.count - now.delivery : '…'}</em>
          </strong>
          <span>{now.count ? `${Math.round((now.delivery / now.count) * 100)}% a domicilio` : 'Sin pedidos aún'}</span>
        </div>
      </div>

      <Card title={range === 'today' ? 'Pedidos por hora' : 'Pedidos por día'}>{orders ? <Chart list={current} range={range} /> : <div className="chart-skel" />}</Card>

      <div className="orders-grid">
        <Card title="Lo más pedido">
          <TopDishes list={current} />
        </Card>

        <Card title="Últimos pedidos" subtitle={`${now.count} en ${range === 'today' ? 'el día' : `los últimos ${RANGES[range].days} días`}`}>
          {orders && !current.length ? (
            <p className="a-empty">Todavía no hay pedidos {range === 'today' ? 'hoy' : 'en este período'}. Aparecerán aquí apenas un cliente toque “Enviar a WhatsApp”.</p>
          ) : (
            <ul className="order-list">
              {current.slice(0, shown).map((o) => (
                <OrderRow key={o.id} o={o} onDelete={remove} />
              ))}
            </ul>
          )}
          {current.length > shown && (
            <button className="btn btn-ghost btn-block" onClick={() => setShown((n) => n + 30)}>
              Ver más ({current.length - shown})
            </button>
          )}
        </Card>
      </div>

      <p className="orders-foot">
        Se cuenta un pedido cada vez que un cliente toca “Enviar a WhatsApp”. Si luego no envió el mensaje, igual aparece: confirma siempre en el chat.
        {!CLOUD && ' En modo local solo se ven los pedidos hechos desde este navegador.'}
      </p>
    </>
  )
}
