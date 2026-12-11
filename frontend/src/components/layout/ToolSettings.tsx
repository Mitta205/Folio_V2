import type { ComponentProps } from 'react'
import { useTranslation } from '../../hooks/useSettings'
import type { useTextWorkspace } from '../../hooks/useTextWorkspace'
import type { useOverlayWorkspace } from '../../hooks/useOverlayWorkspace'
import { isEmbeddedImage } from '../../hooks/useEmbeddedImages'
import type { ToolMode } from '../../store/workspace'
import type { EditTool } from '../canvas/TextBlockLayer'
import { OverlayFormatPanel, imageKind } from '../inspector/OverlayFormatPanel'
import { TextFormatPanel } from '../inspector/TextFormatPanel'
import '../../styles/properties.css'

type Props = {
  mode: ToolMode
  tool: EditTool
  activated: boolean
  text: ReturnType<typeof useTextWorkspace>
  overlay: ReturnType<typeof useOverlayWorkspace>
  busy: boolean
} & Pick<ComponentProps<typeof TextFormatPanel>, 'installedFonts' | 'recommendedFonts'>

export function ToolSettings({ mode, tool, activated, text, overlay, busy, installedFonts, recommendedFonts }: Props) {
  const t = useTranslation()
  if (mode === 'edit') {
    if (tool === 'pan') return null
    if (!text.formatBlock) {
      if (!activated) return null
      return <p className="folio-format-summary">{tool === 'add'
        ? t('Click or drag on the page to add text.', 'Klik of sleep op de pagina om tekst toe te voegen.')
        : t('Select a text block to format it.', 'Selecteer een tekstblok om de opmaak te wijzigen.')}</p>
    }
    return <fieldset className="folio-format" data-text-format aria-label={t('Text format', 'Tekstopmaak')} disabled={busy}>
      <TextFormatPanel key={text.selection} block={text.formatBlock} originalFonts={text.fonts}
        installedFonts={installedFonts} recommendedFonts={recommendedFonts} recent={text.recent} busy={busy} onChange={text.style}
        onPreview={text.previewStyle} onColor={text.color} onPick={text.pickColor} />
    </fieldset>
  }
  if (overlay.selected && isEmbeddedImage(overlay.selected)) return <p className="folio-format-summary">
    {t('Embedded image', 'Ingesloten afbeelding')}
  </p>
  if (!overlay.selected && (!activated || imageKind(overlay.tool))) return null
  return <OverlayFormatPanel {...overlay} busy={busy} preview={overlay.setPreview} change={overlay.changeStyle} />
}
