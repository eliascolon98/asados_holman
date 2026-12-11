// Logo de El Fogón de Jholman: un fogón de leña (dos leños cruzados y la llama)
// dentro de una insignia roja con aro mostaza. Es el mismo dibujo de public/logo.svg.
import { useId } from 'react'
import { useStore } from '../lib/store'

export function LogoMark({ className = '', title }) {
  const id = useId().replace(/:/g, '')
  const bg = `fg-bg-${id}`
  const log = `fg-log-${id}`
  return (
    <svg className={className} viewBox="0 0 512 512" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E03131" />
          <stop offset="1" stopColor="#B71F1F" />
        </linearGradient>
        <linearGradient id={log} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9A5A2E" />
          <stop offset="1" stopColor="#6B3A1C" />
        </linearGradient>
      </defs>
      <circle cx="256" cy="256" r="248" fill={`url(#${bg})`} />
      <circle cx="256" cy="256" r="222" fill="none" stroke="#F5B800" strokeWidth="10" />
      <circle cx="256" cy="256" r="202" fill="none" stroke="#F5B800" strokeWidth="3" strokeDasharray="2 14" strokeLinecap="round" opacity=".8" />
      <ellipse cx="256" cy="386" rx="140" ry="26" fill="#2a180d" opacity=".25" />
      <circle cx="330" cy="118" r="7" fill="#F5B800" />
      <circle cx="186" cy="138" r="5" fill="#F5B800" opacity=".85" />
      <circle cx="300" cy="80" r="4" fill="#FFF4D6" />
      <g transform="translate(256 224) scale(.64) translate(-256 -253)">
        <path fill="#F5B800" d="M262 58c26 74 112 122 132 214 20 92-38 176-138 176S98 380 118 290c12-56 52-86 70-132 14 44 34 66 60 78-10-62-8-118 14-178z" />
        <path fill="#F76707" d="M258 236c18 46 74 72 78 132 4 50-32 80-80 80s-84-30-80-78c4-40 30-58 42-88 8 26 22 40 38 46-6-30-8-60 2-92z" />
        <path fill="#FFF4D6" d="M256 330c10 26 38 42 38 74 0 26-17 40-38 40s-38-14-38-40c0-24 16-36 22-54 4 12 10 18 16 20-2-12-4-26 0-40z" />
      </g>
      <g transform="rotate(-14 256 372)">
        <rect x="128" y="350" width="256" height="44" rx="22" fill={`url(#${log})`} />
        <path d="M150 366h70M262 380h86" stroke="#4a2814" strokeWidth="5" strokeLinecap="round" opacity=".55" />
        <circle cx="384" cy="372" r="22" fill="#F3D3A0" />
        <circle cx="384" cy="372" r="13" fill="none" stroke="#B9814A" strokeWidth="4" />
        <circle cx="384" cy="372" r="4" fill="#B9814A" />
      </g>
      <g transform="rotate(14 256 372)">
        <rect x="128" y="350" width="256" height="44" rx="22" fill={`url(#${log})`} />
        <path d="M168 380h80M290 366h64" stroke="#4a2814" strokeWidth="5" strokeLinecap="round" opacity=".55" />
        <circle cx="128" cy="372" r="22" fill="#F3D3A0" />
        <circle cx="128" cy="372" r="13" fill="none" stroke="#B9814A" strokeWidth="4" />
        <circle cx="128" cy="372" r="4" fill="#B9814A" />
      </g>
    </svg>
  )
}

/** ¿La tienda usa el logo dibujado o un emoji? (se elige en Marca) */
export const usesMark = (config) => config.logoStyle !== 'emoji'

/** Lo que va dentro de los cuadritos de logo: el dibujo o el emoji elegido. */
export function BrandLogo() {
  const { config } = useStore()
  return usesMark(config) ? <LogoMark /> : config.logoEmoji
}
