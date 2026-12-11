import { ContextMenu } from 'radix-ui'
import { BotMessageSquare, Search } from 'lucide-react'
import { DocumentStage } from './DocumentStage'
import { FindReplaceBar } from './FindReplaceBar'
import { reflowBlock, TextBlockLayer } from './TextBlockLayer'
import type { useDocument } from '../../hooks/useDocument'
import type { useTextWorkspace } from '../../hooks/useTextWorkspace'
import type { useOverlayWorkspace } from '../../hooks/useOverlayWorkspace'
import type { useViewportZoom } from '../../hooks/useViewportZoom'
import { useTranslation } from '../../hooks/useSettings'
import type { domain } from '../../services/bridge'
import type { ToolMode } from '../../store/workspace'
import { CanvasRulers } from './CanvasRulers'
import { useCanvasPan } from '../../hooks/useCanvasPan'

type Props = {
  workspace: ReturnType<typeof useDocument>
  zoom: ReturnType<typeof useViewportZoom>
  overlay: ReturnType<typeof useOverlayWorkspace>
  text: ReturnType<typeof useTextWorkspace>
  preferences: domain.StudioPreferences | null
  mode: ToolMode
  tool: 'select' | 'edit' | 'add' | 'pan'
  page: number
  onPage: (page: number) => void
  onTextPlaced: () => void
  rulers: boolean
  ask: (block?: string) => void
  showFind: () => void
}

export function StudioCanvas({ workspace, zoom, overlay, text, preferences, mode, tool, page, onPage, onTextPlaced, rulers, ask, showFind }: Props) {
  const t = useTranslation()
  const { document, busy } = workspace
  const pageId = document?.pageIds[page - 1]
  const pan = useCanvasPan(zoom.viewport, !!document, mode === 'edit' && tool === 'pan' && !text.picker)
  const newContext = (event: React.MouseEvent) => {
    if (!(event.target instanceof Element)) return
    const key = event.target.closest<HTMLElement>('[data-text-key]')?.dataset.textKey
    if (key) text.select(key)
  }
  return <ContextMenu.Root>
    <ContextMenu.Trigger asChild disabled={!document || busy || overlay.modal || !!overlay.placement || !!text.picker}>
      <div className="folio-viewer" data-grid={preferences?.dotGrid} data-shadows={preferences?.paperShadows}
        data-rulers={rulers} data-dimensions={preferences?.dimensions} data-text-hover="true" onContextMenuCapture={newContext} {...pan}>
        <DocumentStage doc={document?.preview ?? null} documentId={document?.id} viewport={zoom.viewport} attachViewport={zoom.attachViewport}
          zoom={zoom.zoom} busy={busy} onPageChange={onPage} imageEdits={overlay.imageEdits} pageIDs={document?.pageIds}
          renderText={index => document && <>
            <TextBlockLayer key={mode === 'edit' ? 'text-edit' : 'text-view'} pageID={document.pageIds[index]} zoom={zoom.zoom}
              tool={mode === 'edit' ? tool : 'pan'} blocks={text.pages[index] ?? []} original={text.original?.[index] ?? []}
              selected={text.selection} busy={busy} marks={text.marks} colorPreview={text.textPreview} picking={!!text.picker}
              onSelect={text.select} onApply={text.apply} newText={text.newText} onTextPlaced={onTextPlaced}
              onPick={({ x, y }, commit) => text.pick(index, x, y, commit)} />
            {overlay.render(index, zoom.zoom, mode !== 'edit')}
          </>} />
        {rulers && document && pageId && <CanvasRulers key={document.id} viewport={zoom.viewport} zoom={zoom.zoom}
          page={page} pageId={pageId} documentId={document.id} />}
        {overlay.placement && <div className="folio-pipette" role="status">{overlay.placement.kind === 'signature'
          ? t('Click a page to place the signature.', 'Klik op een pagina om de handtekening te plaatsen.')
          : t('Click a page to place the image.', 'Klik op een pagina om de afbeelding te plaatsen.')}
          <button className="control" onClick={overlay.cancel}>{t('Cancel', 'Annuleren')}</button>
        </div>}
        {mode === 'edit' && !!text.find && <FindReplaceBar focusRequest={text.find} pages={text.pages} complete={text.complete}
          failed={text.failed} busy={busy} onClose={() => text.setFind(0)} onMarks={text.setMarks} onNavigate={text.navigate}
          onReplace={(action, blocks) => text.apply(action, blocks.map(block => reflowBlock(block)))} />}
        {text.picker && <div className="folio-pipette" role="status">
          <span style={{ backgroundColor: text.sampled || 'var(--color-surface-subtle)' }} />
          {text.sampled || t('Pick a color from the page', 'Kies een kleur op de pagina')}
          <button className="control" onClick={text.cancelPick}>{t('Cancel', 'Annuleren')}</button>
        </div>}
      </div>
    </ContextMenu.Trigger>
    <ContextMenu.Portal>
      <ContextMenu.Content className="folio-menu">
        <ContextMenu.Item className="folio-menu-item" disabled={!text.selected} onSelect={() => ask(text.selection)}>
          <BotMessageSquare size={14} />{t('Ask about selection', 'Vraag over selectie')}
        </ContextMenu.Item>
        <ContextMenu.Item className="folio-menu-item" onSelect={() => ask()}>
          <BotMessageSquare size={14} />{t('Ask about this page', 'Vraag over deze pagina')}
        </ContextMenu.Item>
        <ContextMenu.Separator className="folio-menu-divider" />
        <ContextMenu.Item className="folio-menu-item" onSelect={showFind}>
          <Search size={14} />{t('Find and replace', 'Zoeken en vervangen')}
        </ContextMenu.Item>
      </ContextMenu.Content>
    </ContextMenu.Portal>
  </ContextMenu.Root>
}
