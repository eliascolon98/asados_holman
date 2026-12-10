// Animación "vuela al carrito": clona la imagen del plato y la lleva al botón del carrito.
export function flyToCart(fromEl, { image, emoji } = {}) {
  if (!fromEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const target = [...document.querySelectorAll('[data-cart-target]')].find((el) => el.getBoundingClientRect().width > 0)
  if (!target) return
  const a = fromEl.getBoundingClientRect()
  const b = target.getBoundingClientRect()
  const size = 56
  const ghost = document.createElement('div')
  ghost.className = 'fly-ghost'
  if (image) ghost.style.backgroundImage = `url("${image}")`
  else ghost.textContent = emoji || '🍽️'
  Object.assign(ghost.style, {
    left: `${a.left + a.width / 2 - size / 2}px`,
    top: `${a.top + a.height / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
  })
  document.body.appendChild(ghost)
  const dx = b.left + b.width / 2 - (a.left + a.width / 2)
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  const anim = ghost.animate(
    [
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 90}px) scale(0.9)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.25)`, opacity: 0.6 },
    ],
    { duration: 700, easing: 'cubic-bezier(.5,0,.2,1)' },
  )
  anim.onfinish = () => ghost.remove()
}
