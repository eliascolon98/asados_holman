import { useState } from 'react'
import { useStore } from '../lib/store'

// Los mensajes clave de la campaña "Del fogón a tu mesa", en un carrusel que se mueve solo
export default function Promises() {
  const { config } = useStore()
  const [paused, setPaused] = useState(false)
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

  // Cada mitad del carrusel repite los mensajes para cubrir pantallas anchas,
  // y la mitad va dos veces para que la vuelta no tenga cortes
  const half = [...items, ...items]
  const list = (copy) => (
    <ul className="promises-list" aria-hidden={copy || undefined}>
      {half.map((it, i) => (
        <li key={i} className={i % 2 ? 'is-alt' : ''} aria-hidden={i >= items.length || undefined}>
          <span className="promise-emoji" aria-hidden="true">
            {it.emoji}
          </span>
          <span>
            <strong>{it.title}</strong>
            <small>{it.text}</small>
          </span>
        </li>
      ))}
    </ul>
  )

  return (
    <section className="promises" aria-label="Por qué pedir en El Fogón">
      <div
        className={`promises-viewport ${paused ? 'is-paused' : ''}`}
        style={{ '--promises-time': `${half.length * 7}s` }}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
        onTouchCancel={() => setPaused(false)}
      >
        <div className="promises-track">
          {list(false)}
          {list(true)}
        </div>
      </div>
    </section>
  )
}
