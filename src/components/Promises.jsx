import { motion } from 'motion/react'
import { useStore } from '../lib/store'

// Los mensajes clave de la campaña "Del fogón a tu mesa", justo debajo del hero
export default function Promises() {
  const { config } = useStore()
  const game = config.game
  const maxPct = game?.enabled ? Math.max(0, ...(game.tiers || []).map((t) => t.pct)) : 0

  const items = [
    { emoji: '🔥', title: 'Sabor casero de verdad', text: 'Carnes al carbón, sopa de hueso carnudo y pescado frito entero. Comida de casa, no de cadena.' },
    { emoji: '🍛', title: 'Un menú distinto cada día', text: 'Cada día hay algo nuevo en el fogón. Mira qué hay hoy.' },
    {
      emoji: '⚡',
      title: 'Pides en 30 segundos',
      text: `Tu pedido llega listo a nuestro WhatsApp${config.payments?.nequi ? ' y pagas por Nequi' : ''}.`,
    },
    maxPct > 0 && { emoji: '🎁', title: 'Cada pedido trae premio', text: `Juega Chispa con tu código y gana hasta ${maxPct} % en tu próximo almuerzo.` },
  ].filter(Boolean)

  return (
    <section className="promises" aria-label="Por qué pedir en El Fogón">
      <ul className="container promises-grid">
        {items.map((it, i) => (
          <motion.li
            key={it.title}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-40px' }}
            transition={{ delay: i * 0.06 }}
          >
            <span className="promise-emoji" aria-hidden="true">
              {it.emoji}
            </span>
            <span>
              <strong>{it.title}</strong>
              <small>{it.text}</small>
            </span>
          </motion.li>
        ))}
      </ul>
    </section>
  )
}
