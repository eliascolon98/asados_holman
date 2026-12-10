import { useMemo } from 'react'
import { motion } from 'motion/react'
import { RotateCcw } from 'lucide-react'
import { useStore } from '../lib/store'
import { useLockBody } from '../lib/hooks'
import { money } from '../lib/format'
import { WhatsAppIcon } from './ui'

const COLORS = ['var(--brand)', '#F6B93B', '#25D366', '#4F8EF7', '#FF7AB6']

function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        id: i,
        x: (Math.random() - 0.5) * 520,
        y: -Math.random() * 380 - 80,
        r: Math.random() * 720 - 360,
        c: COLORS[i % COLORS.length],
        d: 0.9 + Math.random() * 0.8,
        s: 6 + Math.random() * 8,
      })),
    [],
  )
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b) => (
        <motion.span
          key={b.id}
          style={{ background: b.c, width: b.s, height: b.s * 0.45 }}
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
          animate={{ x: b.x, y: [0, b.y, b.y + 520], rotate: b.r, opacity: [1, 1, 0] }}
          transition={{ duration: b.d * 2, ease: 'easeOut', times: [0, 0.35, 1] }}
        />
      ))}
    </div>
  )
}

export default function Success({ order, onNew }) {
  const { config } = useStore()
  useLockBody(true)
  return (
    <motion.div className="success" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <Confetti />
      <motion.div className="success-card" initial={{ scale: 0.8, y: 40 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}>
        <svg className="success-check" viewBox="0 0 80 80" aria-hidden="true">
          <motion.circle cx="40" cy="40" r="36" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6 }} />
          <motion.path d="M24 41 L35 52 L57 29" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.5, duration: 0.4 }} />
        </svg>
        <h2>¡Listo, {order.name}! 🎉</h2>
        <p className="success-lead">
          Abrimos WhatsApp con tu pedido <strong>#{order.id}</strong> por <strong>{money(order.total)}</strong>.
        </p>
        <div className="success-steps">
          <div>
            <span>1</span>
            <p>Revisa el mensaje en el chat de {config.name}</p>
          </div>
          <div>
            <span>2</span>
            <p>
              Toca <b>Enviar ➤</b> para que llegue a la cocina
            </p>
          </div>
          <div>
            <span>3</span>
            <p>Te confirmamos el pedido y el tiempo de entrega</p>
          </div>
        </div>
        <a className="btn btn-wa btn-lg btn-block" href={order.url} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon /> ¿No se abrió? Abrir WhatsApp
        </a>
        {order.gameUrl && (
          <a className="game-cta" href={order.gameUrl}>
            <span>🔥</span>
            <span>
              <strong>Juega mientras esperas</strong>
              <small>{order.gameCode ? `Tu código: ${order.gameCode} · ` : ''}pasa las ollas con Chispa y gana descuento para tu próximo pedido</small>
            </span>
          </a>
        )}
        <button className="btn btn-ghost btn-block" onClick={onNew}>
          <RotateCcw size={18} /> Hacer otro pedido
        </button>
      </motion.div>
    </motion.div>
  )
}
