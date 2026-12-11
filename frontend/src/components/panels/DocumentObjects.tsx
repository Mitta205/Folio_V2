import { Image, Shapes, StickyNote, Type } from 'lucide-react'
import { useTranslation } from '../../hooks/useSettings'
import type { domain } from '../../services/bridge'
import { textKey } from '../canvas/FindReplaceBar'
import { isEmbeddedImage } from '../../hooks/useEmbeddedImages'

type Props = {
  page: number
  text: domain.TextBlock[]
  overlays: domain.Overlay[]
  selected: string
  selectedOverlay?: string
  onText: (key: string) => void
  onOverlay: (overlay: domain.Overlay) => void
}

export function DocumentObjects({ page, text, overlays, selected, selectedOverlay, onText, onOverlay }: Props) {
  const t = useTranslation()
  return <section className="folio-objects">
    <h3>{t(`Page ${page}`, `Pagina ${page}`)}</h3>
    {!text.length && !overlays.length && <p className="folio-panel-description">{t('No editable objects on this page.', 'Geen bewerkbare objecten op deze pagina.')}</p>}
    {text.map(block => {
      const key = textKey(block)
      return <button type="button" className="folio-object-row" key={key} aria-pressed={key === selected} onClick={() => onText(key)}>
        <Type size={14} /><span>{block.text.trim() || t('Empty text block', 'Leeg tekstblok')}</span>
      </button>
    })}
    {overlays.map(overlay => {
      const embedded = isEmbeddedImage(overlay)
      const Icon = overlay.kind === 'note' ? StickyNote : embedded || ['image', 'signature'].includes(overlay.kind) ? Image : Shapes
      return <button type="button" className="folio-object-row" key={overlay.id} aria-pressed={overlay.id === selectedOverlay}
        onClick={() => onOverlay(overlay)}><Icon size={14} /><span>{embedded ? t('Embedded image', 'Ingesloten afbeelding') : overlay.text || overlay.kind}</span></button>
    })}
  </section>
}
