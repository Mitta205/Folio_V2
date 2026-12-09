import type { ComponentProps } from 'react'
import type { domain } from '../../services/bridge'
import type { useTextWorkspace } from '../../hooks/useTextWorkspace'
import { useTranslation } from '../../hooks/useSettings'
import { TextFormatPanel } from '../inspector/TextFormatPanel'
import '../../styles/properties.css'

type Props = {
  text: ReturnType<typeof useTextWorkspace>
  page?: domain.PageDescriptor
  busy: boolean
} & Pick<ComponentProps<typeof TextFormatPanel>, 'installedFonts' | 'recommendedFonts'>

export function PropertiesPanel({ text, page, busy, installedFonts, recommendedFonts }: Props) {
  const t = useTranslation()
  return <section className="folio-format" aria-label={t('Properties', 'Eigenschappen')}>
    {text.selected
      ? <fieldset disabled={busy}><TextFormatPanel key={text.selection} block={text.selected} originalFonts={text.fonts}
        installedFonts={installedFonts} recommendedFonts={recommendedFonts} recent={text.recent} onChange={text.style}
        onPreview={text.previewStyle} onColor={text.color} onPick={text.pickColor} /></fieldset>
      : <div className="folio-format-summary">
        {page && <p><strong>{t('Page', 'Pagina')} {page.index + 1}</strong><br />{Math.round(page.widthPt)} × {Math.round(page.heightPt)} pt</p>}
        <p>{t('Select a text block to edit its properties.', 'Selecteer een tekstblok om de eigenschappen te wijzigen.')}</p>
      </div>}
  </section>
}
