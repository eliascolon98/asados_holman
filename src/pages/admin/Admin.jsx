import { useEffect, useMemo, useState } from 'react'
import { CLOUD, emailToUser, getSupabase, saveTienda, userToEmail } from '../../lib/supabase'
import { AnimatePresence, motion, useAnimate } from 'motion/react'
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  Copy,
  Database,
  Delete,
  ChevronRight,
  ExternalLink,
  Loader2,
  LayoutGrid,
  Lock,
  LogOut,
  Megaphone,
  Palette,
  Pencil,
  ReceiptText,
  Plus,
  Search,
  Store,
  Tags,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react'
import { isDrinkCategory, useStore } from '../../lib/store'
import { useToast } from '../../lib/toast'
import { availableToday, DAYS, getStoreStatus, money, slug, uid } from '../../lib/format'
import { waLink } from '../../lib/whatsapp'
import { BADGES } from '../../data/defaultData'
import { FoodImage, WhatsAppIcon } from '../../components/ui'
import { StatusPill } from '../../components/Header'
import ProductEditor, { blankProduct } from './ProductEditor'
import OrdersSection from './Orders'
import CampaignSection from './Campaign'
import { useOrderAlerts } from './useOrderAlerts'
import { useAdminHomescreen } from '../../lib/homescreen'
import '../../styles/admin.css'
import { AField, Card, Confirm, ImageInput, MoneyInput, Segmented, Toggle } from './kit'

const SESSION_KEY = 'almuerzos:admin'

const NAV = [
  { id: 'orders', label: 'Pedidos', icon: ReceiptText },
  { id: 'menu', label: 'Menú', icon: UtensilsCrossed },
  { id: 'categories', label: 'Categorías', icon: Tags, hint: 'Nombres y orden del menú' },
  { id: 'business', label: 'Negocio', icon: Store, hint: 'Domicilio, pagos y WhatsApp' },
  { id: 'schedule', label: 'Horario', icon: CalendarClock, hint: 'Días y horas de atención' },
  { id: 'brand', label: 'Marca', icon: Palette, hint: 'Color, logo y fotos' },
  { id: 'campaign', label: 'Campaña', icon: Megaphone },
  // Copia de seguridad y PIN: solo en modo local. Con Supabase todo vive en la nube
  // y el botón de restaurar el menú de ejemplo borraría el menú real.
  ...(CLOUD ? [] : [{ id: 'data', label: 'Datos', icon: Database, hint: 'Copia de seguridad y PIN' }]),
]

/* ---------------- Login con PIN ---------------- */
// En el celular, la barra de abajo lleva solo lo del día a día; el resto va en "Más"
const MAIN_TABS = ['orders', 'menu', 'campaign']

function PinGate({ onOk }) {
  const { config } = useStore()
  const [pin, setPin] = useState('')
  const [scope, animate] = useAnimate()

  const press = (d) => {
    if (pin.length >= 4) return
    const next = pin + d
    setPin(next)
    if (next.length === 4) {
      setTimeout(() => {
        if (next === String(config.adminPin)) onOk()
        else {
          animate(scope.current, { x: [0, -14, 14, -8, 8, 0] }, { duration: 0.4 })
          setTimeout(() => setPin(''), 400)
        }
      }, 150)
    }
  }

  useEffect(() => {
    const on = (e) => {
      if (/^\d$/.test(e.key)) press(e.key)
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1))
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })

  return (
    <div className="pin-page">
      <motion.div className="pin-card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}>
        <span className="pin-logo">{config.logoEmoji}</span>
        <h1>{config.name}</h1>
        <p>
          <Lock size={14} /> Ingresa tu PIN de administrador
        </p>
        <div className="pin-dots" ref={scope}>
          {[0, 1, 2, 3].map((i) => (
            <motion.span key={i} className={i < pin.length ? 'is-on' : ''} animate={i < pin.length ? { scale: [1, 1.3, 1] } : { scale: 1 }} />
          ))}
        </div>
        <div className="pin-pad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
            k === '' ? (
              <span key="blank" />
            ) : (
              <motion.button key={k} whileTap={{ scale: 0.88 }} onClick={() => (k === 'del' ? setPin((p) => p.slice(0, -1)) : press(k))} aria-label={k === 'del' ? 'Borrar' : k}>
                {k === 'del' ? <Delete size={22} /> : k}
              </motion.button>
            ),
          )}
        </div>
        <small className="pin-hint">PIN inicial: 1234 (cámbialo en “Datos”)</small>
        <a href="/" className="link-btn">
          ← Volver a la tienda
        </a>
      </motion.div>
    </div>
  )
}

/* ---------------- Login con correo (Supabase) ---------------- */
function useCloudAuth() {
  const [auth, setAuth] = useState({ status: CLOUD ? 'loading' : 'off' })

  useEffect(() => {
    if (!CLOUD) return
    let alive = true
    let sub
    const check = async (session) => {
      if (!session) return alive && setAuth({ status: 'out' })
      const sb = await getSupabase()
      const { data, error } = await sb.rpc('is_admin')
      if (!alive) return
      if (error) setAuth({ status: 'error', user: emailToUser(session.user.email) })
      else setAuth({ status: data ? 'in' : 'denied', user: emailToUser(session.user.email) })
    }
    getSupabase().then((sb) => {
      if (!alive) return
      // Supabase pide no llamar a la base dentro de este callback: se difiere un instante
      sub = sb.auth.onAuthStateChange((_event, session) => setTimeout(() => check(session), 0)).data.subscription
    })
    return () => {
      alive = false
      sub?.unsubscribe()
    }
  }, [])

  return auth
}

function CloudLogin({ auth }) {
  const { config } = useStore()
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [scope, animate] = useAnimate()

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const sb = await getSupabase()
    const { error } = await sb.auth.signInWithPassword({ email: userToEmail(user), password })
    setBusy(false)
    if (error) {
      setError(/invalid/i.test(error.message) ? 'Usuario o contraseña incorrectos' : 'No pudimos entrar. Revisa tu conexión.')
      animate(scope.current, { x: [0, -12, 12, -6, 6, 0] }, { duration: 0.4 })
    }
  }

  const denied = auth.status === 'denied' || auth.status === 'error'

  return (
    <div className="pin-page">
      <motion.div ref={scope} className="pin-card login-card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}>
        <span className="pin-logo">{config.logoEmoji}</span>
        <h1>{config.name}</h1>
        {auth.status === 'loading' ? (
          <p>
            <Loader2 size={16} className="spin" /> Revisando tu sesión…
          </p>
        ) : denied ? (
          <>
            <p className="login-denied">
              {auth.status === 'denied'
                ? `El usuario “${auth.user}” no tiene permiso para administrar esta tienda.`
                : 'No pudimos revisar tus permisos. ¿Ya corriste el SQL en Supabase?'}
            </p>
            <button className="btn btn-ghost btn-block" onClick={async () => (await getSupabase()).auth.signOut()}>
              <LogOut size={16} /> Entrar con otro usuario
            </button>
          </>
        ) : (
          <>
            <p>
              <Lock size={14} /> Entra con tu usuario de administrador
            </p>
            <form className="login-form" onSubmit={submit}>
              <input autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Usuario" value={user} onChange={(e) => setUser(e.target.value.replace(/\s/g, ''))} required />
              <input type="password" autoComplete="current-password" placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} required />
              {error && <span className="login-error">{error}</span>}
              <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
                {busy ? <Loader2 size={18} className="spin" /> : 'Entrar'}
              </button>
            </form>
          </>
        )}
        <a href="/" className="link-btn">
          ← Volver a la tienda
        </a>
      </motion.div>
    </div>
  )
}

/* ---------------- Menú (platos) ---------------- */
function MenuSection({ onEdit, confirm }) {
  const { products, categories, config, dispatch, updateConfig, imageFor } = useStore()
  const { toast } = useToast()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const status = getStoreStatus(config)

  const list = products.filter(
    (p) => (cat === 'all' || p.categoryId === cat) && (p.name + p.description).toLowerCase().includes(q.toLowerCase()),
  )
  const soldOut = products.filter((p) => !p.available).length
  const today = products.filter((p) => availableToday(p)).length

  return (
    <>
      <div className="stats">
        <div className="stat">
          <small>Estado ahora</small>
          <StatusPill status={status} compact />
          <Segmented
            id="quick-mode"
            value={config.storeMode}
            onChange={(storeMode) => updateConfig({ storeMode })}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'open', label: 'Abrir' },
              { value: 'closed', label: 'Cerrar' },
            ]}
          />
        </div>
        <div className="stat">
          <small>Disponibles hoy</small>
          <strong>{today}</strong>
          <span>de {products.length} platos</span>
        </div>
        <div className="stat">
          <small>Agotados</small>
          <strong className={soldOut ? 'warn' : ''}>{soldOut}</strong>
          <span>{soldOut ? 'Actívalos cuando haya' : 'Todo disponible 👌'}</span>
        </div>
      </div>

      <Card
        title="Platos"
        subtitle="Toca el interruptor para marcar agotado al instante"
        actions={
          <button className="btn btn-primary" onClick={() => onEdit(blankProduct(cat === 'all' ? categories[0]?.id : cat))}>
            <Plus size={18} /> Nuevo plato
          </button>
        }
      >
        <div className="a-filters">
          <div className="input-prefix a-search">
            <span>
              <Search size={16} />
            </span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar plato" />
          </div>
          <div className="chips a-cat-chips">
            <button className={`chip ${cat === 'all' ? 'is-on' : ''}`} onClick={() => setCat('all')}>
              Todos
            </button>
            {categories.map((c) => (
              <button key={c.id} className={`chip ${cat === c.id ? 'is-on' : ''}`} onClick={() => setCat(c.id)}>
                {c.emoji} {c.name}
              </button>
            ))}
          </div>
        </div>

        <motion.ul layout className="a-list">
          <AnimatePresence initial={false}>
            {list.map((p) => {
              const c = categories.find((x) => x.id === p.categoryId)
              return (
                <motion.li key={p.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -30 }} className={`a-row ${!p.available ? 'is-off' : ''}`}>
                  <button className="a-row-main" onClick={() => onEdit(p)}>
                    <span className="a-thumb">
                      <FoodImage {...imageFor(p)} width={200} emoji={p.emoji} alt="" />
                    </span>
                    <span className="a-row-info">
                      <strong>{p.name}</strong>
                      <small>
                        {c ? `${c.emoji} ${c.name}` : 'Sin categoría'} · {money(p.price)}
                        {p.optionGroups?.length ? ` · ${p.optionGroups.length} ${p.optionGroups.length === 1 ? 'grupo' : 'grupos'} de opciones` : ''}
                        {p.days?.length ? ' · días específicos' : ''}
                      </small>
                      {p.badges?.length > 0 && (
                        <span className="a-row-badges">
                          {p.badges.map((b) => (
                            <em key={b}>
                              {BADGES[b]?.emoji} {BADGES[b]?.label}
                            </em>
                          ))}
                        </span>
                      )}
                    </span>
                  </button>
                  <div className="a-row-actions">
                    {cat !== 'all' && (
                      <span className="a-move">
                        <button className="icon-btn sm" onClick={() => dispatch({ type: 'moveProduct', id: p.id, dir: -1 })} aria-label="Subir">
                          <ArrowUp size={14} />
                        </button>
                        <button className="icon-btn sm" onClick={() => dispatch({ type: 'moveProduct', id: p.id, dir: 1 })} aria-label="Bajar">
                          <ArrowDown size={14} />
                        </button>
                      </span>
                    )}
                    <label className="avail" title={p.available ? 'Disponible' : 'Agotado'}>
                      <input
                        type="checkbox"
                        className="switch"
                        checked={p.available}
                        onChange={(e) => {
                          dispatch({ type: 'patchProduct', id: p.id, patch: { available: e.target.checked } })
                          toast(e.target.checked ? `${p.name} disponible` : `${p.name} agotado`, { icon: e.target.checked ? '🟢' : '⛔' })
                        }}
                      />
                      <small>{p.available ? 'Disponible' : 'Agotado'}</small>
                    </label>
                    <button className="icon-btn sm hide-xs" onClick={() => onEdit(p)} aria-label="Editar">
                      <Pencil size={15} />
                    </button>
                    <button
                      className="icon-btn sm hide-xs"
                      aria-label="Duplicar"
                      onClick={() => {
                        dispatch({ type: 'upsertProduct', product: { ...JSON.parse(JSON.stringify(p)), id: slug(p.name) + '-' + uid(), name: p.name + ' (copia)' } })
                        toast('Plato duplicado', { icon: '📄' })
                      }}
                    >
                      <Copy size={15} />
                    </button>
                    <button
                      className="icon-btn sm danger hide-xs"
                      aria-label="Eliminar"
                      onClick={() =>
                        confirm({
                          title: `¿Eliminar “${p.name}”?`,
                          message: 'Desaparecerá del menú. Esta acción no se puede deshacer.',
                          yes: 'Eliminar',
                          danger: true,
                          emoji: '🗑️',
                          onYes: () => dispatch({ type: 'deleteProduct', id: p.id }),
                        })
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </motion.li>
              )
            })}
          </AnimatePresence>
        </motion.ul>
        {!list.length && <p className="a-empty">No hay platos con ese filtro.</p>}
      </Card>
    </>
  )
}

/* ---------------- Categorías ---------------- */
function CategoriesSection({ confirm }) {
  const { categories, products, dispatch } = useStore()
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('🍽️')

  const add = (e) => {
    e.preventDefault()
    if (!name.trim()) return
    let id = slug(name)
    if (categories.some((c) => c.id === id)) id += '-' + uid()
    dispatch({ type: 'upsertCategory', category: { id, name: name.trim(), emoji: emoji || '🍽️' } })
    toast(`Categoría “${name.trim()}” creada`, { icon: '✅' })
    setName('')
  }

  return (
    <Card title="Categorías" subtitle="Así se agrupa tu menú. El orden aquí es el orden en la tienda. Toca “Comida / Bebidas” para elegir qué foto por defecto usa.">
      <motion.ul layout className="a-list">
        <AnimatePresence initial={false}>
          {categories.map((c, i) => {
            const count = products.filter((p) => p.categoryId === c.id).length
            return (
              <motion.li key={c.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: -30 }} className="a-row cat-row">
                <input className="cat-emoji-input" value={c.emoji} maxLength={4} onChange={(e) => dispatch({ type: 'upsertCategory', category: { ...c, emoji: e.target.value } })} aria-label="Emoji" />
                <input className="cat-name-input" value={c.name} onChange={(e) => dispatch({ type: 'upsertCategory', category: { ...c, name: e.target.value } })} aria-label="Nombre" />
                <button
                  type="button"
                  className={`chip cat-kind ${isDrinkCategory(c) ? 'is-on' : ''}`}
                  title="Las categorías de bebidas usan la foto por defecto de bebidas"
                  onClick={() => dispatch({ type: 'upsertCategory', category: { ...c, type: isDrinkCategory(c) ? 'food' : 'drink' } })}
                >
                  {isDrinkCategory(c) ? '🥤 Bebidas' : '🍽️ Comida'}
                </button>
                <small className="cat-count">{count} platos</small>
                <div className="a-row-actions">
                  <button className="icon-btn sm" disabled={i === 0} onClick={() => dispatch({ type: 'moveCategory', id: c.id, dir: -1 })} aria-label="Subir">
                    <ArrowUp size={14} />
                  </button>
                  <button className="icon-btn sm" disabled={i === categories.length - 1} onClick={() => dispatch({ type: 'moveCategory', id: c.id, dir: 1 })} aria-label="Bajar">
                    <ArrowDown size={14} />
                  </button>
                  <button
                    className="icon-btn sm danger"
                    aria-label="Eliminar"
                    onClick={() =>
                      confirm({
                        title: `¿Eliminar “${c.name}”?`,
                        message: count ? `También se eliminarán sus ${count} platos.` : 'La categoría está vacía.',
                        yes: 'Eliminar',
                        danger: true,
                        emoji: '🗑️',
                        onYes: () => dispatch({ type: 'deleteCategory', id: c.id }),
                      })
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </motion.ul>
      <form className="cat-add" onSubmit={add}>
        <input className="cat-emoji-input" value={emoji} maxLength={4} onChange={(e) => setEmoji(e.target.value)} aria-label="Emoji" />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nueva categoría (ej: Comida rápida)" />
        <button className="btn btn-primary" type="submit" disabled={!name.trim()}>
          <Plus size={18} /> Agregar
        </button>
      </form>
    </Card>
  )
}

/* ---------------- Negocio ---------------- */
function BusinessSection() {
  const { config, updateConfig } = useStore()
  const set = (k) => (e) => updateConfig({ [k]: e.target.value })
  const setPay = (k, v) => updateConfig({ payments: { ...config.payments, [k]: v } })
  const setPayInfo = (k, v) => updateConfig({ paymentInfo: { ...config.paymentInfo, [k]: v } })

  return (
    <>
      <Card title="Información" subtitle="Lo que ven tus clientes arriba de la página">
        <div className="a-grid-2">
          <AField label="Nombre del negocio">
            <input value={config.name} onChange={set('name')} />
          </AField>
          <AField label="Dirección del local">
            <input value={config.address} onChange={set('address')} />
          </AField>
        </div>
        <AField label="Frase corta">
          <input value={config.tagline} onChange={set('tagline')} maxLength={80} />
        </AField>
        <AField label="WhatsApp que recibe los pedidos" hint="Con o sin +57. Aquí llega el mensaje con cada pedido.">
          <div className="wa-field">
            <div className="input-prefix">
              <span>
                <WhatsAppIcon size={16} />
              </span>
              <input value={config.whatsapp} onChange={set('whatsapp')} inputMode="tel" />
            </div>
            <a className="btn btn-ghost" href={waLink(config.whatsapp, '¡Prueba desde el panel! ✅')} target="_blank" rel="noopener noreferrer">
              Probar <ExternalLink size={15} />
            </a>
          </div>
        </AField>
      </Card>

      <Card title="Entregas" subtitle="Domicilio, recogida y tiempo de entrega">
        <div className="a-stack">
          <Toggle label="Domicilios" hint="Llevamos el pedido a la dirección del cliente" checked={config.deliveryEnabled} onChange={(v) => updateConfig({ deliveryEnabled: v })} />
          <Toggle label="Recoger en el local" hint="El cliente pasa por su pedido" checked={config.pickupEnabled} onChange={(v) => updateConfig({ pickupEnabled: v })} />
        </div>
        <AnimatePresence initial={false}>
          {config.deliveryEnabled && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
              <div className="field" style={{ marginTop: 16 }}>
                <span className="field-label">Valor del domicilio</span>
                <Segmented
                  id="fee"
                  value={config.deliveryFeeMode}
                  onChange={(deliveryFeeMode) => updateConfig({ deliveryFeeMode })}
                  options={[
                    { value: 'fixed', label: 'Valor fijo' },
                    { value: 'confirm', label: 'Lo confirmo por WhatsApp' },
                  ]}
                />
              </div>
              {config.deliveryFeeMode === 'fixed' && (
                <div className="a-grid-2">
                  <AField label="Costo del domicilio">
                    <MoneyInput value={config.deliveryFee} onChange={(deliveryFee) => updateConfig({ deliveryFee })} />
                  </AField>
                  <AField label="Domicilio gratis desde" hint="Déjalo vacío para desactivar">
                    <MoneyInput value={config.freeDeliveryFrom} onChange={(freeDeliveryFrom) => updateConfig({ freeDeliveryFrom })} />
                  </AField>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        <div className="a-grid-2">
          <AField label="Tiempo de entrega">
            <input value={config.deliveryTime} onChange={set('deliveryTime')} placeholder="30–45 min" />
          </AField>
        </div>
      </Card>

      <Card title="Medios de pago" subtitle="Lo que el cliente puede elegir al pedir">
        <div className="a-stack">
          {[
            ['cash', 'Efectivo', 'Le preguntamos con cuánto paga para llevar el cambio'],
            ['nequi', 'Nequi', null],
            ['daviplata', 'Daviplata', null],
            ['transfer', 'Transferencia bancaria', null],
          ].map(([k, label, hint]) => (
            <div key={k} className="pay-admin">
              <Toggle label={label} hint={hint} checked={config.payments[k]} onChange={(v) => setPay(k, v)} />
              <AnimatePresence initial={false}>
                {config.payments[k] && k !== 'cash' && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
                    <input
                      className="pay-admin-input"
                      value={config.paymentInfo[k] || ''}
                      onChange={(e) => setPayInfo(k, e.target.value)}
                      placeholder={k === 'transfer' ? 'Ej: Bancolombia ahorros 123-456789-00 a nombre de…' : 'Número de la cuenta'}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </Card>

      <GameCard />
    </>
  )
}

/* ---------------- Mini juego ---------------- */
function GameCard() {
  const { config, updateConfig } = useStore()
  const game = config.game
  const setGame = (patch) => updateConfig({ game: { ...game, ...patch } })
  const setTier = (i, patch) => setGame({ tiers: game.tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) })
  return (
    <Card title="🎮 Mini juego de descuentos" subtitle="El mensaje de WhatsApp lleva un link al juego “Chispa”. Según el puntaje, el cliente gana un cupón para su próximo pedido.">
      <Toggle label="Incluir el juego en el mensaje" hint="También aparece en la pantalla final del pedido" checked={game.enabled} onChange={(enabled) => setGame({ enabled })} />
      <AnimatePresence initial={false}>
        {game.enabled && (
          <motion.div className="game-admin" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <div className="game-tiers-admin">
              {game.tiers.map((t, i) => (
                <div key={i} className="game-tier-row">
                  <label>
                    <input type="number" min="1" inputMode="numeric" value={t.score} onChange={(e) => setTier(i, { score: Math.max(0, parseInt(e.target.value, 10) || 0) })} />
                    <span>puntos</span>
                  </label>
                  <span className="game-tier-arrow">→</span>
                  <label>
                    <input type="number" min="1" max="100" inputMode="numeric" value={t.pct} onChange={(e) => setTier(i, { pct: Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)) })} />
                    <span>% dcto</span>
                  </label>
                  <button type="button" className="icon-btn danger" aria-label="Quitar premio" onClick={() => setGame({ tiers: game.tiers.filter((_, j) => j !== i) })}>
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
            {game.tiers.length < 5 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  const last = game.tiers[game.tiers.length - 1] || { score: 0, pct: 0 }
                  setGame({ tiers: [...game.tiers, { score: last.score + 15, pct: last.pct + 5 }] })
                }}
              >
                <Plus size={16} /> Agregar premio
              </button>
            )}
            <div className="a-grid-2">
              <AField label="Intentos por código" hint="Cuenta el mejor puntaje">
                <div className="input-suffix">
                  <input type="number" min="1" max="10" inputMode="numeric" value={game.attempts ?? 3} onChange={(e) => setGame({ attempts: Math.min(10, Math.max(1, parseInt(e.target.value, 10) || 1)) })} />
                  <span>intentos</span>
                </div>
              </AField>
              <AField label="El cupón vence en" hint="Días desde que lo gana">
                <div className="input-suffix">
                  <input type="number" min="1" inputMode="numeric" value={game.validDays} onChange={(e) => setGame({ validDays: Math.max(1, parseInt(e.target.value, 10) || 1) })} />
                  <span>días</span>
                </div>
              </AField>
            </div>
            <ul className="game-rules">
              <li>Cada pedido trae un <b>código único</b> para jugar (va en el mensaje de WhatsApp).</li>
              <li>El código se activa cuando <b>confirmas el pedido</b>: los pedidos falsos no ganan nada.</li>
              <li>El cupón (ej. FOGON-7K2P9Q) se descuenta del subtotal, sin el domicilio, y se usa <b>una sola vez</b>.</li>
              <li>Sin código se puede practicar, pero sin premio.</li>
            </ul>
            <a className="btn btn-ghost btn-sm" href="/#/juego" target="_blank" rel="noopener">
              <ExternalLink size={15} /> Ver el juego
            </a>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  )
}

/* ---------------- Horario ---------------- */
function ScheduleSection() {
  const { config, updateConfig } = useStore()
  const status = getStoreStatus(config)
  const setDay = (d, patch) => updateConfig({ schedule: { ...config.schedule, [d]: { ...config.schedule[d], ...patch } } })
  const copyMonday = () => {
    const m = config.schedule[1]
    const s = { ...config.schedule }
    for (const d of [2, 3, 4, 5]) s[d] = { ...m }
    updateConfig({ schedule: s })
  }

  return (
    <>
      <Card title="¿Estamos recibiendo pedidos?" subtitle="En automático abrimos y cerramos según el horario de abajo">
        <div className="mode-row">
          <Segmented
            id="mode"
            value={config.storeMode}
            onChange={(storeMode) => updateConfig({ storeMode })}
            options={[
              { value: 'auto', label: '⏱️ Automático' },
              { value: 'open', label: '🟢 Abierto' },
              { value: 'closed', label: '🔴 Cerrado' },
            ]}
          />
          <StatusPill status={status} />
        </div>
      </Card>

      <Card title="Horario semanal" actions={<button className="btn btn-ghost btn-sm" onClick={copyMonday}>Copiar lunes a semana</button>}>
        <ul className="schedule">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => {
            const s = config.schedule[d]
            return (
              <li key={d} className={`${s.open ? '' : 'is-off'} ${new Date().getDay() === d ? 'is-today' : ''}`}>
                <label className="day-toggle">
                  <input type="checkbox" className="switch" checked={s.open} onChange={(e) => setDay(d, { open: e.target.checked })} />
                  <span>{DAYS[d]}</span>
                </label>
                {s.open ? (
                  <div className="day-times">
                    <input type="time" value={s.from} onChange={(e) => setDay(d, { from: e.target.value })} aria-label={`Abre ${DAYS[d]}`} />
                    <span>a</span>
                    <input type="time" value={s.to} onChange={(e) => setDay(d, { to: e.target.value })} aria-label={`Cierra ${DAYS[d]}`} />
                  </div>
                ) : (
                  <span className="day-closed">Cerrado</span>
                )}
              </li>
            )
          })}
        </ul>
      </Card>

      <Card title="Cuando estamos cerrados">
        <Toggle label="Permitir pedidos programados" hint="El cliente puede enviar su pedido igual y tú lo confirmas al abrir" checked={config.allowOrdersWhenClosed} onChange={(v) => updateConfig({ allowOrdersWhenClosed: v })} />
        <AField label="Mensaje para tus clientes">
          <input value={config.closedMessage} onChange={(e) => updateConfig({ closedMessage: e.target.value })} />
        </AField>
      </Card>
    </>
  )
}

/* ---------------- Marca ---------------- */
const SWATCHES = ['#E4572E', '#D62839', '#F2994A', '#2F9E44', '#0F766E', '#2563EB', '#7C3AED', '#1E1B18']
const LOGOS = ['🍲', '🍛', '🥘', '🍗', '🥩', '🍱', '🌮', '🥗', '👩‍🍳', '🔥']

function BrandSection() {
  const { config, updateConfig } = useStore()
  const { toast } = useToast()
  return (
    <>
      <Card title="Color de tu marca" subtitle="Botones, resaltados y detalles de toda la tienda">
        <div className="swatches">
          {SWATCHES.map((c) => (
            <motion.button key={c} whileTap={{ scale: 0.85 }} className={`swatch ${config.brandColor.toLowerCase() === c.toLowerCase() ? 'is-on' : ''}`} style={{ background: c }} onClick={() => updateConfig({ brandColor: c })} aria-label={c}>
              {config.brandColor.toLowerCase() === c.toLowerCase() && <Check size={18} color="#fff" strokeWidth={3} />}
            </motion.button>
          ))}
          <label className="swatch custom" title="Color personalizado">
            <input type="color" value={config.brandColor} onChange={(e) => updateConfig({ brandColor: e.target.value })} />
            <span>+</span>
          </label>
        </div>
        <div className="brand-preview">
          <span className="brand-logo">{config.logoEmoji}</span>
          <div>
            <strong>
              ¿Qué <span style={{ color: 'var(--brand)' }}>almorzamos</span> hoy?
            </strong>
            <small>Así se ve tu color en la tienda</small>
          </div>
          <span className="btn btn-primary btn-sm">Agregar</span>
        </div>
      </Card>

      <Card title="Logo" subtitle="Un emoji que represente tu cocina">
        <div className="chips">
          {LOGOS.map((l) => (
            <button key={l} className={`chip logo-chip ${config.logoEmoji === l ? 'is-on' : ''}`} onClick={() => updateConfig({ logoEmoji: l })}>
              {l}
            </button>
          ))}
          <input className="cat-emoji-input" value={config.logoEmoji} maxLength={4} onChange={(e) => updateConfig({ logoEmoji: e.target.value })} aria-label="Emoji personalizado" />
        </div>
      </Card>

      <Card title="Foto principal" subtitle="El plato que gira en la portada. Mejor una foto cenital (desde arriba).">
        <div className="hero-admin">
          <div className="hero-admin-preview">
            <FoodImage src={config.heroImage} emoji={config.logoEmoji} alt="" />
          </div>
          <ImageInput value={config.heroImage} onChange={(heroImage) => updateConfig({ heroImage })} onError={() => toast('No pudimos subir esa imagen', { tone: 'error' })} />
        </div>
      </Card>

      <Card title="Fotos por defecto" subtitle="Se muestran cuando un plato o una bebida no tiene foto propia">
        <div className="defaults-grid">
          {[
            ['defaultFoodImage', 'Platos sin foto', '🍽️'],
            ['defaultDrinkImage', 'Bebidas sin foto', '🥤'],
          ].map(([key, label, emoji]) => (
            <div key={key} className="default-img">
              <div className="default-img-preview">
                <FoodImage src={config[key]} emoji={emoji} alt="" />
                <span>{label}</span>
              </div>
              <ImageInput value={config[key]} onChange={(v) => updateConfig({ [key]: v })} onError={() => toast('No pudimos subir esa imagen', { tone: 'error' })} />
            </div>
          ))}
        </div>
      </Card>

      <Card title="Anuncio superior" subtitle="Promos del día, avisos… Déjalo vacío para ocultarlo.">
        <input value={config.announcement} onChange={(e) => updateConfig({ announcement: e.target.value })} placeholder="🔥 Hoy 2x1 en limonadas" maxLength={120} />
      </Card>
    </>
  )
}

/* ---------------- Datos ---------------- */
function DataSection({ confirm }) {
  const store = useStore()
  const { toast } = useToast()
  const [pin, setPin] = useState('')

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ config: store.config, categories: store.categories, products: store.products }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `menu-${slug(store.config.name)}-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    toast('Copia descargada', { icon: '💾' })
  }

  const importData = (file) => {
    const r = new FileReader()
    r.onload = () => {
      try {
        const data = JSON.parse(r.result)
        if (!data.config || !Array.isArray(data.products)) throw new Error()
        confirm({
          title: '¿Reemplazar el menú actual?',
          message: `Se cargarán ${data.products.length} platos y ${data.categories?.length || 0} categorías del archivo.`,
          yes: 'Reemplazar',
          emoji: '📥',
          onYes: () => {
            store.importData(data)
            toast('Menú importado', { icon: '✅' })
          },
        })
      } catch {
        toast('Ese archivo no es una copia válida', { tone: 'error' })
      }
    }
    r.readAsText(file)
  }

  return (
    <>
      <div className="a-notice">
        <strong>💡 Dónde se guardan tus cambios</strong>
        {store.cloud ? (
          <p>
            Todo se guarda <b>en la nube</b> apenas lo cambias, y tus clientes lo ven al recargar la tienda. Puedes entrar desde cualquier celular o computador con tu usuario.
          </p>
        ) : (
          <p>
            Por ahora todo se guarda en <b>este navegador</b>. Para que los cambios lleguen a todos tus clientes desde cualquier dispositivo, conecta Supabase (mira el README). Mientras tanto, usa la copia de seguridad para mover tu menú entre equipos.
          </p>
        )}
      </div>

      <Card title="Copia de seguridad">
        <div className="a-actions">
          <button className="btn btn-ghost" onClick={exportData}>
            ⬇️ Descargar copia
          </button>
          <label className="btn btn-ghost">
            ⬆️ Cargar copia
            <input type="file" accept="application/json" hidden onChange={(e) => (e.target.files?.[0] && importData(e.target.files[0]), (e.target.value = ''))} />
          </label>
        </div>
      </Card>

      {!store.cloud && (
      <Card title="PIN de administrador" subtitle="4 dígitos para entrar a este panel">
        <form
          className="pin-change"
          onSubmit={(e) => {
            e.preventDefault()
            if (!/^\d{4}$/.test(pin)) return toast('El PIN debe tener 4 números', { tone: 'error' })
            store.updateConfig({ adminPin: pin })
            setPin('')
            toast('PIN actualizado', { icon: '🔐' })
          }}
        >
          <input inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="Nuevo PIN" />
          <button className="btn btn-primary" type="submit">
            Cambiar
          </button>
        </form>
      </Card>
      )}

      <Card title="Zona de cuidado">
        <button
          className="btn btn-ghost danger-text"
          onClick={() =>
            confirm({
              title: '¿Restaurar el menú de ejemplo?',
              message: store.cloud ? 'Tus clientes verán el menú de ejemplo. Perderás todos tus platos, categorías y ajustes; descarga una copia antes si la necesitas.' : 'Perderás todos tus platos, categorías y ajustes. Descarga una copia antes si la necesitas.',
              yes: 'Restaurar',
              danger: true,
              onYes: () => {
                store.reset()
                toast('Menú de ejemplo restaurado', { icon: '♻️' })
              },
            })
          }
        >
          ♻️ Restaurar menú de ejemplo
        </button>
      </Card>
    </>
  )
}

/* ---------------- Layout ---------------- */
function SavedBadge() {
  const { savedAt, saveError, saving, cloud } = useStore()
  return (
    <AnimatePresence mode="wait">
      {saveError ? (
        <motion.span key="err" className="saved is-error" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          {cloud ? '⚠️ No se pudo guardar, reintentando…' : '⚠️ Sin espacio: usa fotos por link'}
        </motion.span>
      ) : saving ? (
        <motion.span key="saving" className="saved is-saving" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <Loader2 size={14} className="spin" /> Guardando…
        </motion.span>
      ) : savedAt ? (
        <motion.span key={savedAt} className="saved" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
          <Check size={14} strokeWidth={3} /> Guardado
        </motion.span>
      ) : null}
    </AnimatePresence>
  )
}

export default function Admin() {
  const { config, dispatch, connectWriter } = useStore()
  const { toast } = useToast()
  const cloudAuth = useCloudAuth()
  const [pinOk, setPinOk] = useState(() => sessionStorage.getItem(SESSION_KEY) === '1')
  const authed = CLOUD ? cloudAuth.status === 'in' : pinOk
  const alerts = useOrderAlerts(authed)
  // "Agregar a inicio" desde aquí crea el ícono del admin, que abre directo en el panel
  useEffect(useAdminHomescreen, [])
  const [tab, setTab] = useState(() => {
    const saved = sessionStorage.getItem(SESSION_KEY + ':tab')
    return NAV.some((n) => n.id === saved) ? saved : 'orders'
  })
  const [editing, setEditing] = useState(null)
  const [confirmState, setConfirmState] = useState(null)
  const [moreOpen, setMoreOpen] = useState(false)

  useEffect(() => {
    sessionStorage.setItem(SESSION_KEY + ':tab', tab)
    window.scrollTo({ top: 0 })
  }, [tab])

  // Con un admin conectado, cada cambio se publica en Supabase
  useEffect(() => {
    if (CLOUD && authed) return connectWriter(saveTienda)
  }, [authed, connectWriter])

  const current = useMemo(() => NAV.find((n) => n.id === tab) || NAV[0], [tab])

  const logout = async () => {
    if (CLOUD) await (await getSupabase()).auth.signOut()
    sessionStorage.removeItem(SESSION_KEY)
    setPinOk(false)
  }
  const askLogout = () =>
    setConfirmState({
      title: '¿Cerrar sesión?',
      message: 'Para volver a entrar necesitarás tu usuario y contraseña.',
      yes: 'Cerrar sesión',
      emoji: '👋',
      onYes: logout,
    })

  if (!authed)
    return CLOUD ? (
      <CloudLogin auth={cloudAuth} />
    ) : (
      <PinGate
        onOk={() => {
          sessionStorage.setItem(SESSION_KEY, '1')
          setPinOk(true)
        }}
      />
    )

  const deleteFromEditor = (p) =>
    setConfirmState({
      title: `¿Eliminar “${p.name}”?`,
      message: 'Desaparecerá del menú. Esta acción no se puede deshacer.',
      yes: 'Eliminar',
      danger: true,
      emoji: '🗑️',
      onYes: () => {
        dispatch({ type: 'deleteProduct', id: p.id })
        setEditing(null)
        toast('Plato eliminado', { icon: '🗑️' })
      },
    })

  return (
    <div className="admin">
      <aside className="a-side">
        <div className="a-brand">
          <span className="brand-logo">{config.logoEmoji}</span>
          <div>
            <strong>{config.name}</strong>
            <small>Panel de administración</small>
          </div>
        </div>
        <nav className="a-nav">
          {NAV.map((n) => (
            <button key={n.id} className={tab === n.id ? 'is-on' : ''} onClick={() => setTab(n.id)}>
              {tab === n.id && <motion.span layoutId="a-nav-bg" className="a-nav-bg" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
              <n.icon size={20} />
              <span>{n.label}</span>
              {n.id === 'orders' && alerts.pending > 0 && <span className="nav-badge">{alerts.pending}</span>}
            </button>
          ))}
        </nav>
        <div className="a-side-foot">
          <a className="btn btn-ghost btn-block" href="/" target="_blank" rel="noopener">
            <ExternalLink size={16} /> Ver tienda
          </a>
          <button className="link-btn" onClick={askLogout}>
            <LogOut size={16} /> Salir
          </button>
        </div>
      </aside>

      <div className="a-main">
        <header className="a-top">
          <div>
            <h1>{current.label}</h1>
          </div>
          <div className="a-top-actions">
            <SavedBadge />
          </div>
        </header>

        <AnimatePresence>
          {alerts.prefs.sound && !alerts.audioOk && (
            <motion.button key="unlock" className="a-banner" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
              🔈 Toca aquí para activar el sonido de pedidos nuevos
            </motion.button>
          )}
          {alerts.pending > 0 && tab !== 'orders' && (
            <motion.button key="pending" className="a-banner is-new" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} onClick={() => setTab('orders')}>
              🔔 {alerts.pending === 1 ? 'Tienes 1 pedido nuevo' : `Tienes ${alerts.pending} pedidos nuevos`} sin atender · Ver pedidos
            </motion.button>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          <motion.div key={tab} className="a-content" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
            {tab === 'orders' && <OrdersSection confirm={setConfirmState} alerts={alerts} />}
            {tab === 'menu' && <MenuSection onEdit={setEditing} confirm={setConfirmState} />}
            {tab === 'categories' && <CategoriesSection confirm={setConfirmState} />}
            {tab === 'business' && <BusinessSection />}
            {tab === 'schedule' && <ScheduleSection />}
            {tab === 'brand' && <BrandSection />}
            {tab === 'campaign' && <CampaignSection confirm={setConfirmState} />}
            {tab === 'data' && <DataSection confirm={setConfirmState} />}
          </motion.div>
        </AnimatePresence>
      </div>

      <nav className="a-bottom-nav">
        {NAV.filter((n) => MAIN_TABS.includes(n.id)).map((n) => (
          <button key={n.id} className={tab === n.id ? 'is-on' : ''} onClick={() => setTab(n.id)}>
            <n.icon size={21} />
            <span>{n.label}</span>
            {n.id === 'orders' && alerts.pending > 0 && <span className="nav-badge">{alerts.pending}</span>}
            {tab === n.id && <motion.span layoutId="a-bottom-dot" className="a-bottom-dot" />}
          </button>
        ))}
        {(() => {
          const inMore = !MAIN_TABS.includes(tab)
          return (
            <button className={inMore ? 'is-on' : ''} onClick={() => setMoreOpen(true)} aria-haspopup="dialog">
              <LayoutGrid size={21} />
              <span>{inMore ? current.label : 'Más'}</span>
              {inMore && <motion.span layoutId="a-bottom-dot" className="a-bottom-dot" />}
            </button>
          )
        })()}
      </nav>

      <AnimatePresence>
        {moreOpen && (
          <div className="overlay a-more-overlay" role="dialog" aria-modal="true" aria-label="Más opciones">
            <motion.div className="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMoreOpen(false)} />
            <motion.div className="sheet a-more" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 400, damping: 38 }}>
              <span className="a-more-grabber" aria-hidden="true" />
              <div className="a-more-grid">
                {NAV.filter((n) => !MAIN_TABS.includes(n.id)).map((n) => (
                  <button
                    key={n.id}
                    className={`a-more-tile ${tab === n.id ? 'is-on' : ''}`}
                    onClick={() => {
                      setTab(n.id)
                      setMoreOpen(false)
                    }}
                  >
                    <span className="a-more-icon">
                      <n.icon size={22} />
                    </span>
                    <strong>{n.label}</strong>
                    <small>{n.hint}</small>
                  </button>
                ))}
              </div>
              <div className="a-more-links">
                <a href="/" target="_blank" rel="noopener" onClick={() => setMoreOpen(false)}>
                  <ExternalLink size={18} /> Ver tienda <ChevronRight size={16} />
                </a>
                <button
                  className="danger"
                  onClick={() => {
                    setMoreOpen(false)
                    askLogout()
                  }}
                >
                  <LogOut size={18} /> Cerrar sesión <ChevronRight size={16} />
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>{editing && <ProductEditor key={editing.id || 'new'} initial={editing} onClose={() => setEditing(null)} onDelete={deleteFromEditor} />}</AnimatePresence>
      <Confirm state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  )
}
