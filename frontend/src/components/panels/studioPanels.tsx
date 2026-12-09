import type { ReactNode } from 'react'
import type { PanelContents } from '../layout/DockviewWorkspace'
import { FilesPanel } from './FilesPanel'
import { NotesPanel } from './NotesPanel'
import { FontsPanel } from './FontsPanel'
import { PagesPanel, type PageControls } from './PagesPanel'
import { HistoryPanel } from './HistoryPanel'
import { PropertiesPanel } from './PropertiesPanel'
import { OverlayFormatPanel } from '../inspector/OverlayFormatPanel'
import { DocumentObjects } from './DocumentObjects'
import type { useDocument } from '../../hooks/useDocument'
import type { useTextWorkspace } from '../../hooks/useTextWorkspace'
import type { useOverlayWorkspace } from '../../hooks/useOverlayWorkspace'
import type { StudioFonts } from './FontsPanel'
import type { ToolMode } from '../../store/workspace'
import type { domain } from '../../services/bridge'
import { useTranslation } from '../../hooks/useSettings'

type Props = {
  center: ReactNode
  assistant: ReactNode
  workspace: ReturnType<typeof useDocument>
  text: ReturnType<typeof useTextWorkspace>
  overlay: ReturnType<typeof useOverlayWorkspace>
  fonts: StudioFonts
  mode: ToolMode
  page: number
  pageControls: PageControls | null
  samples: domain.SampleDescriptor[]
  openSample: (id: string) => void
  openFont: (family: string, installed?: boolean) => void
  substitute: Parameters<typeof FontsPanel>[0]['substitute']
  openOverlay: (overlay: domain.Overlay, index?: number) => void
  focusText: (key: string) => void
}

function NoDocument() {
  const t = useTranslation()
  return <p className="folio-panel-description">{t('Open a PDF to get started.', 'Open een PDF om te beginnen.')}</p>
}

export function studioPanels({ center, assistant, workspace, overlay, fonts, text, mode, page, pageControls,
  samples, openSample, openFont, substitute, openOverlay, focusText }: Props): PanelContents {
  const { document, busy } = workspace
  return {
    document: center,
    pages: pageControls ? <PagesPanel {...pageControls} current={page - 1} /> : <NoDocument />,
    properties: !document ? <NoDocument /> : mode === 'edit'
      ? <PropertiesPanel text={text} page={document.preview.pages[page - 1]} busy={busy}
        installedFonts={fonts.installed} recommendedFonts={fonts.recommended} />
      : <OverlayFormatPanel {...overlay} busy={busy} preview={overlay.setPreview} change={overlay.changeStyle} />,
    assistant: document ? assistant : <NoDocument />,
    files: <FilesPanel {...workspace} activeID={document?.id} samples={samples} openSample={openSample} />,
    notes: <NotesPanel notes={overlay.notes} open={note => openOverlay(note.overlay, note.page)} />,
    fonts: <FontsPanel studio={fonts} open={openFont} substitute={substitute} />,
    history: document ? <HistoryPanel key={document.id} history={document.history} busy={busy}
      undo={workspace.undo} redo={workspace.redo} goTo={workspace.goTo} /> : <NoDocument />,
    objects: document ? <DocumentObjects page={page} text={text.pages[page - 1] ?? []} selected={text.selection}
      selectedOverlay={overlay.selected?.id} overlays={(document.overlays ?? []).filter(item => item.pageId === document.pageIds[page - 1])}
      onText={focusText} onOverlay={openOverlay} /> : <NoDocument />,
  }
}
