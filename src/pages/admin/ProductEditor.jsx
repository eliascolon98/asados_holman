import { useState } from 'react'
import { AnimatePresence, motion, Reorder, useDragControls } from 'motion/react'
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react'
import { useStore } from '../../lib/store'
import { useToast } from '../../lib/toast'
import { useEscape, useLockBody, useMediaQuery } from '../../lib/hooks'
import { DAYS_SHORT, money, slug, uid } from '../../lib/format'
import { BADGES } from '../../data/defaultData'
import { FoodImage } from '../../components/ui'
import { AField, ImageInput, MoneyInput, Segmented, Toggle } from './kit'

const TEMPLATES = [
  {
    label: 'Proteína',
    group: { name: 'Proteína', type: 'single', required: true, max: 1, options: ['Pollo', 'Res', 'Cerdo'] },
  },
  {
    label: 'Bebida',
    group: { name: 'Bebida', type: 'single', required: true, max: 1, options: ['Limonada', 'Jugo del día', 'Aguapanela'] },
  },
  {
    label: 'Término',
    group: { name: 'Término', type: 'single', required: true, max: 1, options: ['Medio', 'Tres cuartos', 'Bien asado'] },
  },
  {
    label: 'Extras',
    group: { name: 'Extras', type: 'multi', required: false, max: 3, options: [['Huevo', 2000], ['Aguacate', 2500], ['Queso', 2000]] },
  },
]

const fromTemplate = (t) => ({
  id: uid('g-'),
  ...t.group,
  options: t.group.options.map((o) => {
    const [name, price] = Array.isArray(o) ? o : [o, 0]
    return { id: uid('o-'), name, price }
  }),
})

/** ¿Se puede cobrar? Precio base o alguna opción con precio (p. ej. tamaños). */
export const hasPrice = (p) => Number(p.price) > 0 || (p.optionGroups || []).some((g) => g.options.some((o) => Number(o.price) > 0))

const blankGroup = () => ({ id: uid('g-'), name: '', type: 'single', required: true, max: 1, options: [{ id: uid('o-'), name: '', price: 0 }] })

export const blankProduct = (categoryId) => ({
  id: '',
  categoryId,
  name: '',
  description: '',
  price: 0,
  image: '',
  emoji: '🍽️',
  available: true,
  badges: [],
  days: [],
  optionGroups: [],
})

function OptRow({ o, onChange, onRemove }) {
  const controls = useDragControls()
  return (
    <Reorder.Item value={o} className="opt-row" dragListener={false} dragControls={controls} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
      <span className="drag-handle" onPointerDown={(e) => controls.start(e)} title="Arrastra para ordenar">
        ⋮⋮
      </span>
      <input value={o.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="Opción" />
      <div className="input-prefix opt-price-input">
        <span>+$</span>
        <input inputMode="numeric" value={o.price ? Number(o.price).toLocaleString('es-CO') : ''} placeholder="0" onChange={(e) => onChange({ price: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
      </div>
      <button type="button" className="icon-btn sm" onClick={onRemove} aria-label="Quitar opción">
        <X size={15} />
      </button>
    </Reorder.Item>
  )
}

function GroupEditor({ group, index, total, onChange, onMove, onDelete, error }) {
  const set = (patch) => onChange({ ...group, ...patch })
  const setOpt = (id, patch) => set({ options: group.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) })
  return (
    <motion.div layout className={`group-editor ${error ? 'has-error' : ''}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}>
      <div className="group-editor-head">
        <input className="group-name" value={group.name} onChange={(e) => set({ name: e.target.value })} placeholder="Nombre del grupo (ej: Proteína)" />
        <div className="group-tools">
          <button type="button" className="icon-btn sm" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Subir grupo">
            <ArrowUp size={15} />
          </button>
          <button type="button" className="icon-btn sm" disabled={index === total - 1} onClick={() => onMove(1)} aria-label="Bajar grupo">
            <ArrowDown size={15} />
          </button>
          <button type="button" className="icon-btn sm danger" onClick={onDelete} aria-label="Eliminar grupo">
            <Trash2 size={15} />
          </button>
        </div>
      </div>
      <div className="group-settings">
        <Segmented
          id={group.id}
          value={group.type}
          onChange={(type) => set({ type, max: type === 'single' ? 1 : Math.max(2, group.max || 2) })}
          options={[
            { value: 'single', label: 'Elige 1' },
            { value: 'multi', label: 'Varias' },
          ]}
        />
        {group.type === 'multi' && (
          <label className="max-input">
            Máx.
            <input type="number" min={1} max={group.options.length || 1} value={group.max || 1} onChange={(e) => set({ max: Math.max(1, Number(e.target.value) || 1) })} />
          </label>
        )}
        <label className="req-check">
          <input type="checkbox" className="switch sm" checked={group.required} onChange={(e) => set({ required: e.target.checked })} />
          Obligatorio
        </label>
      </div>
      <Reorder.Group axis="y" values={group.options} onReorder={(options) => set({ options })} className="opt-rows">
        <AnimatePresence initial={false}>
          {group.options.map((o) => (
            <OptRow key={o.id} o={o} onChange={(patch) => setOpt(o.id, patch)} onRemove={() => set({ options: group.options.filter((x) => x.id !== o.id) })} />
          ))}
        </AnimatePresence>
      </Reorder.Group>
      <button type="button" className="link-btn" onClick={() => set({ options: [...group.options, { id: uid('o-'), name: '', price: 0 }] })}>
        <Plus size={16} /> Agregar opción
      </button>
      {error && <p className="field-error">{error}</p>}
    </motion.div>
  )
}

function PreviewCard({ p }) {
  const { imageFor } = useStore()
  return (
    <div className="preview-wrap">
      <span className="preview-label">Vista previa</span>
      <article className={`product-card preview ${!p.available ? 'is-disabled' : ''}`}>
        <div className="product-media">
          <FoodImage {...imageFor(p)} emoji={p.emoji} alt="" />
          {p.badges?.length > 0 && (
            <div className="product-badges">
              {p.badges.map((b) => (
                <span key={b} className="badge">
                  {BADGES[b]?.emoji} {BADGES[b]?.label}
                </span>
              ))}
            </div>
          )}
          {!p.available && <span className="product-ribbon">Agotado</span>}
        </div>
        <div className="product-body">
          <h3>{p.name || 'Nombre del plato'}</h3>
          <p className="product-desc">{p.description || 'Una descripción que abra el apetito…'}</p>
          <div className="product-foot">
            <span className="product-price">
              {money(p.price)}
              {p.optionGroups.length > 0 && <small>Personalizable</small>}
            </span>
            <span className="add-btn">
              <Plus size={20} strokeWidth={2.8} />
            </span>
          </div>
        </div>
      </article>
    </div>
  )
}

export default function ProductEditor({ initial, onClose, onDelete }) {
  const { categories, products, dispatch } = useStore()
  const { toast } = useToast()
  const isDesktop = useMediaQuery('(min-width: 980px)')
  const [p, setP] = useState(() => JSON.parse(JSON.stringify(initial)))
  const [errors, setErrors] = useState({})
  const isNew = !initial.id
  useLockBody(true)
  useEscape(onClose)

  const set = (patch) => setP((x) => ({ ...x, ...patch }))
  const toggleIn = (key, v) => set({ [key]: p[key].includes(v) ? p[key].filter((x) => x !== v) : [...p[key], v] })

  const moveGroup = (i, dir) => {
    const g = [...p.optionGroups]
    const j = i + dir
    if (j < 0 || j >= g.length) return
    ;[g[i], g[j]] = [g[j], g[i]]
    set({ optionGroups: g })
  }

  const save = () => {
    const e = {}
    if (!p.name.trim()) e.name = 'Ponle un nombre'
    if (!p.categoryId) e.categoryId = 'Elige una categoría'
    if (p.available && !hasPrice(p)) e.price = 'Ponle precio para poder venderlo (o márcalo agotado)'
    p.optionGroups.forEach((g) => {
      if (!g.name.trim()) e[g.id] = 'El grupo necesita un nombre'
      else if (!g.options.some((o) => o.name.trim())) e[g.id] = 'Agrega al menos una opción'
    })
    setErrors(e)
    if (Object.keys(e).length) {
      toast('Revisa los campos marcados', { icon: '⚠️', tone: 'error' })
      return
    }
    let id = p.id
    if (!id) {
      id = slug(p.name)
      if (products.some((x) => x.id === id)) id += '-' + uid()
    }
    const clean = {
      ...p,
      id,
      name: p.name.trim(),
      description: p.description.trim(),
      optionGroups: p.optionGroups.map((g) => ({
        ...g,
        name: g.name.trim(),
        max: g.type === 'single' ? 1 : Math.min(g.max || 1, g.options.length),
        options: g.options.filter((o) => o.name.trim()).map((o) => ({ ...o, name: o.name.trim() })),
      })),
    }
    dispatch({ type: 'upsertProduct', product: clean })
    toast(isNew ? `${clean.name} creado` : 'Cambios guardados', { icon: '✅' })
    onClose()
  }

  const motionProps = isDesktop
    ? { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } }
    : { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } }

  return (
    <div className="overlay overlay-right" role="dialog" aria-modal="true" aria-label="Editar plato">
      <motion.div className="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="sheet editor" {...motionProps} transition={{ type: 'spring', stiffness: 380, damping: 38 }}>
        <div className="drawer-head">
          <div>
            <h2>{isNew ? 'Nuevo plato' : 'Editar plato'}</h2>
            <p>Los cambios se ven al instante en la tienda</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="editor-body">
          <PreviewCard p={p} />

          <AField label="Nombre" error={errors.name}>
            <input value={p.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ej: Sobrebarriga en salsa" />
          </AField>
          <AField label="Descripción" hint={`${p.description.length}/160`}>
            <textarea rows={2} maxLength={160} value={p.description} onChange={(e) => set({ description: e.target.value })} placeholder="¿Qué trae? ¿Por qué es irresistible?" />
          </AField>
          <div className="a-grid-2">
            <AField label="Precio base" error={errors.price}>
              <MoneyInput value={p.price} onChange={(price) => set({ price })} />
            </AField>
            <AField label="Categoría" error={errors.categoryId}>
              <select value={p.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
            </AField>
          </div>

          <div className="field">
            <span className="field-label">Foto</span>
            <div className="image-row">
              <ImageInput value={p.image} onChange={(image) => set({ image })} onError={() => toast('No pudimos subir esa imagen', { tone: 'error' })} />
              <label className="emoji-input" title="Emoji si no hay foto">
                <input value={p.emoji || ''} placeholder="🍽️" maxLength={4} onChange={(e) => set({ emoji: e.target.value })} aria-label="Emoji de respaldo" />
              </label>
            </div>
            <span className="field-hint">Si lo dejas vacío usamos la foto por defecto (se cambia en Marca). Usa fotos horizontales y bien iluminadas.</span>
          </div>

          <Toggle label="Disponible" hint="Apágalo cuando se acabe y aparecerá como “Agotado”" checked={p.available} onChange={(available) => set({ available })} />

          <div className="field">
            <span className="field-label">Etiquetas</span>
            <div className="chips">
              {Object.entries(BADGES).map(([k, b]) => (
                <button key={k} type="button" className={`chip ${p.badges.includes(k) ? 'is-on' : ''}`} onClick={() => toggleIn('badges', k)}>
                  {b.emoji} {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="field-label">¿Qué días se vende?</span>
            <div className="chips days">
              <button type="button" className={`chip ${!p.days.length ? 'is-on' : ''}`} onClick={() => set({ days: [] })}>
                Todos
              </button>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <button key={d} type="button" className={`chip ${p.days.includes(d) ? 'is-on' : ''}`} onClick={() => toggleIn('days', d)}>
                  {DAYS_SHORT[d]}
                </button>
              ))}
            </div>
            <span className="field-hint">Ideal para el menú del día: el sancocho solo los sábados, la cazuela los viernes…</span>
          </div>

          <div className="field">
            <span className="field-label">Opciones para personalizar</span>
            <span className="field-hint" style={{ marginBottom: 10 }}>
              Proteína, principio, bebida, término, extras con costo… El cliente las elige al pedir.
              <br />
              <b>Déjalo vacío si el plato ya viene completo:</b> el cliente lo agrega al carrito con un solo toque.
            </span>
            <AnimatePresence initial={false}>
              {p.optionGroups.map((g, i) => (
                <GroupEditor
                  key={g.id}
                  group={g}
                  index={i}
                  total={p.optionGroups.length}
                  error={errors[g.id]}
                  onChange={(ng) => set({ optionGroups: p.optionGroups.map((x) => (x.id === g.id ? ng : x)) })}
                  onMove={(dir) => moveGroup(i, dir)}
                  onDelete={() => set({ optionGroups: p.optionGroups.filter((x) => x.id !== g.id) })}
                />
              ))}
            </AnimatePresence>
            <div className="chips templates">
              <button type="button" className="chip chip-add" onClick={() => set({ optionGroups: [...p.optionGroups, blankGroup()] })}>
                <Plus size={14} /> Grupo vacío
              </button>
              {TEMPLATES.map((t) => (
                <button key={t.label} type="button" className="chip" onClick={() => set({ optionGroups: [...p.optionGroups, fromTemplate(t)] })}>
                  + {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="drawer-foot editor-foot">
          {!isNew && (
            <button className="btn btn-ghost danger-text" onClick={() => onDelete(p)}>
              <Trash2 size={16} /> Eliminar
            </button>
          )}
          <button className="btn btn-primary btn-lg" onClick={save}>
            {isNew ? 'Crear plato' : 'Guardar cambios'}
          </button>
        </div>
      </motion.div>
    </div>
  )
}
