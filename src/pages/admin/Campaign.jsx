// Campaña: banco de publicaciones listas para compartir en el estado de WhatsApp.
// Las plantillas se arman solas con el menú; las propias son imágenes que sube el admin.
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Copy, Download, ImageUp, Loader2, Send, Share2, Trash2, X } from 'lucide-react'
import { useStore } from '../../lib/store'
import { useToast } from '../../lib/toast'
import { uid } from '../../lib/format'
import { CLOUD, uploadPhoto } from '../../lib/supabase'
import { canvasToBlob, captionFor, featurable, renderPost, templateEmpty, TEMPLATES } from '../../lib/posts'
import { fullUrl } from '../../lib/images'
import { WhatsAppIcon } from '../../components/ui'
import { AField, Card, fileToDataUrl, fileToJpeg, Segmented } from './kit'
import CustomersSection from './Customers'

const dayStamp = () => new Date().toISOString().slice(0, 10)

/** Miniatura de una plantilla, dibujada con el menú actual. */
function TemplateThumb({ store, template, onOpen }) {
  const [src, setSrc] = useState('')
  const empty = templateEmpty(store, template)
  useEffect(() => {
    let alive = true
    const product = template.pickProduct ? defaultProduct(store) : undefined
    renderPost(store, template, { product, scale: 0.3 })
      .then((c) => alive && setSrc(c.toDataURL('image/jpeg', 0.8)))
      .catch(() => {})
    return () => {
      alive = false
    }
    // Solo se vuelve a dibujar si cambia el menú o la configuración
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.products, store.categories, store.config, template])
  return (
    <button className={`post-card ${empty ? 'is-empty' : ''}`} onClick={onOpen} disabled={empty}>
      <span className="post-thumb">
        {src ? <img src={src} alt="" /> : <Loader2 className="spin" size={22} />}
        {empty && <span className="post-empty-tag">Sin platos activos hoy</span>}
      </span>
      <strong>{template.name}</strong>
      <small>{empty ? 'Activa platos en Menú para usarla' : template.hint}</small>
    </button>
  )
}

/** Plato que se propone para "Plato estrella": uno activo hoy, mejor si tiene foto. */
function defaultProduct(store) {
  const list = featurable(store)
  return list.find((p) => p.image) || list[0]
}

function ShareSheet({ item, store, onClose, onSavePost, onDeletePost }) {
  const { toast } = useToast()
  const isTemplate = item.kind === 'template'
  const t = item.template
  const [productId, setProductId] = useState(() => (t?.pickProduct ? item.productId || defaultProduct(store)?.id : ''))
  const product = store.products.find((p) => p.id === productId)
  const [caption, setCaption] = useState(() => (isTemplate ? captionFor(store, t, product, item.extra) : item.post.caption || ''))
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [failed, setFailed] = useState(false)

  // Prepara la imagen antes del toque: el celular solo deja compartir si se llama al instante
  useEffect(() => {
    let alive = true
    let url = ''
    setFile(null)
    setFailed(false)
    ;(async () => {
      const blob = isTemplate ? await canvasToBlob(await renderPost(store, t, { product, extra: item.extra })) : await fetch(fullUrl(item.post.image)).then((r) => (r.ok ? r.blob() : Promise.reject()))
      if (!alive) return
      const name = `fogon-${isTemplate ? t.id : 'publicacion'}-${dayStamp()}.jpg`
      const f = new File([blob], name, { type: blob.type || 'image/jpeg' })
      url = URL.createObjectURL(f)
      setFile(f)
      setPreview(url)
    })().catch(() => alive && setFailed(true))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
    // El texto no cambia la imagen: solo el plato elegido o la foto subida
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, isTemplate ? t.id : item.post.image])

  const canShareFiles = Boolean(file && navigator.canShare?.({ files: [file] }))

  const copy = (silent) =>
    navigator.clipboard
      ?.writeText(caption)
      .then(() => !silent && toast('Texto copiado', { icon: '📋' }))
      .catch(() => !silent && toast('No se pudo copiar el texto', { tone: 'error' }))

  const download = () => {
    const a = document.createElement('a')
    a.href = preview
    a.download = file.name
    a.click()
  }

  const share = () => {
    if (!file) return
    copy(true)
    if (canShareFiles) {
      navigator.share({ files: [file], text: caption }).catch(() => {})
    } else {
      download()
      toast('Imagen descargada y texto copiado. Súbela a tu estado desde el celular.', { icon: '⬇️' })
    }
  }

  const changeProduct = (id) => {
    setProductId(id)
    setCaption(captionFor(store, t, store.products.find((p) => p.id === id)))
  }

  const title = isTemplate ? t.name : item.post.title || 'Mi publicación'

  return (
    <div className="overlay overlay-right" role="dialog" aria-modal="true" aria-label={`Compartir ${title}`}>
      <motion.div className="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="sheet editor share-sheet" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 38 }}>
        <div className="drawer-head">
          <div>
            <h2>{title}</h2>
            <p>Compártela en tu estado de WhatsApp</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="editor-body">
          <div className="share-preview">
            {preview ? <img src={preview} alt={`Vista previa: ${title}`} /> : failed ? <span>No pudimos preparar la imagen 😔</span> : <Loader2 className="spin" size={28} />}
          </div>

          {t?.pickProduct && (
            <AField label="Plato" hint="Solo platos activos hoy, con su precio actual">
              <select value={productId} onChange={(e) => changeProduct(e.target.value)}>
                {featurable(store).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </AField>
          )}

          {!isTemplate && (
            <AField label="Nombre en el banco">
              <input value={item.post.title || ''} onChange={(e) => onSavePost({ ...item.post, title: e.target.value })} placeholder="Ej: Menú del lunes" maxLength={40} />
            </AField>
          )}

          <AField label="Texto para acompañarla" hint={isTemplate ? 'Puedes cambiarlo antes de compartir' : 'Se guarda con la publicación'}>
            <textarea
              rows={6}
              value={caption}
              onChange={(e) => {
                setCaption(e.target.value)
                if (!isTemplate) onSavePost({ ...item.post, caption: e.target.value })
              }}
            />
          </AField>

          <ol className="share-steps">
            <li>
              Toca <b>Compartir</b> y elige <b>WhatsApp</b>.
            </li>
            <li>
              Arriba de tus chats elige <b>Mi estado</b> y envía.
            </li>
            <li>El texto ya queda copiado: pégalo en la descripción si no aparece.</li>
          </ol>

          {!isTemplate && (
            <button className="link-btn danger share-delete" onClick={() => onDeletePost(item.post)}>
              <Trash2 size={15} /> Quitar del banco
            </button>
          )}
        </div>

        <div className="drawer-foot share-foot">
          <button className="btn btn-wa btn-block" disabled={!file} onClick={share}>
            {canShareFiles ? <Share2 size={18} /> : <Download size={18} />} {canShareFiles ? 'Compartir' : 'Descargar para compartir'}
          </button>
          <div className="share-more">
            <button className="btn btn-ghost btn-sm" onClick={() => copy(false)}>
              <Copy size={15} /> Copiar texto
            </button>
            {canShareFiles && (
              <button className="btn btn-ghost btn-sm" onClick={download}>
                <Download size={15} /> Descargar
              </button>
            )}
            <a className="btn btn-ghost btn-sm" href={`https://api.whatsapp.com/send?text=${encodeURIComponent(caption)}`} target="_blank" rel="noopener noreferrer">
              <Send size={15} /> Enviar a un chat
            </a>
          </div>
        </div>
      </motion.div>
    </div>
  )
}

export default function CampaignSection({ confirm }) {
  const store = useStore()
  const { config, updateConfig } = store
  const { toast } = useToast()
  const [open, setOpen] = useState(null)
  const [view, setView] = useState('pieces')
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)
  const campaign = config.campaign || {}
  const posts = campaign.posts || []
  const setCampaign = (patch) => updateConfig({ campaign: { ...campaign, ...patch } })
  const templates = TEMPLATES.filter((t) => !t.hidden && t.when(store))

  const savePost = (post) => {
    setCampaign({ posts: posts.map((p) => (p.id === post.id ? post : p)) })
    setOpen((o) => (o?.post?.id === post.id ? { ...o, post } : o))
  }

  const deletePost = (post) =>
    confirm({
      title: '¿Quitar esta publicación?',
      message: 'Dejará de estar en tu banco de publicaciones.',
      yes: 'Quitar',
      danger: true,
      emoji: '🗑️',
      onYes: () => {
        setCampaign({ posts: posts.filter((p) => p.id !== post.id) })
        setOpen(null)
      },
    })

  const addPost = async (f) => {
    setUploading(true)
    try {
      // Tamaño de estado (1920 px de alto) para que se vea nítida
      const image = CLOUD ? await uploadPhoto(await fileToJpeg(f, 1920, 0.86)) : await fileToDataUrl(f, 1920)
      const post = { id: uid('post-'), title: f.name.replace(/\.[^.]+$/, '').slice(0, 40), caption: '', image, createdAt: new Date().toISOString() }
      setCampaign({ posts: [post, ...posts] })
      setOpen({ kind: 'post', post })
      toast('Publicación agregada al banco', { icon: '✅' })
    } catch {
      toast('No pudimos subir esa imagen', { tone: 'error' })
    } finally {
      setUploading(false)
    }
  }

  // Desde "Clientes": abre una plantilla con el plato o las cifras que salieron del análisis
  const makePiece = (templateId, { productId, extra } = {}) => {
    setView('pieces')
    setOpen({ kind: 'template', template: TEMPLATES.find((t) => t.id === templateId), productId, extra })
  }

  const tabs = (
    <div className="campaign-tabs">
      <Segmented
        id="campaign-view"
        value={view}
        onChange={setView}
        options={[
          { value: 'pieces', label: 'Piezas' },
          { value: 'customers', label: 'Clientes' },
        ]}
      />
    </div>
  )

  if (view === 'customers')
    return (
      <>
        {tabs}
        <CustomersSection onMakePiece={makePiece} />
      </>
    )

  return (
    <>
      {tabs}
      <Card title="Datos de tus piezas" subtitle="Salen abajo en todas las publicaciones">
        <div className="a-grid-2">
          <AField label="WhatsApp de la campaña">
            <input inputMode="tel" value={campaign.phone ?? ''} onChange={(e) => setCampaign({ phone: e.target.value })} placeholder="300 749 4421" />
          </AField>
          <AField label="Link de la tienda" hint="Vacío = el de esta tienda">
            <input value={campaign.link ?? ''} onChange={(e) => setCampaign({ link: e.target.value.trim() })} placeholder={location.origin} />
          </AField>
        </div>
      </Card>

      <Card title="Con tus platos de hoy" subtitle="Muestran solo los platos activos y su precio actual. Si cambias un precio o agotas un plato, la pieza cambia sola.">
        <div className="posts-grid">
          {templates
            .filter((t) => t.group === 'dishes')
            .map((t) => (
              <TemplateThumb key={t.id} store={store} template={t} onOpen={() => setOpen({ kind: 'template', template: t })} />
            ))}
        </div>
      </Card>

      <Card title="Publicidad de la marca" subtitle="Sin platos ni precios: sirven cualquier día.">
        <div className="posts-grid">
          {templates
            .filter((t) => t.group === 'brand')
            .map((t) => (
              <TemplateThumb key={t.id} store={store} template={t} onOpen={() => setOpen({ kind: 'template', template: t })} />
            ))}
        </div>
      </Card>

      <Card
        title="Mis publicaciones"
        subtitle="Sube tus menús y piezas para compartirlas cuando quieras. Estas imágenes no cambian solas: si muestran precios o platos, revísalas antes de compartir."
        actions={
          <button className="btn btn-primary btn-sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? <Loader2 size={16} className="spin" /> : <ImageUp size={16} />} {uploading ? 'Subiendo…' : 'Agregar'}
          </button>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) addPost(f)
          }}
        />
        {posts.length ? (
          <div className="posts-grid">
            {posts.map((p) => (
              <button key={p.id} className="post-card" onClick={() => setOpen({ kind: 'post', post: p })}>
                <span className="post-thumb">
                  <img src={fullUrl(p.image)} alt="" loading="lazy" />
                </span>
                <strong>{p.title || 'Mi publicación'}</strong>
                <small>{p.caption ? p.caption.split('\n')[0] : 'Sin texto'}</small>
              </button>
            ))}
          </div>
        ) : (
          <button className="posts-empty" onClick={() => fileRef.current?.click()}>
            <WhatsAppIcon />
            <span>
              <strong>Tu banco está vacío</strong>
              <small>Sube aquí los menús del día que ya tienes para compartirlos en un toque.</small>
            </span>
          </button>
        )}
      </Card>

      <AnimatePresence>
        {open && (
          <ShareSheet
            key={open.kind === 'template' ? open.template.id : open.post.id}
            item={open}
            store={store}
            onClose={() => setOpen(null)}
            onSavePost={savePost}
            onDeletePost={deletePost}
          />
        )}
      </AnimatePresence>
    </>
  )
}
