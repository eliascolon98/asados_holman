// Marca → Logo: el logo del Fogón (o un emoji) y los archivos para descargar.
import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { useStore } from '../../lib/store'
import { useToast } from '../../lib/toast'
import { LogoMark, usesMark } from '../../components/Logo'
import { badgePng, download, horizontalPng, profilePng } from '../../lib/logoFiles'
import { Card, Segmented } from './kit'

const LOGOS = ['🍲', '🍛', '🥘', '🍗', '🥩', '🍱', '🌮', '🥗', '👩‍🍳', '🔥']

const FILES = [
  { id: 'profile', label: 'Foto de perfil', hint: 'Para WhatsApp, Instagram y Facebook', make: () => profilePng(), name: 'fogon-foto-de-perfil.jpg' },
  { id: 'badge', label: 'Insignia', hint: 'PNG transparente para volantes y empaques', make: () => badgePng(), name: 'fogon-logo.png' },
  { id: 'horizontal', label: 'Logo con nombre', hint: 'Para letreros, menús impresos y banners', make: (name) => horizontalPng(name), name: 'fogon-logo-horizontal.png' },
]

export default function LogoCard() {
  const { config, updateConfig } = useStore()
  const { toast } = useToast()
  const [busy, setBusy] = useState('')
  const mark = usesMark(config)

  const get = async (f) => {
    setBusy(f.id)
    try {
      download(await f.make(config.name), f.name)
    } catch {
      toast('No pudimos preparar el archivo', { tone: 'error' })
    } finally {
      setBusy('')
    }
  }

  return (
    <Card title="Logo" subtitle="Sale en la tienda, en el panel, en el ticket del pedido y en todas tus piezas de la campaña.">
      <Segmented
        id="logo-style"
        value={mark ? 'mark' : 'emoji'}
        onChange={(v) => updateConfig({ logoStyle: v })}
        options={[
          { value: 'mark', label: 'Logo del Fogón' },
          { value: 'emoji', label: 'Emoji' },
        ]}
      />

      {mark ? (
        <div className="logo-admin">
          <LogoMark className="logo-admin-mark" title={`Logo de ${config.name}`} />
          <div className="logo-admin-files">
            <p>Descarga tu logo para usarlo fuera de la tienda:</p>
            {FILES.map((f) => (
              <button key={f.id} className="logo-file" onClick={() => get(f)} disabled={!!busy}>
                {busy === f.id ? <Loader2 size={18} className="spin" /> : <Download size={18} />}
                <span>
                  <strong>{f.label}</strong>
                  <small>{f.hint}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="chips logo-emojis">
          {LOGOS.map((l) => (
            <button key={l} className={`chip logo-chip ${config.logoEmoji === l ? 'is-on' : ''}`} onClick={() => updateConfig({ logoEmoji: l })}>
              {l}
            </button>
          ))}
          <input className="cat-emoji-input" value={config.logoEmoji} maxLength={4} onChange={(e) => updateConfig({ logoEmoji: e.target.value })} aria-label="Emoji personalizado" />
        </div>
      )}
    </Card>
  )
}
