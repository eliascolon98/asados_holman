// Sección "Pedidos": cuántos pedidos se enviaron a WhatsApp desde la tienda.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Ban, Bell, Bike, Check, ChevronDown, MessageCircle, RefreshCw, RotateCcw, Store, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { gameInfo, prettyCode } from '../../lib/game-api'
import { deleteOrder, fetchOrders, isActive, nextStep, pendingSince, setOrderStatus, statusLabel } from '../../lib/orders'
import { askNotify, chime, notifySupported, wakeSupported } from '../../lib/alerts'
import { CLOUD } from '../../lib/supabase'
import { useStore } from '../../lib/store'
import { DAYS_SHORT, formatPhone, money } from '../../lib/format'
import { PAYMENT_LABELS, waLink } from '../../lib/whatsapp'
import { useToast } from '../../lib/toast'
import { Card, Segmented, Toggle } from './kit'
import PushCard from './PushCard'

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

// Filtros de la lista por estado
const FILTERS = [
  { id: 'all', label: 'Todos', test: () => true },
  { id: 'nuevo', label: 'Por atender', test: (o) => (o.status || 'nuevo') === 'nuevo' },
  { id: 'curso', label: 'En curso', test: (o) => o.status === 'confirmado' || o.status === 'listo' },
  { id: 'entregado', label: 'Entregados', test: (o) => o.status === 'entregado' },
  { id: 'cancelado', label: 'Cancelados', test: (o) => o.status === 'cancelado' },
]

// Mensaje para avisarle al cliente según el estado
function customerMessage(o, config) {
  const first = o.customer_name?.split(' ')[0] || ''
  const delivery = o.mode === 'delivery'
  switch (o.status) {
    case 'confirmado':
      return `Hola ${first} 👋 ¡Confirmamos tu pedido #${o.code}! Total: ${money(o.total)}${delivery && o.delivery_fee === null ? ' + domicilio' : ''}. ${delivery ? `Llega en aprox. ${config.deliveryTime}.` : 'Te avisamos cuando esté listo para recoger.'} Gracias por pedir en ${config.name} 🔥`
    case 'listo':
      return delivery ? `🛵 ${first}, tu pedido #${o.code} ya va en camino. ¡Buen provecho!` : `✅ ${first}, tu pedido #${o.code} está listo para recoger en ${config.address}.`
    case 'entregado':
      return `¡Gracias por tu pedido, ${first}! Esperamos que lo hayas disfrutado 😋 ${config.name}`
    case 'cancelado':
      return `Hola ${first}, lo sentimos 🙏 no pudimos atender tu pedido #${o.code}.`
    default:
      return `Hola ${first} 👋, te escribimos de ${config.name} por tu pedido #${o.code}.`
  }
}

const timeFmt = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit' })
const dateFmt = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short' })
const when = (iso) => {
  const d = new Date(iso)
  return d >= startOfDay() ? timeFmt.format(d) : `${dateFmt.format(d)} · ${timeFmt.format(d)}`
}

function summarize(all) {
  const list = all.filter(isActive) // los cancelados no cuentan como venta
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

const STEPS = ['nuevo', 'confirmado', 'listo', 'entregado']

function StatusPill({ o }) {
  const st = o.status || 'nuevo'
  return <span className={`st st-${st}`}>{statusLabel(st, o.mode)}</span>
}

function Progress({ o }) {
  const st = o.status || 'nuevo'
  const at = STEPS.indexOf(st)
  if (st === 'cancelado') return <p className="order-cancelled">Pedido cancelado{o.status_at ? ` · ${when(o.status_at)}` : ''}</p>
  return (
    <ol className="order-steps">
      {STEPS.map((s, i) => (
        <li key={s} className={i < at ? 'is-done' : i === at ? 'is-now' : ''}>
          <span>{i < at ? <Check size={12} strokeWidth={3} /> : i + 1}</span>
          <small>{statusLabel(s, o.mode)}</small>
        </li>
      ))}
    </ol>
  )
}

/** Código de juego del pedido, cómo le fue y si usó un cupón. */
function GameInfo({ o }) {
  const [info, setInfo] = useState(null)
  useEffect(() => {
    if (!o.game_code) return
    let alive = true
    gameInfo(o.game_code)
      .then((i) => alive && setInfo(i))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [o.game_code, o.status])
  if (!o.game_code && !o.coupon_code) return null
  const st = o.status || 'nuevo'
  return (
    <div className="order-game">
      {o.coupon_code && (
        <p>
          🎟️ Usó el cupón <b>{o.coupon_code}</b>: -{money(o.discount || 0)}
        </p>
      )}
      {o.game_code && (
        <p>
          🎮 Código de juego <b>{prettyCode(o.game_code)}</b> ·{' '}
          {st === 'nuevo'
            ? 'se activa al confirmar'
            : st === 'cancelado'
              ? 'sin premio (cancelado)'
              : info?.partida
                ? `${info.partida.attempts} intento${info.partida.attempts === 1 ? '' : 's'}, récord ${info.partida.best}`
                : 'aún no ha jugado'}
          {info?.cupon && ` · ganó ${info.cupon.pct}% (${info.cupon.code}${info.cupon.used_at ? `, usado en #${info.cupon.used_in}` : ''})`}
        </p>
      )}
    </div>
  )
}

function OrderRow({ o, onStatus, onDelete }) {
  const { config } = useStore()
  const [open, setOpen] = useState(false)
  const st = o.status || 'nuevo'
  const next = nextStep(st, o.mode)
  return (
    <li className={`order-row ${open ? 'is-expanded' : ''} ${st === 'nuevo' ? 'is-new' : ''} ${st === 'cancelado' ? 'is-cancelled' : ''}`}>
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
        <span className="order-side">
          <span className="order-total">{money(o.total)}</span>
          <StatusPill o={o} />
        </span>
        <ChevronDown size={18} className="order-chev" />
      </button>

      {/* Atajo: confirmar sin abrir el pedido */}
      {!open && st === 'nuevo' && (
        <div className="order-quick">
          <button className="btn btn-primary btn-sm" onClick={() => onStatus(o, 'confirmado')}>
            <Check size={15} /> Confirmar
          </button>
        </div>
      )}

      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="order-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
            <Progress o={o} />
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
            <GameInfo o={o} />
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
              {next && (
                <button className="btn btn-primary btn-sm" onClick={() => onStatus(o, next.to)}>
                  <Check size={15} /> {next.label}
                </button>
              )}
              {o.customer_phone && (
                <a className="btn btn-wa btn-sm" href={waLink(o.customer_phone, customerMessage(o, config))} target="_blank" rel="noopener" title="Abre el chat con un mensaje según el estado">
                  <MessageCircle size={16} /> Avisar al cliente
                </a>
              )}
            </div>
            <div className="order-actions order-actions-minor">
              {st === 'cancelado' ? (
                <button className="link-btn" onClick={() => onStatus(o, 'nuevo')}>
                  <RotateCcw size={15} /> Restaurar pedido
                </button>
              ) : (
                st !== 'entregado' && (
                  <button className="link-btn danger" onClick={() => onStatus(o, 'cancelado')}>
                    <Ban size={15} /> Cancelar pedido
                  </button>
                )
              )}
              <button className="link-btn danger" onClick={() => onDelete(o)}>
                <Trash2 size={15} /> Borrar (prueba)
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}

function AlertsCard({ alerts }) {
  const { toast } = useToast()
  const { prefs, setPrefs, audioOk } = alerts
  return (
    <Card title="🔔 Avisos con el panel abierto" subtitle="Campanita y avisos mientras el admin esté abierto, en cualquier pestaña">
      <div className="alerts-grid">
        <Toggle label="Sonido" hint={audioOk ? 'Suena una campanita con cada pedido' : 'Toca cualquier parte de la página para activarlo'} checked={prefs.sound} onChange={(sound) => setPrefs({ sound })} />
        <Toggle label="Repetir hasta atender" hint="Vuelve a sonar cada 30 s si hay pedidos nuevos sin confirmar" checked={prefs.repeat} onChange={(repeat) => setPrefs({ repeat })} />
        {notifySupported() && (
          <Toggle
            label="Notificación del navegador"
            hint="Aparece aunque estés en otra pestaña o ventana"
            checked={prefs.notify}
            onChange={async (on) => {
              if (on && !(await askNotify())) return toast('El navegador bloqueó las notificaciones. Actívalas en los permisos del sitio.', { tone: 'error', duration: 5000 })
              setPrefs({ notify: on })
            }}
          />
        )}
        {wakeSupported() && <Toggle label="Pantalla siempre encendida" hint="Ideal para dejar una tablet o celular en la cocina" checked={prefs.awake} onChange={(awake) => setPrefs({ awake })} />}
      </div>
      <button className="btn btn-ghost btn-sm" onClick={() => (chime() ? toast('¿Lo escuchaste? 🔔', { icon: '🔊' }) : toast('Toca otra vez para activar el sonido', { icon: '🔈' }))}>
        <Bell size={16} /> Probar sonido
      </button>
    </Card>
  )
}

export default function OrdersSection({ confirm, alerts }) {
  const { toast } = useToast()
  const { config } = useStore()
  const [filter, setFilter] = useState('all')
  const [range, setRange] = useState('today')
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [shown, setShown] = useState(20)
  const [view, setView] = useState('list') // Pedidos | Estadísticas | Avisos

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

  // Llegó un pedido nuevo: recargar la lista
  useEffect(() => {
    if (alerts?.tick) load()
  }, [alerts?.tick, load])

  const changeStatus = async (o, status) => {
    const run = async () => {
      const prev = o.status
      setOrders((list) => list.map((x) => (x.id === o.id ? { ...x, status } : x)))
      try {
        const status_at = await setOrderStatus(o.id, status)
        setOrders((list) => list.map((x) => (x.id === o.id ? { ...x, status, status_at } : x)))
        alerts?.refreshPending()
        const updated = { ...o, status }
        toast(`#${o.code}: ${statusLabel(status, o.mode)}`, {
          icon: status === 'cancelado' ? '🚫' : '✅',
          duration: 5000,
          action:
            o.customer_phone && status !== 'nuevo'
              ? { label: 'Avisar', onClick: () => window.open(waLink(o.customer_phone, customerMessage(updated, config)), '_blank', 'noopener') }
              : undefined,
        })
      } catch {
        setOrders((list) => list.map((x) => (x.id === o.id ? { ...x, status: prev } : x)))
        toast('No se pudo cambiar el estado. ¿Ya corriste el SQL nuevo de pedidos?', { tone: 'error', duration: 5000 })
      }
    }
    if (status !== 'cancelado') return run()
    confirm({
      title: `¿Cancelar el pedido #${o.code}?`,
      message: 'Dejará de contar en las ventas. Luego puedes avisarle al cliente por WhatsApp.',
      yes: 'Cancelar pedido',
      danger: true,
      emoji: '🚫',
      onYes: run,
    })
  }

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

  // Pedidos sin atender de antes del período elegido (p. ej. de anoche viendo "Hoy").
  // Son los que mantienen el aviso y la campanita: deben verse aunque no sean de hoy.
  const overdue = useMemo(() => {
    const start = daysAgo(RANGES[range].days - 1)
    const since = pendingSince()
    return (orders || []).filter((o) => {
      const d = new Date(o.created_at)
      return (o.status || 'nuevo') === 'nuevo' && d >= since && d < start
    })
  }, [orders, range])

  const counts = Object.fromEntries(FILTERS.map((f) => [f.id, current.filter(f.test).length]))
  const visible = current.filter(FILTERS.find((f) => f.id === filter).test)
  const active = current.filter(isActive)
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

  const pendingNow = counts.nuevo + overdue.length

  const tabs = (
    <div className="campaign-tabs orders-tabs">
      <Segmented
        id="orders-view"
        value={view}
        onChange={setView}
        options={[
          { value: 'list', label: <>Pedidos{pendingNow > 0 && <b className="seg-badge">{pendingNow}</b>}</> },
          { value: 'stats', label: 'Estadísticas' },
          { value: 'alerts', label: 'Avisos' },
        ]}
      />
    </div>
  )

  if (view === 'alerts')
    return (
      <>
        {tabs}
        {alerts && CLOUD && <PushCard />}
        {alerts && <AlertsCard alerts={alerts} />}
      </>
    )

  const toolbar = (
    <>
      <div className="orders-toolbar">
        <Segmented id="orders-range" value={range} onChange={(r) => (setRange(r), setShown(20))} options={Object.entries(RANGES).map(([value, r]) => ({ value, label: r.label }))} />
        <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading} aria-label="Actualizar">
          <RefreshCw size={16} className={loading ? 'spin' : ''} /> <span>Actualizar</span>
        </button>
      </div>
      {error === 'failed' && <div className="a-notice is-error">No pudimos cargar los pedidos. Revisa tu conexión y toca Actualizar.</div>}
    </>
  )

  if (view === 'stats')
    return (
      <>
        {tabs}
        {toolbar}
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

        <div className="orders-grid">
          <Card title={range === 'today' ? 'Pedidos por hora' : 'Pedidos por día'}>{orders ? <Chart list={active} range={range} /> : <div className="chart-skel" />}</Card>
          <Card title="Lo más pedido">
            <TopDishes list={active} />
          </Card>
        </div>
      </>
    )

  return (
    <>
      {tabs}
      {toolbar}

      {overdue.length > 0 && (
        <Card
          className="orders-overdue"
          title={`🔔 ${overdue.length === 1 ? '1 pedido' : `${overdue.length} pedidos`} sin atender de días anteriores`}
          subtitle="Por estos suena el aviso. Márcalos como entregados o cancélalos para que dejen de sonar."
        >
          <ul className="order-list">
            {overdue.map((o) => (
              <OrderRow key={o.id} o={o} onStatus={changeStatus} onDelete={remove} />
            ))}
          </ul>
        </Card>
      )}

      <Card title="Pedidos" subtitle={`${current.length} en ${range === 'today' ? 'el día' : `los últimos ${RANGES[range].days} días`}`}>
        <div className="chips order-filters">
          {FILTERS.map((f) => (
            <button key={f.id} className={`chip ${filter === f.id ? 'is-on' : ''} ${f.id === 'nuevo' && counts.nuevo ? 'has-new' : ''}`} onClick={() => (setFilter(f.id), setShown(20))}>
              {f.label} <b>{counts[f.id]}</b>
            </button>
          ))}
        </div>
        {orders && !visible.length ? (
          <p className="a-empty">
            {current.length
              ? 'No hay pedidos con este estado.'
              : `Todavía no hay pedidos ${range === 'today' ? 'hoy' : 'en este período'}. Aparecerán aquí apenas un cliente toque “Enviar a WhatsApp”.`}
          </p>
        ) : (
          <ul className="order-list">
            {visible.slice(0, shown).map((o) => (
              <OrderRow key={o.id} o={o} onStatus={changeStatus} onDelete={remove} />
            ))}
          </ul>
        )}
        {visible.length > shown && (
          <button className="btn btn-ghost btn-block" onClick={() => setShown((n) => n + 30)}>
            Ver más ({visible.length - shown})
          </button>
        )}
      </Card>

      <p className="orders-foot">
        Se registra un pedido cada vez que un cliente toca “Enviar a WhatsApp”. Si no llegó el mensaje al chat, cancélalo o bórralo para que no cuente en las ventas.
        {!CLOUD && ' En modo local solo se ven los pedidos hechos desde este navegador.'}
      </p>
    </>
  )
}
