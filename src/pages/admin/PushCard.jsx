// Notificaciones push en este celular: avisan aunque el navegador esté cerrado.
import { useEffect, useState } from 'react'
import { BellRing, Loader2, Send, Share } from 'lucide-react'
import { disablePush, enablePush, isIOS, pushState, testPush } from '../../lib/push'
import { useToast } from '../../lib/toast'
import { Card } from './kit'

const explain = (e) => {
  const m = `${e?.code || ''} ${e?.message || ''}`
  if (/denied/.test(m)) return 'Bloqueaste las notificaciones. Actívalas en los permisos del sitio y vuelve a intentar.'
  if (/push_subs|PGRST205|42P01/.test(m)) return 'Falta correr supabase/push.sql en Supabase.'
  if (/404|Failed to fetch|NOT_FOUND/i.test(m)) return 'Falta crear la función "avisar-pedido" en Supabase.'
  if (/VAPID/.test(m)) return 'Faltan las claves VAPID en los Secrets de la función.'
  return e?.message || 'No se pudo. Revisa tu conexión.'
}

export default function PushCard() {
  const { toast } = useToast()
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    pushState()
      .then(setState)
      .catch(() => setState('unsupported'))
  }, [])

  const run = async (fn, ok) => {
    setBusy(true)
    try {
      await fn()
      if (ok) toast(ok, { icon: '🔔' })
      setState(await pushState())
    } catch (e) {
      toast(explain(e), { tone: 'error', duration: 6000 })
      setState(await pushState().catch(() => 'off'))
    } finally {
      setBusy(false)
    }
  }

  if (state === null) return null
  if (state === 'unsupported') {
    return (
      <Card title="📲 Notificaciones en este celular">
        <p className="push-text">
          {isIOS() ? 'Tu iPhone necesita iOS 16.4 o más nuevo para recibir notificaciones con la app cerrada.' : 'Este navegador no permite notificaciones con la app cerrada. En Android usa Chrome.'}
        </p>
      </Card>
    )
  }

  return (
    <Card title="📲 Notificaciones en este celular" subtitle="Te avisan de cada pedido nuevo aunque cierres el navegador o bloquees la pantalla">
      {state === 'install' && (
        <div className="push-steps">
          <p>
            <b>En iPhone</b> primero hay que agregar la tienda a la pantalla de inicio:
          </p>
          <ol>
            <li>
              En Safari toca <Share size={15} className="inline-icon" /> <b>Compartir</b> → <b>Agregar a pantalla de inicio</b>.
            </li>
            <li>Abre <b>El Fogón</b> desde ese ícono y entra al admin (abajo, “Administrar”).</li>
            <li>Vuelve aquí y toca “Activar notificaciones”.</li>
          </ol>
          <small>Necesita iOS 16.4 o más nuevo.</small>
        </div>
      )}

      {state === 'denied' && <p className="push-text push-warn">Bloqueaste las notificaciones para este sitio. Actívalas en los ajustes del navegador (permisos del sitio → Notificaciones) y recarga.</p>}

      {state === 'off' && (
        <button className="btn btn-primary" disabled={busy} onClick={() => run(enablePush, '¡Listo! Este celular recibirá los pedidos')}>
          {busy ? <Loader2 size={16} className="spin" /> : <BellRing size={16} />} Activar notificaciones
        </button>
      )}

      {state === 'on' && (
        <>
          <p className="push-text push-ok">✓ Activas en este celular. Aunque cierres el navegador, te llega cada pedido nuevo.</p>
          <div className="a-actions">
            <button
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const r = await testPush()
                  if (!r.sent) throw new Error(r.failed ? 'El servicio de notificaciones rechazó el envío' : 'No hay celulares activos')
                }, 'Enviada: debería llegarte en unos segundos')
              }
            >
              {busy ? <Loader2 size={15} className="spin" /> : <Send size={15} />} Enviar prueba
            </button>
            <button className="link-btn" disabled={busy} onClick={() => run(disablePush, 'Notificaciones desactivadas en este celular')}>
              Desactivar
            </button>
          </div>
        </>
      )}
    </Card>
  )
}
