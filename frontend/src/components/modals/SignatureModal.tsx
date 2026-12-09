import { useTranslation } from '../../hooks/useSettings'
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { DeleteSignature, SaveSignature } from '../../../wailsjs/go/app/App'
import type { domain } from '../../../wailsjs/go/models'
import { errorMessage } from '../../services/bridge'

const inkColors = [['Ink Black', '#0F172A', 'Inktzwart'], ['Formal Navy', '#1E3A8A', 'Marineblauw'], ['Cobalt Blue', '#1D4ED8', 'Kobaltblauw']] as const
const weights = [['Fine', 3, 'Dun'], ['Medium', 5, 'Gemiddeld'], ['Bold', 8, 'Dik']] as const
const typefaces = [
  ['Fluid Script', '"Caveat", "Segoe Script", cursive', 'normal', 'Vloeiend handschrift'],
  ['Editorial Italic', '"Playfair Display", Georgia, serif', 'italic', 'Cursief met schreef'],
  ['Modern Sans', '"DM Sans", "Segoe UI", sans-serif', 'normal', 'Modern schreefloos'],
] as const
const imageTypes = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp'

export async function readPlacementImage(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  const type = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg'
    : extension === 'webp' ? 'image/webp' : extension === 'png' ? 'image/png' : file.type
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(type) || file.size > 16 * 1024 * 1024) {
    throw new Error('Choose a PNG, JPEG or WebP image up to 16 MB.')
  }
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(`data:${type};base64,${String(reader.result).split(',')[1]}`)
    reader.onerror = () => reject(new Error('Could not read the image.'))
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = url
  await image.decode()
  if (image.naturalWidth * image.naturalHeight > 25_000_000) throw new Error('Choose an image with fewer than 25 megapixels.')
  return { image, url, ratio: image.naturalWidth / image.naturalHeight }
}

function canvas2D(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not prepare the signature canvas.')
  return { canvas, context }
}

function cropSignature(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not read the signature.')
  const { width, height } = canvas, { data } = context.getImageData(0, 0, width, height)
  let left = width, right = -1, top = height, bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= 10) continue
      left = Math.min(left, x); right = Math.max(right, x)
      top = Math.min(top, y); bottom = Math.max(bottom, y)
    }
  }
  if (right < left) throw new Error('Add a signature before saving.')
  const w = right - left + 1, h = bottom - top + 1
  const trimmed = canvas2D(w + 24, h + 24)
  trimmed.context.drawImage(canvas, left, top, w, h, 12, 12, w, h)
  return trimmed.canvas.toDataURL('image/png')
}

async function typedSignature(name: string, typeface: typeof typefaces[number], ink: string) {
  const [, family, style] = typeface, font = `${style} 72px ${family}`
  let timeout: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    document.fonts.load(font, name).catch(() => undefined),
    new Promise<void>(resolve => { timeout = setTimeout(resolve, 750) }),
  ])
  clearTimeout(timeout)
  const { canvas, context } = canvas2D(1, 180)
  context.font = font
  const { width, actualBoundingBoxLeft, actualBoundingBoxRight } = context.measureText(name)
  canvas.width = Math.ceil(Math.max(width, actualBoundingBoxRight) + Math.max(0, actualBoundingBoxLeft) + 60)
  context.font = font
  context.fillStyle = ink
  context.fillText(name, 30 + Math.max(0, actualBoundingBoxLeft), 115)
  return cropSignature(canvas)
}

function uploadPNG(image: HTMLImageElement) {
  const ratio = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight))
  const { canvas, context } = canvas2D(Math.max(1, Math.round(image.naturalWidth * ratio)), Math.max(1, Math.round(image.naturalHeight * ratio)))
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

export function SignatureModal({ close, place, saved, removed }: {
  close: () => void; place: (signature: domain.Signature) => void; saved: domain.Signature[]; removed: (id: string) => void
}) {
  const t = useTranslation()
  const fileInput = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const pad = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<{ x: number; y: number } | null>(null)
  const fileRequest = useRef(0)
  const [tab, setTab] = useState<'Draw' | 'Type' | 'Upload'>('Draw')
  const [ink, setInk] = useState<string>(inkColors[0][1])
  const [weight, setWeight] = useState<number>(weights[1][1])
  const [name, setName] = useState('')
  const [face, setFace] = useState(0)
  const [hasInk, setHasInk] = useState(false)
  const [upload, setUpload] = useState<Awaited<ReturnType<typeof readPlacementImage>>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const modal = dialog.current
    modal?.showModal()
    return () => modal?.close()
  }, [])

  const draw = (event: PointerEvent<HTMLCanvasElement>, start: boolean) => {
    if (!event.isPrimary || (start && event.button !== 0) || (!start && !drawing.current)) return
    const canvas = event.currentTarget, r = canvas.getBoundingClientRect()
    const context = canvas.getContext('2d')
    if (!context) return
    const x = (event.clientX - r.left) * canvas.width / r.width
    const y = (event.clientY - r.top) * canvas.height / r.height
    if (start) {
      canvas.setPointerCapture(event.pointerId)
      context.fillStyle = ink
      context.beginPath()
      context.arc(x, y, weight / 2, 0, 2 * Math.PI)
      context.fill()
      setHasInk(true)
    } else if (drawing.current) {
      context.strokeStyle = ink
      context.lineWidth = weight
      context.lineCap = 'round'
      context.beginPath()
      context.moveTo(drawing.current.x, drawing.current.y)
      context.lineTo(x, y)
      context.stroke()
    }
    drawing.current = { x, y }
  }
  const save = async () => {
    if (busy) return
    setBusy(true); setError('')
    try {
      const png = tab === 'Type' ? await typedSignature(name.trim(), typefaces[face], ink)
        : tab === 'Draw' && pad.current ? cropSignature(pad.current)
        : upload ? uploadPNG(upload.image) : ''
      place(await SaveSignature(png))
    } catch (reason) { setError(errorMessage(reason)) }
    finally { setBusy(false) }
  }
  const remove = async (id: string) => {
    setBusy(true); setError('')
    try {
      await DeleteSignature(id)
      removed(id)
    } catch (reason) { setError(errorMessage(reason)) }
    finally { setBusy(false) }
  }
  const load = async (file: File) => {
    const request = ++fileRequest.current
    setUpload(undefined); setError('')
    try {
      const image = await readPlacementImage(file)
      if (fileRequest.current === request) setUpload(image)
    } catch (reason) { if (fileRequest.current === request) setError(errorMessage(reason)) }
  }

  return <dialog ref={dialog} className="folio-signature" aria-labelledby="signature-title" onCancel={event => {
    event.preventDefault()
    if (!busy) close()
  }}>
    <style>{`
      @import url("https://fonts.googleapis.com/css2?family=Caveat:wght@400&family=DM+Sans:wght@400&family=Playfair+Display:ital,wght@1,400&display=swap");
      .folio-signature { box-sizing: border-box; position: fixed; inset: 0; margin: auto; width: min(540px, 94vw);
        max-height: 94vh; overflow: auto; color: var(--color-ink); background: var(--color-surface);
        border: 1px solid var(--color-border-hairline); padding: 18px; border-radius: 12px; box-shadow: var(--shadow-panel); }
      .folio-signature::backdrop { background: color-mix(in srgb, var(--color-ink-muted) 50%, transparent); }
      .folio-signature header, .folio-signature footer, .folio-signature nav, .folio-signature-options
        { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .folio-signature header, .folio-signature footer { justify-content: space-between; }
      .folio-signature h2, .folio-signature h3 { margin: 0; font-family: var(--font-display); }
      .folio-signature fieldset { display: grid; gap: 10px; min-width: 0; border: 0; padding: 0; margin: 12px 0; }
      .folio-signature .control[aria-pressed=true] { border-color: var(--color-accent);
        color: var(--color-accent-ink); background: var(--color-accent-tint); }
      .folio-signature canvas, .folio-signature-preview { display: block; width: 100%; max-height: 180px;
        background: color-mix(in srgb, var(--color-surface) 12%, var(--color-on-accent));
        border: 1px solid var(--color-border-hairline); border-radius: 5px;
        overflow: hidden; object-fit: contain; }
      .folio-signature canvas[hidden] { display: none; }
      .folio-signature canvas { touch-action: none; cursor: crosshair; }
      .folio-signature-preview { min-height: 64px; padding: 8px; overflow-wrap: anywhere; }
      .folio-signature input, .folio-signature select { padding: 5px; border: 1px solid var(--color-border-hairline);
        color: var(--color-ink); background: var(--color-surface-subtle); border-radius: 4px; font: inherit; }
      .folio-signature-list { display: grid; gap: 4px; max-height: 144px; overflow: auto; }
      .folio-signature-list > div { display: flex; gap: 4px; }
      .folio-signature-list > div > :first-child { flex: 1; justify-content: start; }
      .folio-signature-list img { height: 32px; width: 95px; object-fit: contain;
        background: color-mix(in srgb, var(--color-surface) 12%, var(--color-on-accent)); border-radius: 3px; }
      .folio-signature .folio-signature-primary { color: var(--color-on-accent); background: var(--color-accent); }
    `}</style>
    <header><h2 id="signature-title">{t("Signature Studio", "Handtekeningenstudio")}</h2>
      <button className="control icon-button" aria-label={t("Close Signature Studio", "Handtekeningenstudio sluiten")} disabled={busy} onClick={close}>×</button></header>
    <fieldset disabled={busy}>
      <nav aria-label={t("Signature methods", "Handtekeningmethoden")}>
        {([['Draw', 'Tekenen'], ['Type', 'Typen'], ['Upload', 'Uploaden']] as const).map(([en, nl]) => <button key={en} className="control"
          aria-pressed={tab === en} onClick={() => setTab(en)}>{t(en, nl)}</button>)}
      </nav>
      {tab !== 'Upload' && <div className="folio-signature-options" role="group" aria-label={t("Ink color", "Inktkleur")}>
        {inkColors.map(([en, color, nl]) => <button key={color} className="control" aria-pressed={ink === color} onClick={() => setInk(color)}>
          <span aria-hidden="true" style={{ color }}>●</span> {t(en, nl)}</button>)}
      </div>}
      {tab === 'Draw' && <div className="folio-signature-options" role="group" aria-label={t("Pen thickness", "Pendikte")}>
        {weights.map(([en, size, nl]) => <button key={size} className="control" aria-pressed={weight === size} onClick={() => setWeight(size)}>{t(en, nl)}</button>)}
        <button className="control" disabled={!hasInk} onClick={() => {
          const canvas = pad.current
          if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
          setHasInk(false)
        }}>{t("Clear pad", "Tekenveld wissen")}</button>
      </div>}
      <canvas ref={pad} width={960} height={300} hidden={tab !== 'Draw'} aria-label={t("Signature drawing pad", "Tekenveld voor handtekening")}
        onPointerDown={event => draw(event, true)} onPointerMove={event => draw(event, false)}
        onLostPointerCapture={() => { drawing.current = null }} />
      {tab === 'Type' && <>
        <input aria-label={t("Signature name", "Naam voor de handtekening")} placeholder={t("Type your name", "Typ je naam")} maxLength={70} value={name} onChange={event => setName(event.target.value)} />
        <select aria-label={t("Signature typeface", "Lettertype voor handtekening")} value={face} onChange={event => setFace(Number(event.target.value))}>
          {typefaces.map(([en, , , nl], index) => <option value={index} key={en}>{t(en, nl)}</option>)}
        </select>
        <div className="folio-signature-preview" style={{ font: `${typefaces[face][2]} 36px ${typefaces[face][1]}`, color: ink }}>{name}</div>
      </>}
      {tab === 'Upload' && <>
        <button className="control" type="button" onClick={() => fileInput.current?.click()}>{t('Choose Signature Image', 'Kies een handtekeningafbeelding')}</button>
        <input ref={fileInput} hidden type="file" accept={imageTypes} onChange={event => {
          const file = event.target.files?.[0]
          if (file) void load(file)
          event.target.value = ''
        }} />
        {upload && <img className="folio-signature-preview" alt={t('Uploaded signature', 'Geüploade handtekening')} src={upload.url} />}
      </>}
      {saved.length > 0 && <><h3>{t("Saved Signatures", "Opgeslagen handtekeningen")}</h3><div className="folio-signature-list">
        {saved.map((signature, index) => <div key={signature.id}>
          <button className="control" title={t("Place saved signature", "Opgeslagen handtekening plaatsen")} onClick={() => place(signature)}>
            <img src={signature.image} alt={t(`Place saved signature ${index + 1}`, `Opgeslagen handtekening ${index + 1} plaatsen`)} /></button>
          <button className="control" aria-label={t(`Delete saved signature ${index + 1}`, `Opgeslagen handtekening ${index + 1} verwijderen`)}
            onClick={() => void remove(signature.id)}>{t("Delete", "Verwijderen")}</button>
        </div>)}
      </div></>}
      {error && <span role="alert" style={{ color: 'var(--color-danger)' }}>{error}</span>}
    </fieldset>
    <footer><button className="control" disabled={busy} onClick={close}>{t("Cancel", "Annuleren")}</button>
      <button className="control folio-signature-primary" disabled={busy || (tab === 'Draw' ? !hasInk : tab === 'Type' ? !name.trim() : !upload)}
        onClick={() => void save()}>{busy ? t('Working…', 'Bezig…') : t('Save & Place Signature', 'Handtekening opslaan en plaatsen')}</button>
    </footer>
  </dialog>
}
