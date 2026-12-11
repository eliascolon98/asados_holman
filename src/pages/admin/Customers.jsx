// Campaña → Clientes: analítica de los pedidos para hacer publicidad y
// atender mejor a los clientes que más piden (mensajes por WhatsApp, uno a uno).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CalendarClock, ChevronLeft, ChevronRight, Contact, Copy, Crown, Gift, Lightbulb, MapPin, MessageCircle, RefreshCw, Search, Sparkles, TrendingDown, Utensils, X } from 'lucide-react'
import { useStore } from '../../lib/store'
import { useToast } from '../../lib/toast'
import { money, formatPhone } from '../../lib/format'
import { fetchOrders } from '../../lib/orders'
import { analyze, buildMessage, canMessage, markContacted, MESSAGE_KINDS, onDays, readContacted, readOptOut, SEGMENT_RULES, setOptOut, suggestedKind, toVCard } from '../../lib/insights'
import { campaignLink, captionFor, TEMPLATES } from '../../lib/posts'
import { waLink } from '../../lib/whatsapp'
import { WhatsAppIcon } from '../../components/ui'
import { Card, Segmented, Toggle } from './kit'

const DAY = 86400000
const RANGES = [
  { value: '30', label: '30 días' },
  { value: '90', label: '90 días' },
  { value: '365', label: '1 año' },
]

const SEGMENTS = [
  { id: 'all', label: 'Todos' },
  { id: 'consent', label: 'Aceptan mensajes', needsConsent: true },
  { id: 'today', label: 'Su favorito está hoy' },
  { id: 'weekday', label: 'Suele pedir hoy' },
  { id: 'due', label: 'Le toca pedir' },
  { id: 'reward', label: 'Cerca del premio', needsCard: true },
  { id: 'welcome', label: 'Bienvenida' },
  { id: 'loyal', label: 'Frecuentes' },
  { id: 'big', label: 'Pedidos grandes' },
  { id: 'lapsed', label: 'Por recuperar' },
]

const inSegment = (c, id) => {
  if (id === 'all') return true
  if (id === 'loyal') return c.segments.includes('vip') || c.segments.includes('frequent')
  if (id === 'reward') return c.segments.includes('reward') || c.segments.includes('earned')
  return c.segments.includes(id)
}

const BADGES = {
  vip: { label: 'VIP', cls: 'is-vip' },
  frequent: { label: 'Frecuente', cls: 'is-freq' },
  new: { label: 'Nuevo', cls: 'is-new' },
}

/** Días que pasaron desde `ts`. */
const daysFrom = (ts) => Math.floor((Date.now() - ts) / DAY)
const ago = (days) => (days <= 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`)
const hour12 = (h) => `${((h + 11) % 12) + 1}${h < 12 ? ' am' : ' pm'}`
const hourLabel = (h) => `${hour12(h)} – ${hour12((h + 1) % 24)}`
const postTime = (h) => {
  // Hora y media antes de la hora pico, para que alcancen a ver el estado
  const m = (((h * 60 - 90) % 1440) + 1440) % 1440
  const hh = Math.floor(m / 60)
  return `${((hh + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
/** Para buscar sin importar tildes ni mayúsculas. */
const fold = (s = '') => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const PAGE_SIZES = [10, 25, 50]

/** Números de página a mostrar: 1 … 4 5 6 … 12 */
function pageItems(page, pages) {
  const set = new Set([0, pages - 1, page - 1, page, page + 1].filter((p) => p >= 0 && p < pages))
  const sorted = [...set].sort((a, b) => a - b)
  const out = []
  sorted.forEach((p, i) => {
    if (i && p - sorted[i - 1] > 1) out.push(`gap-${p}`)
    out.push(p)
  })
  return out
}

function Pager({ page, pages, total, size, onPage, onSize }) {
  const from = page * size + 1
  const to = Math.min(total, (page + 1) * size)
  return (
    <div className="pager">
      <span className="pager-info">
        {from}–{to} de {total}
      </span>
      {pages > 1 && (
        <nav className="pager-pages" aria-label="Páginas de clientes">
          <button className="pager-btn" onClick={() => onPage(page - 1)} disabled={page === 0} aria-label="Página anterior">
            <ChevronLeft size={16} />
          </button>
          {pageItems(page, pages).map((p) =>
            typeof p === 'string' ? (
              <span key={p} className="pager-gap">
                …
              </span>
            ) : (
              <button key={p} className={`pager-btn ${p === page ? 'is-on' : ''}`} onClick={() => onPage(p)} aria-current={p === page ? 'page' : undefined} aria-label={`Página ${p + 1}`}>
                {p + 1}
              </button>
            ),
          )}
          <button className="pager-btn" onClick={() => onPage(page + 1)} disabled={page >= pages - 1} aria-label="Página siguiente">
            <ChevronRight size={16} />
          </button>
        </nav>
      )}
      <label className="pager-size">
        <span>Por página</span>
        <select value={size} onChange={(e) => onSize(Number(e.target.value))}>
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

/* ---------------- Tarjeta de sellos ---------------- */

function Stamps({ card }) {
  return (
    <span className="stamps" aria-label={`${card.justEarned ? card.every : card.stamps} de ${card.every} pedidos`}>
      {Array.from({ length: card.every }, (_, i) => (
        <i key={i} className={card.justEarned || i < card.stamps ? 'is-on' : ''} />
      ))}
    </span>
  )
}

/* ---------------- Mensaje a un cliente ---------------- */

function MessageSheet({ c, store, contactedAt, allowed, consentReady, optedOut, onOptOut, onSent, onClose }) {
  const { config } = store
  const loyalty = config.campaign?.loyalty
  const kinds = MESSAGE_KINDS.filter((k) => !k.needsCard || c.card)
  const [kind, setKind] = useState(() => suggestedKind(c))
  const [gift, setGift] = useState('un jugo')
  const opts = { storeName: config.name, link: campaignLink(config), gift, loyalty }
  const [text, setText] = useState(() => buildMessage(suggestedKind(c), c, opts))

  const pick = (k) => {
    setKind(k)
    setText(buildMessage(k, c, opts))
  }

  return (
    <div className="overlay overlay-right" role="dialog" aria-modal="true" aria-label={`Mensaje para ${c.name}`}>
      <motion.div className="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="sheet editor msg-sheet" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 400, damping: 38 }}>
        <div className="drawer-head">
          <div>
            <h2>{c.name}</h2>
            <p>
              {formatPhone(c.phone)} · {plural(c.ordersAll, 'pedido', 'pedidos')} · {money(c.spent)}
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="editor-body">
          <div className="msg-facts">
            {c.favorite && (
              <span>
                ❤️ Siempre pide <b>{c.favorite.name}</b>
              </span>
            )}
            {c.recommend ? (
              <span>
                ✨ Para hoy: <b>{c.recommend.name}</b>
                {c.reason === 'favorite' ? ' (su favorito está hoy)' : c.reason === 'new' ? ' (no lo ha probado)' : ''}
              </span>
            ) : (
              <span>⚠️ No tienes platos activos hoy: el mensaje no recomienda ninguno.</span>
            )}
            {(c.every || c.favDay !== null) && (
              <span>
                📅 {c.favDay !== null ? `Suele pedir ${onDays(c.favDay)}` : ''}
                {c.favDay !== null && c.every ? ' · ' : ''}
                {c.every ? `pide cada ~${plural(c.every, 'día', 'días')}` : ''}
              </span>
            )}
            {c.card && (
              <span className="msg-card">
                ⭐ Tarjeta: <Stamps card={c.card} /> {c.card.justEarned ? '¡ganó su premio!' : `le faltan ${c.card.toGo}`}
              </span>
            )}
            <span>
              🕑 Último pedido {ago(c.daysSince)}
              {contactedAt ? ` · le escribiste ${ago(daysFrom(contactedAt))}` : ''}
            </span>
          </div>

          <div className="chips msg-kinds">
            {kinds.map((k) => (
              <button key={k.id} className={`chip ${kind === k.id ? 'is-on' : ''}`} onClick={() => pick(k.id)}>
                {k.label}
              </button>
            ))}
          </div>

          {(kind === 'thanks' || kind === 'referral') && (
            <label className="msg-gift">
              <span>{kind === 'referral' ? 'Premio por recomendarte (vacío = sin premio)' : 'Regalo de cortesía (vacío = sin regalo)'}</span>
              <input
                value={gift}
                onChange={(e) => {
                  setGift(e.target.value)
                  setText(buildMessage(kind, c, { ...opts, gift: e.target.value.trim() }))
                }}
                placeholder="un jugo, una sopa…"
              />
            </label>
          )}

          <textarea className="msg-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} />

          {!allowed && (
            <div className="a-notice msg-blocked">
              {optedOut
                ? 'Este cliente pidió que no le escribamos más. Respeta su decisión: no le envíes promociones.'
                : c.consent === false
                  ? 'En su último pedido este cliente no aceptó recibir promociones.'
                  : 'Este cliente todavía no ha autorizado mensajes. Cuando vuelva a pedir y marque la casilla, podrás escribirle.'}
            </div>
          )}
          {allowed && (
            <p className="msg-note">
              Se abre WhatsApp con el mensaje escrito: revísalo y toca enviar.
              {consentReady ? ' Este cliente aceptó recibir promociones en su último pedido.' : ' Escríbele solo a clientes que acepten recibir mensajes.'}
            </p>
          )}

          <label className="switch-row optout-row">
            <span>
              <strong>Pidió que no le escribamos más</strong>
              <small>Si te lo pide por WhatsApp, márcalo aquí y no saldrá para mensajes ni en Contactos.</small>
            </span>
            <input type="checkbox" className="switch" checked={optedOut} onChange={(e) => onOptOut(e.target.checked)} />
          </label>
        </div>

        <div className="drawer-foot share-foot">
          {allowed ? (
          <a
            className="btn btn-wa btn-block"
            href={waLink(c.phone, text)}
            target="_blank"
            rel="noopener"
            onClick={() => {
              onSent(c.key)
              onClose()
            }}
          >
            <WhatsAppIcon /> Abrir chat de {c.first || 'cliente'}
          </a>
          ) : (
            <button className="btn btn-wa btn-block" disabled>
              <WhatsAppIcon /> Sin autorización para escribirle
            </button>
          )}
        </div>
      </motion.div>
    </div>
  )
}

/* ---------------- Tarjeta de fidelidad (configuración) ---------------- */

function LoyaltyCard() {
  const { config, updateConfig } = useStore()
  const campaign = config.campaign || {}
  const loyalty = { enabled: false, every: 10, gift: 'un almuerzo', ...campaign.loyalty }
  const set = (patch) => updateConfig({ campaign: { ...campaign, loyalty: { ...loyalty, ...patch } } })
  return (
    <Card title="Tarjeta de fidelidad" subtitle="Como la tarjeta de sellos del local, pero sola: cada pedido suma un sello.">
      <Toggle label="Usar tarjeta de fidelidad" hint="Verás los sellos de cada cliente y a quién le falta poco para el premio" checked={loyalty.enabled} onChange={(v) => set({ enabled: v })} />
      {loyalty.enabled && (
        <div className="a-grid-2 loyalty-fields">
          <label className="msg-gift">
            <span>Premio cada</span>
            <select value={loyalty.every} onChange={(e) => set({ every: Number(e.target.value) })}>
              {[5, 6, 8, 10, 12, 15].map((n) => (
                <option key={n} value={n}>
                  {n} pedidos
                </option>
              ))}
            </select>
          </label>
          <label className="msg-gift">
            <span>El premio es</span>
            <input value={loyalty.gift} onChange={(e) => set({ gift: e.target.value })} placeholder="un almuerzo, un jugo…" />
          </label>
        </div>
      )}
      {loyalty.enabled && <p className="msg-note">Cuenta los pedidos del último año. Cuando un cliente completa la tarjeta, sale en “Cerca del premio” para que le avises.</p>}
    </Card>
  )
}

/* ---------------- Sección ---------------- */

export default function CustomersSection({ onMakePiece }) {
  const store = useStore()
  const { toast } = useToast()
  const [range, setRange] = useState('90')
  const [orders, setOrders] = useState(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [segment, setSegment] = useState('all')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(10)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(null)
  const [contacted, setContacted] = useState(readContacted)
  const [optOut, setOptOutState] = useState(readOptOut)
  const consentReady = !!store.config.campaign?.consentReady
  const allowed = (c) => canMessage(c, { consentReady, optOut })
  const inSeg = (c, id) => (id === 'consent' ? allowed(c) : inSegment(c, id))
  const listRef = useRef(null)
  const loyaltyOn = !!store.config.campaign?.loyalty?.enabled

  // Siempre se trae el último año: la tarjeta de fidelidad y el ritmo de cada cliente lo necesitan
  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      setOrders(await fetchOrders(new Date(Date.now() - 365 * DAY)))
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const data = useMemo(() => (orders ? analyze(orders, store, { days: Number(range) }) : null), [orders, store, range])
  const segments = SEGMENTS.filter((s) => (!s.needsCard || loyaltyOn) && (!s.needsConsent || consentReady))
  const q = fold(query.trim())
  const qDigits = query.replace(/\D/g, '')
  const list = data
    ? data.customers.filter((c) => inSeg(c, segment) && (!q || fold(c.name).includes(q) || (qDigits.length >= 3 && c.phone.includes(qDigits))))
    : []
  const pages = Math.max(1, Math.ceil(list.length / pageSize))
  const current = Math.min(page, pages - 1)
  const pageList = list.slice(current * pageSize, (current + 1) * pageSize)
  const toPage = (p) => {
    setPage(p)
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
  const counts = Object.fromEntries(SEGMENTS.map((s) => [s.id, data ? data.customers.filter((c) => inSeg(c, s.id)).length : 0]))
  // En "Para hacer hoy" solo cuentan los clientes a los que sí se les puede escribir
  const ready = Object.fromEntries(SEGMENTS.map((s) => [s.id, data ? data.customers.filter((c) => allowed(c) && inSeg(c, s.id)).length : 0]))
  const topFood = data?.dishes.filter((d) => !d.isDrink).slice(0, 5) || []
  const best = topFood[0]
  const openCustomer = data?.customers.find((c) => c.key === open)
  const segLabel = segments.find((s) => s.id === segment)?.label || 'Todos'

  const goTo = (id) => {
    setSegment(id)
    setPage(0)
    setQuery('')
    requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  const copy = async (text, msg) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(msg, { icon: '📋' })
    } catch {
      toast('No pudimos copiar el texto', { tone: 'error' })
    }
  }

  const exportContacts = () => {
    const ok = list.filter(allowed)
    if (!ok.length) return toast('Nadie en esta lista ha autorizado mensajes todavía', { tone: 'error' })
    const blob = new Blob([toVCard(ok, 'Fogón')], { type: 'text/vcard' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `clientes-fogon-${segLabel.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, '-')}.vcf`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    const left = list.length - ok.length
    toast(`${plural(ok.length, 'contacto listo', 'contactos listos')} para guardar${left ? ` · ${left} sin autorización quedaron por fuera` : ''}`, { icon: '📇' })
  }

  const menuTemplate = TEMPLATES.find((t) => t.id === 'menu')
  const broadcast = menuTemplate && !menuTemplate.data(store).empty ? captionFor(store, menuTemplate) : ''

  // "Para hacer hoy": grupos a los que vale la pena escribirles hoy
  const todo = data
    ? [
        { id: 'today', icon: '❤️', text: `${plural(ready.today, 'cliente tiene', 'clientes tienen')} hoy su plato favorito` },
        { id: 'weekday', icon: '📅', text: `${plural(ready.weekday, 'cliente suele', 'clientes suelen')} pedir este día de la semana` },
        { id: 'due', icon: '⏱️', text: `A ${plural(ready.due, 'cliente le', 'clientes les')} toca pedir según su ritmo` },
        loyaltyOn && { id: 'reward', icon: '⭐', text: `${plural(ready.reward, 'cliente está', 'clientes están')} cerca de su premio` },
        { id: 'welcome', icon: '👋', text: `${plural(ready.welcome, 'cliente nuevo espera', 'clientes nuevos esperan')} un mensaje de bienvenida` },
        { id: 'lapsed', icon: '💔', text: `${plural(ready.lapsed, 'cliente lleva', 'clientes llevan')} tiempo sin pedir` },
      ].filter((t) => t && ready[t.id] > 0)
    : []

  return (
    <>
      <div className="orders-toolbar">
        <Segmented id="cust-range" value={range} onChange={(v) => (setRange(v), setPage(0))} options={RANGES} />
        <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading} aria-label="Actualizar">
          <RefreshCw size={16} className={loading ? 'spin' : ''} /> <span>Actualizar</span>
        </button>
      </div>

      {failed && <div className="a-notice is-error">No pudimos cargar los pedidos. Revisa tu conexión y toca Actualizar.</div>}

      {!consentReady && (
        <div className="a-notice">
          <p>
            <strong>Falta la autorización de tus clientes.</strong> Por la Ley 1581 (Habeas Data) necesitas su permiso para mandarles promociones. Corre el archivo <code>supabase/promos.sql</code> en Supabase y el formulario de pedido mostrará la casilla “Quiero recibir el menú y promociones”.
          </p>
        </div>
      )}

      <div className="stats stats-4">
        <div className="stat">
          <small>Clientes</small>
          <strong>{data ? data.kpis.customers : '…'}</strong>
          <span>{data ? `${plural(data.kpis.newCustomers, 'nuevo', 'nuevos')} · ${plural(data.kpis.orders, 'pedido', 'pedidos')}` : 'Cargando…'}</span>
        </div>
        <div className="stat">
          <small>Vuelven a pedir</small>
          <strong>{data ? `${data.kpis.repeatPct}%` : '…'}</strong>
          <span>{data ? `${plural(data.kpis.repeat, 'cliente', 'clientes')} con 2 o más pedidos` : ''}</span>
        </div>
        <div className="stat">
          <small>Pedidos por cliente</small>
          <strong>{data ? data.kpis.perCustomer.toFixed(1).replace('.', ',') : '…'}</strong>
          <span>en promedio</span>
        </div>
        <div className="stat">
          <small>Gasto por cliente</small>
          <strong className="stat-money">{data ? money(data.kpis.spentPerCustomer) : '…'}</strong>
          <span>en el período</span>
        </div>
      </div>

      {data && (todo.length > 0 || broadcast) && (
        <Card title="Para hacer hoy" subtitle="A quién escribirle hoy, según lo que sabemos de cada cliente">
          <ul className="todo-list">
            {todo.map((t) => (
              <li key={t.id}>
                <button onClick={() => goTo(t.id)}>
                  <span className="todo-icon">{t.icon}</span>
                  <span>{t.text}</span>
                  <b>Ver</b>
                </button>
              </li>
            ))}
            {broadcast && (
              <li>
                <button onClick={() => copy(broadcast, 'Mensaje del día copiado: pégalo en tu lista de difusión')}>
                  <span className="todo-icon">📣</span>
                  <span>Copia el menú de hoy para tu lista de difusión de WhatsApp</span>
                  <b>
                    <Copy size={14} /> Copiar
                  </b>
                </button>
              </li>
            )}
          </ul>
        </Card>
      )}

      {data && data.kpis.orders > 0 && (
        <Card title="Ideas para tu publicidad" subtitle="Salen de lo que de verdad te piden">
          <ul className="ideas">
            {best && (
              <li>
                <Sparkles size={18} />
                <div>
                  <strong>{best.name} es tu plato más pedido</strong>
                  <span>
                    {plural(best.qty, 'porción', 'porciones')} a {plural(best.customers, 'cliente', 'clientes')}. Haz una pieza de “El más pedido”.
                  </span>
                </div>
                {best.today ? (
                  <button className="btn btn-primary btn-sm" onClick={() => onMakePiece('favorito', { productId: best.productId })}>
                    Hacer pieza
                  </button>
                ) : (
                  <span className="idea-off">No está activo hoy</span>
                )}
              </li>
            )}
            {data.proof.orders >= 20 && (
              <li>
                <Crown size={18} />
                <div>
                  <strong>{data.proof.orders} almuerzos servidos en el último mes</strong>
                  <span>Las cifras reales venden: muestra cuántos te piden y cuántos vuelven.</span>
                </div>
                <button className="btn btn-primary btn-sm" onClick={() => onMakePiece('cifras', { extra: data.proof })}>
                  Hacer pieza
                </button>
              </li>
            )}
            {data.peak.hour !== null && (
              <li>
                <Lightbulb size={18} />
                <div>
                  <strong>
                    Te piden más de {hourLabel(data.peak.hour)}
                    {data.peak.day !== null ? `, sobre todo ${onDays(data.peak.day)}` : ''}
                  </strong>
                  <span>Publica tu estado hacia las {postTime(data.peak.hour)} para que te vean antes de almorzar.</span>
                </div>
              </li>
            )}
            {data.peak.slowDay !== null && data.peak.slowDay !== data.peak.day && (
              <li>
                <CalendarClock size={18} />
                <div>
                  <strong>{'L' + onDays(data.peak.slowDay).slice(1)} te piden menos</strong>
                  <span>Dale un empujón a ese día: un plato especial o una promo solo {onDays(data.peak.slowDay)}, y publícalo desde la noche anterior.</span>
                </div>
              </li>
            )}
            {data.slow.map((s) => (
              <li key={s.product.id}>
                <TrendingDown size={18} />
                <div>
                  <strong>{s.product.name} casi no sale</strong>
                  <span>{s.qty ? `Solo ${plural(s.qty, 'porción', 'porciones')} en el período.` : 'Nadie lo ha pedido en el período.'} Una pieza con foto puede moverlo, o sácalo del menú.</span>
                </div>
                <button className="btn btn-ghost btn-sm" onClick={() => onMakePiece('plato', { productId: s.product.id })}>
                  Hacer pieza
                </button>
              </li>
            ))}
            {data.combos.map((c) => (
              <li key={c.a + c.b}>
                <Utensils size={18} />
                <div>
                  <strong>
                    {c.pct}% de quienes piden {c.a} también llevan {c.b}
                  </strong>
                  <span>Arma un combo “{c.a} + {c.b}” con un precio especial: sube el valor de cada pedido.</span>
                </div>
              </li>
            ))}
            {data.barrios[0] && data.barrios[0].orders >= 3 && (
              <li>
                <MapPin size={18} />
                <div>
                  <strong>
                    {data.barrios[0].name} es el barrio que más te pide
                  </strong>
                  <span>
                    {plural(data.barrios[0].orders, 'pedido', 'pedidos')}
                    {data.barrios[1] ? `, seguido de ${data.barrios[1].name}` : ''}. Publica en los grupos de WhatsApp o Facebook de ese barrio y reparte volantes con tu QR.
                  </span>
                </div>
              </li>
            )}
            {data.kpis.customers >= 10 && data.kpis.repeatPct >= 30 && (
              <li>
                <Gift size={18} />
                <div>
                  <strong>{Math.floor(data.kpis.repeatPct / 10)} de cada 10 clientes vuelven a pedir</strong>
                  <span>Úsalo en tus textos: “{Math.floor(data.kpis.repeatPct / 10)} de cada 10 clientes repiten. ¿Ya nos probaste?”</span>
                </div>
              </li>
            )}
          </ul>
        </Card>
      )}

      <div className="orders-grid">
        <div className="cust-side">
          <Card title="Lo más vendido">
            {!data ? (
              <div className="chart-skel" />
            ) : topFood.length ? (
              <ol className="top-dishes">
                {topFood.map((d, i) => (
                  <li key={d.key}>
                    <span className="top-rank">{i + 1}</span>
                    <div>
                      <div className="top-row">
                        <strong>{d.name}</strong>
                        <span>
                          {d.qty} · {plural(d.customers, 'cliente', 'clientes')}
                        </span>
                      </div>
                      <span className="top-bar">
                        <motion.span initial={{ width: 0 }} animate={{ width: `${(d.qty / topFood[0].qty) * 100}%` }} transition={{ delay: i * 0.05 }} />
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="a-empty">Aún no hay platos vendidos en este período.</p>
            )}
          </Card>
          <LoyaltyCard />
        </div>

        <div ref={listRef} className="cust-anchor">
          <Card
            title="Tus clientes"
            subtitle={`Frecuente: ${SEGMENT_RULES.frequent}+ pedidos · VIP: ${SEGMENT_RULES.vip}+ · Por recuperar: ${SEGMENT_RULES.lapsedDays}+ días sin pedir${consentReady ? ' · Solo puedes escribirles a quienes aceptaron mensajes' : ''}`}
            actions={
              list.length > 0 && (
                <button className="btn btn-ghost btn-sm" onClick={exportContacts} title="Guardar como contactos para tu lista de difusión">
                  <Contact size={16} /> <span>Contactos</span>
                </button>
              )
            }
          >
            <div className="chips order-filters">
              {segments.map((s) => (
                <button key={s.id} className={`chip ${segment === s.id ? 'is-on' : ''}`} onClick={() => (setSegment(s.id), setPage(0))}>
                  {s.label} <b>{counts[s.id]}</b>
                </button>
              ))}
            </div>

            {data && data.customers.length > 0 && (
              <label className="cust-search">
                <Search size={16} />
                <input type="search" value={query} onChange={(e) => (setQuery(e.target.value), setPage(0))} placeholder="Buscar por nombre o celular" aria-label="Buscar cliente" />
                {query && (
                  <button type="button" onClick={() => (setQuery(''), setPage(0))} aria-label="Borrar búsqueda">
                    <X size={16} />
                  </button>
                )}
              </label>
            )}

            {!data ? (
              <div className="chart-skel" />
            ) : !list.length ? (
              <p className="a-empty">
                {query
                  ? `Ningún cliente coincide con “${query.trim()}”${segment !== 'all' ? ' en este grupo' : ''}.`
                  : data.customers.length
                    ? 'Ningún cliente en este grupo por ahora.'
                    : 'Todavía no hay pedidos con celular en este período. Aparecerán aquí apenas te pidan por la tienda.'}
              </p>
            ) : (
              <ul className="cust-list">
                {pageList.map((c, idx) => {
                  const i = current * pageSize + idx
                  const main = c.segments.find((s) => BADGES[s])
                  return (
                    <li key={c.key}>
                      <span className={`cust-avatar ${i < 3 && segment === 'all' && !q ? 'is-top' : ''}`}>{(c.first || c.name)[0]?.toUpperCase() || '?'}</span>
                      <div className="cust-main">
                        <div className="cust-name">
                          <strong>{c.name}</strong>
                          {main && <span className={`cust-badge ${BADGES[main].cls}`}>{BADGES[main].label}</span>}
                          {c.segments.includes('lapsed') && <span className="cust-badge is-lapsed">Por recuperar</span>}
                          {c.segments.includes('big') && <span className="cust-badge is-big">Pide para varios</span>}
                          {optOut[c.key] ? (
                            <span className="cust-badge is-off">No quiere mensajes</span>
                          ) : consentReady ? (
                            c.consent === true ? <span className="cust-badge is-ok">✓ Acepta mensajes</span> : <span className="cust-badge is-off">Sin autorización</span>
                          ) : null}
                        </div>
                        <small>
                          {plural(c.orders, 'pedido', 'pedidos')} · {money(c.spent)} · último {ago(c.daysSince)}
                        </small>
                        {c.favorite && (
                          <small className="cust-fav">
                            ❤️ {c.favorite.name}
                            {c.segments.includes('today') && <b> · ¡hoy está!</b>}
                          </small>
                        )}
                        {(c.favDay !== null || c.every) && (
                          <small>
                            📅 {c.favDay !== null ? `Suele pedir ${onDays(c.favDay)}` : ''}
                            {c.favDay !== null && c.every ? ' · ' : ''}
                            {c.every ? `cada ~${plural(c.every, 'día', 'días')}` : ''}
                            {c.segments.includes('due') && <b className="cust-due"> · le toca</b>}
                          </small>
                        )}
                        {c.card && (
                          <small className="cust-card">
                            <Stamps card={c.card} /> {c.card.justEarned ? '¡Ganó su premio!' : `faltan ${c.card.toGo}`}
                          </small>
                        )}
                        {contacted[c.key] && <small className="cust-sent">✓ Le escribiste {ago(daysFrom(contacted[c.key]))}</small>}
                      </div>
                      <button className="btn btn-ghost btn-sm cust-msg" onClick={() => setOpen(c.key)} aria-label={`Escribir a ${c.name}`}>
                        <MessageCircle size={16} /> <span>Escribir</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            {list.length > 0 && (
              <Pager
                page={current}
                pages={pages}
                total={list.length}
                size={pageSize}
                onPage={toPage}
                onSize={(n) => {
                  setPageSize(n)
                  setPage(0)
                }}
              />
            )}
            {list.length > 0 && (
              <p className="msg-note">
                “Contactos” descarga este grupo como contactos del celular. Guárdalos y arma una lista de difusión en WhatsApp: el mensaje le llega a cada uno por separado (solo a quienes tengan tu número guardado).
              </p>
            )}
          </Card>
        </div>
      </div>

      <AnimatePresence>
        {openCustomer && (
          <MessageSheet
            key={openCustomer.key}
            c={openCustomer}
            store={store}
            contactedAt={contacted[openCustomer.key]}
            allowed={allowed(openCustomer)}
            consentReady={consentReady}
            optedOut={!!optOut[openCustomer.key]}
            onOptOut={(on) => {
              setOptOutState(setOptOut(openCustomer.key, on))
              toast(on ? 'Listo: no le volverás a escribir' : 'Lo volviste a habilitar', { icon: on ? '🔕' : '🔔' })
            }}
            onSent={(key) => {
              setContacted(markContacted(key))
              toast('Abrimos WhatsApp con el mensaje', { icon: '💬' })
            }}
            onClose={() => setOpen(null)}
          />
        )}
      </AnimatePresence>
    </>
  )
}
