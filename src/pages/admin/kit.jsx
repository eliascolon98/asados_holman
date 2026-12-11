/* eslint-disable react-refresh/only-export-components */
// Piezas reutilizables del panel de administración
import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ImageUp, Link2, Loader2 } from 'lucide-react'
import { money } from '../../lib/format'
import { CLOUD, uploadPhoto } from '../../lib/supabase'

export function Card({ title, subtitle, children, actions, className = '' }) {
  return (
    <section className={`a-card ${className}`}>
      {(title || actions) && (
        <header className="a-card-head">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}

export function AField({ label, hint, children, error }) {
  return (
    <label className={`field ${error ? 'has-error' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  )
}

export function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="switch-row a-toggle">
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" className="switch" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

export function Segmented({ value, onChange, options, id }) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'is-on' : ''} onClick={() => onChange(o.value)}>
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="segmented-bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  )
}

export function MoneyInput({ value, onChange, placeholder = '0' }) {
  return (
    <div className="input-prefix">
      <span>$</span>
      <input
        inputMode="numeric"
        value={value ? Number(value).toLocaleString('es-CO') : ''}
        placeholder={placeholder}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)}
      />
    </div>
  )
}

/** Redimensiona y comprime una imagen local a JPEG (para no subir fotos pesadas). */
function fileToCanvas(file, max) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onerror = () => (URL.revokeObjectURL(url), reject(new Error('imagen')))
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas)
    }
    img.src = url
  })
}

export async function fileToDataUrl(file, max = 900) {
  return (await fileToCanvas(file, max)).toDataURL('image/jpeg', 0.78)
}

export async function fileToJpeg(file, max = 1100, quality = 0.8) {
  const canvas = await fileToCanvas(file, max)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('imagen'))), 'image/jpeg', quality))
}

export function ImageInput({ value, onChange, onError }) {
  const fileRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const isData = value?.startsWith('data:')
  return (
    <div className="image-input">
      <div className="input-prefix">
        <span>
          <Link2 size={16} />
        </span>
        <input value={isData ? 'Imagen subida desde tu equipo' : value || ''} readOnly={isData} onChange={(e) => onChange(e.target.value)} placeholder="Pega el link de una imagen" />
      </div>
      <div className="image-input-actions">
        <button type="button" className="btn btn-ghost btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
          {uploading ? <Loader2 size={16} className="spin" /> : <ImageUp size={16} />} {uploading ? 'Subiendo…' : 'Subir foto'}
        </button>
        {value && !uploading && (
          <button type="button" className="link-btn danger" onClick={() => onChange('')}>
            Quitar
          </button>
        )}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setUploading(true)
          try {
            // En la nube la foto va a Supabase Storage; sin nube, queda dentro del navegador
            onChange(CLOUD ? await uploadPhoto(await fileToJpeg(f), await fileToJpeg(f, 420, 0.72)) : await fileToDataUrl(f))
          } catch {
            onError?.()
          } finally {
            setUploading(false)
          }
        }}
      />
    </div>
  )
}

export function Confirm({ state, onClose }) {
  return (
    <AnimatePresence>
      {state && (
        <div className="overlay confirm-overlay" role="alertdialog" aria-modal="true">
          <motion.div className="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div className="confirm" initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ type: 'spring', stiffness: 400, damping: 30 }}>
            <span className="confirm-emoji">{state.emoji || '⚠️'}</span>
            <h3>{state.title}</h3>
            {state.message && <p>{state.message}</p>}
            <div className="confirm-actions">
              <button className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button
                className={`btn ${state.danger ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => {
                  state.onYes()
                  onClose()
                }}
              >
                {state.yes || 'Confirmar'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

export const priceLabel = (n) => (n ? money(n) : 'Gratis')
