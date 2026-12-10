import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Minus, Plus } from 'lucide-react'
import { fullUrl, sized } from '../lib/images'

function FoodImageInner({ src, fallback, width = 400, priority = false, emoji = '🍽️', alt = '', className = '' }) {
  // Orden de intento: foto al tamaño justo → foto completa → foto por defecto → emoji
  const [tries] = useState(() => [...new Set([sized(src, width), fullUrl(src), sized(fallback, width)].filter(Boolean))])
  const [i, setI] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const current = tries[i]
  const onError = () => {
    setLoaded(false)
    setI((n) => n + 1)
  }
  if (!current)
    return (
      <div className={`food-fallback ${className}`} aria-hidden="true">
        <span>{emoji}</span>
      </div>
    )
  return (
    <img
      src={current}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      draggable="false"
      className={`food-img ${loaded ? 'is-loaded' : ''} ${className}`}
      onLoad={() => setLoaded(true)}
      onError={onError}
    />
  )
}

export function FoodImage(props) {
  return <FoodImageInner key={`${props.src}|${props.fallback}|${props.width}`} {...props} />
}

/** Número que "rueda" al cambiar. */
export function RollingNumber({ value, className = '' }) {
  return (
    <span className={`rolling ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: '-60%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '60%', opacity: 0 }}
          transition={{ type: 'spring', stiffness: 600, damping: 35 }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

export function QtyStepper({ value, onChange, min = 0, size = 'md', label = 'cantidad' }) {
  return (
    <div className={`stepper stepper-${size}`} role="group" aria-label={label}>
      <motion.button
        type="button"
        whileTap={{ scale: 0.85 }}
        onClick={(e) => {
          e.stopPropagation()
          onChange(Math.max(min, value - 1))
        }}
        aria-label="Quitar uno"
        disabled={value <= min}
      >
        <Minus size={size === 'sm' ? 14 : 16} strokeWidth={2.6} />
      </motion.button>
      <RollingNumber value={value} className="stepper-value" />
      <motion.button
        type="button"
        whileTap={{ scale: 0.85 }}
        onClick={(e) => {
          e.stopPropagation()
          onChange(value + 1)
        }}
        aria-label="Agregar uno"
      >
        <Plus size={size === 'sm' ? 14 : 16} strokeWidth={2.6} />
      </motion.button>
    </div>
  )
}

export function WhatsAppIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.93.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.01c0-5.2 4.24-9.43 9.44-9.43 2.52 0 4.89.98 6.67 2.77a9.37 9.37 0 0 1 2.76 6.67c0 5.2-4.24 9.43-9.44 9.43m8.03-17.46A11.27 11.27 0 0 0 12.05.72C5.8.72.7 5.8.7 12.07c0 2 .52 3.95 1.52 5.67L.6 23.4l5.8-1.52a11.33 11.33 0 0 0 5.43 1.38h.01c6.26 0 11.35-5.09 11.36-11.35 0-3.03-1.18-5.88-3.33-8.03" />
    </svg>
  )
}

export function Backdrop({ onClick }) {
  return (
    <motion.div
      className="backdrop"
      onClick={onClick}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    />
  )
}
