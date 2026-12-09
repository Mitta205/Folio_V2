import { useTranslation } from '../../hooks/useSettings'
import type { domain } from '../../../wailsjs/go/models'
import { maxZoom, minZoom } from '../../hooks/useViewportZoom'
import type { EditTool } from '../canvas/TextBlockLayer'
import { annotateTools, insertTools } from '../inspector/OverlayFormatPanel'
import type { OverlayTool } from '../inspector/OverlayFormatPanel'

type Props = {
  busy: boolean
  page: number
  pageCount: number
  zoom: number
  onOpen: () => void
  onStep: (direction: number) => void
  onReset: () => void
  onFit: () => void
  sidebar: boolean
  history?: domain.HistoryState
  historyOpen: boolean
  onSidebar: () => void
  onHistory: () => void
  onUndo: () => void
  onRedo: () => void
  tool: EditTool
  onTool: (tool: EditTool) => void
  mode: 'edit' | 'annotate' | 'insert'
  overlayTool: OverlayTool
  onOverlayTool: (tool: OverlayTool) => void
  onFind: () => void
  inspector: boolean
  onInspector: () => void
}

const tools: [EditTool, string, string][] = [
  ['edit', 'Edit Text', 'Tekst bewerken'], ['add', 'Add Text', 'Tekst toevoegen'], ['select', 'Select', 'Selecteren'], ['pan', 'Pan', 'Verschuiven'],
]

export function StudioToolbar({
  busy, page, pageCount, zoom, onOpen, onStep, onReset, onFit,
  sidebar, history, historyOpen, onSidebar, onHistory, onUndo, onRedo,
  tool, onTool, mode, overlayTool, onOverlayTool, onFind, inspector, onInspector,
}: Props) {
  const t = useTranslation()
  return (
    <div className="studio-toolbar" role="group" aria-label={t("Document controls", "Documentbediening")}>
      <style>{`
        .studio-toolbar { height: 100%; gap: clamp(4px, .7vw, 12px); overflow-x: auto; scrollbar-width: thin; }
        .studio-toolbar > :is(button, .page-count, .zoom-controls), .folio-edit-tools > button { flex-shrink: 0; }
        .folio-edit-tools { display: flex; min-width: 0; gap: 3px; padding: 4px;
          overflow-x: auto; scrollbar-width: thin; scrollbar-color: var(--scroll-thumb) transparent; }
        .studio-toolbar .folio-find-icon { display: none; }
        .folio-edit-tools .control[aria-pressed="true"], .folio-find .control[aria-pressed="true"] {
          color: var(--color-accent-ink); background: var(--color-accent-tint); border-color: var(--color-accent); }
        @media (max-width: 900px) { .studio-toolbar > .page-count { display: none; } }
        @media (max-width: 760px) {
          .studio-toolbar { gap: 4px; padding-inline: 8px; }
          .studio-toolbar :is(.folio-open-label, .folio-find-label) { display: none; }
          .studio-toolbar .folio-find-icon { display: block; }
        }
      `}</style>
      <button className="control icon-button" aria-pressed={sidebar} aria-label={t("Sidebar", "Zijbalk")} title={t("Sidebar", "Zijbalk")} onClick={onSidebar}>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M9 5v14" /></svg>
      </button>
      <button className="control open-button" aria-label={t("Open PDF", "PDF openen")} title={t("Open PDF", "PDF openen")} disabled={busy} onClick={onOpen}>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M3 19V6a1 1 0 0 1 1-1h5l2 2h7a1 1 0 0 1 1 1v3M3 19l3-8h15l-3 8H3Z" />
        </svg>
        <span className="folio-open-label">{t("Open PDF", "PDF openen")}</span>
      </button>
      <button className="control icon-button" disabled={busy || !history?.index} onClick={onUndo} aria-label={t("Undo", "Ongedaan maken")} title={t("Undo", "Ongedaan maken")}>↶</button>
      <button className="control icon-button" disabled={busy || !history || history.index >= history.entries.length - 1}
        onClick={onRedo} aria-label={t("Redo", "Opnieuw")} title={t("Redo", "Opnieuw")}>↷</button>
      <button className="control" disabled={busy || !history} aria-pressed={historyOpen} onClick={onHistory} title={t("History", "Geschiedenis")}>
        {t("History", "Geschiedenis")} {history && <span className="page-count">{history.index + 1}/{history.entries.length}</span>}
      </button>
      <div key={mode} className="folio-edit-tools" role="group" aria-label={mode === 'edit' ? t('Text tools', 'Tekstgereedschap') : t('Annotation tools', 'Annotatiegereedschap')}>
        {mode === 'edit' ? tools.map(([id, en, nl]) => <button key={id} className="control" disabled={busy || !pageCount}
          aria-pressed={tool === id} onClick={() => onTool(id)}>{t(en, nl)}</button>)
          : (mode === 'annotate' ? annotateTools : insertTools).map(([id, en, nl]) => <button key={id} className="control"
            disabled={busy || !pageCount} aria-pressed={overlayTool === id} onClick={() => onOverlayTool(id)}>{t(en, nl)}</button>)}
      </div>
      <button className="control" aria-label={t("Find", "Zoeken")} disabled={!pageCount} onClick={onFind} title={t("Find (Ctrl/⌘ F)", "Zoeken (Ctrl/⌘ F)")}>
        <svg className="folio-find-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 4 4" />
        </svg>
        <span className="folio-find-label">{t("Find", "Zoeken")}</span>
      </button>
      <div className="toolbar-spacer" />
      {pageCount > 0 && (
        <span className="page-count" aria-label={t(`Page ${page} of ${pageCount}`, `Pagina ${page} van ${pageCount}`)}>{page} / {pageCount}</span>
      )}
      <div className="zoom-controls" role="group" aria-label="Zoom">
        <button className="control" disabled={!pageCount || zoom <= minZoom} onClick={() => onStep(-1)}
          aria-label={t("Zoom out", "Uitzoomen")} title={t("Zoom out (Ctrl/⌘ −)", "Uitzoomen (Ctrl/⌘ −)")}>−</button>
        <button className="control zoom-value" onClick={onReset} disabled={!pageCount}
          aria-label={t(`Zoom ${Math.round(zoom * 100)} percent. Reset to 115 percent`, `Zoom ${Math.round(zoom * 100)} procent. Herstel naar 115 procent`)}
          title={t("Reset zoom (Ctrl/⌘ 0)", "Zoom herstellen (Ctrl/⌘ 0)")}>
          {Math.round(zoom * 100)}%
        </button>
        <button className="control" disabled={!pageCount || zoom >= maxZoom} onClick={() => onStep(1)}
          aria-label={t("Zoom in", "Inzoomen")} title={t("Zoom in (Ctrl/⌘ +)", "Inzoomen (Ctrl/⌘ +)")}>+</button>
      </div>
      <button className="control icon-button" onClick={onFit} disabled={!pageCount} aria-label={t("Fit page width", "Aan paginabreedte aanpassen")} title={t("Fit page width", "Aan paginabreedte aanpassen")}>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M3.5 5.5v13m17-13v13M7 12h10m-7-3-3 3 3 3m4-6 3 3-3 3" />
        </svg>
      </button>
      <button className="control" disabled={!pageCount} aria-pressed={inspector} onClick={onInspector}>{t("Format", "Opmaak")}</button>
    </div>
  )
}
