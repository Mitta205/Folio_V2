import type { domain } from '../../../wailsjs/go/models'
import { maxZoom, minZoom } from '../../hooks/useViewportZoom'
import type { EditTool } from '../canvas/TextBlockLayer'

type Props = {
  busy: boolean
  page: number
  pageCount: number
  zoom: number
  samples: domain.SampleDescriptor[]
  onOpen: () => void
  onSample: (id: string) => void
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
  onFind: () => void
  inspector: boolean
  onInspector: () => void
}

const tools: [EditTool, string][] = [['edit', 'Edit Text'], ['add', 'Add Text'], ['select', 'Select'], ['pan', 'Pan']]

export function StudioToolbar({
  busy, page, pageCount, zoom, samples, onOpen, onSample, onStep, onReset, onFit,
  sidebar, history, historyOpen, onSidebar, onHistory, onUndo, onRedo,
  tool, onTool, onFind, inspector, onInspector,
}: Props) {
  return (
    <div className="studio-toolbar" role="group" aria-label="Document controls">
      <style>{`
        .studio-toolbar { gap: clamp(4px, .7vw, 12px); overflow-x: auto; scrollbar-width: thin; }
        .folio-edit-tools { display: flex; gap: 3px; flex: none; }
        .folio-edit-tools .control[aria-pressed="true"], .folio-find .control[aria-pressed="true"] {
          color: var(--color-accent-ink); background: var(--color-accent-tint); border-color: var(--color-accent); }
        @media (max-width: 1050px) { .studio-toolbar .sample-select { display: none; } }
      `}</style>
      <button className="control icon-button" aria-pressed={sidebar} aria-label="Sidebar" title="Sidebar" onClick={onSidebar}>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M9 5v14" /></svg>
      </button>
      <button className="control open-button" disabled={busy} onClick={onOpen}>
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M3 19V6a1 1 0 0 1 1-1h5l2 2h7a1 1 0 0 1 1 1v3M3 19l3-8h15l-3 8H3Z" />
        </svg>
        Open PDF
      </button>
      <select className="sample-select" value="" aria-label="Sample PDFs" disabled={busy || samples.length === 0}
        onChange={(event) => onSample(event.target.value)}>
        <option value="" disabled>Sample PDFs</option>
        {samples.map((sample) => (
          <option value={sample.id} key={sample.id}>
            {sample.title} · {sample.category} · {sample.pageCount} pages
          </option>
        ))}
      </select>
      <button className="control icon-button" disabled={busy || !history?.index} onClick={onUndo} aria-label="Undo" title="Undo">↶</button>
      <button className="control icon-button" disabled={busy || !history || history.index >= history.entries.length - 1}
        onClick={onRedo} aria-label="Redo" title="Redo">↷</button>
      <button className="control" disabled={busy || !history} aria-pressed={historyOpen} onClick={onHistory} title="History">
        History {history && <span className="page-count">{history.index + 1}/{history.entries.length}</span>}
      </button>
      <div className="folio-edit-tools" role="group" aria-label="Text tools">
        {tools.map(([id, label]) => <button key={id} className="control" disabled={busy || !pageCount}
          aria-pressed={tool === id} onClick={() => onTool(id)}>{label}</button>)}
      </div>
      <button className="control" disabled={!pageCount} onClick={onFind} title="Find (Ctrl/⌘ F)">Find</button>
      <div className="toolbar-spacer" />
      {pageCount > 0 && (
        <span className="page-count" aria-label={`Page ${page} of ${pageCount}`}>{page} / {pageCount}</span>
      )}
      <div className="zoom-controls" role="group" aria-label="Zoom">
        <button className="control" disabled={!pageCount || zoom <= minZoom} onClick={() => onStep(-1)}
          aria-label="Zoom out" title="Zoom out (Ctrl/⌘ −)">−</button>
        <button className="control zoom-value" onClick={onReset} disabled={!pageCount}
          aria-label={`Zoom ${Math.round(zoom * 100)} percent. Reset to 115 percent`} title="Reset zoom (Ctrl/⌘ 0)">
          {Math.round(zoom * 100)}%
        </button>
        <button className="control" disabled={!pageCount || zoom >= maxZoom} onClick={() => onStep(1)}
          aria-label="Zoom in" title="Zoom in (Ctrl/⌘ +)">+</button>
      </div>
      <button className="control icon-button" onClick={onFit} disabled={!pageCount} aria-label="Fit page width" title="Fit page width">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M3.5 5.5v13m17-13v13M7 12h10m-7-3-3 3 3 3m4-6 3 3-3 3" />
        </svg>
      </button>
      <button className="control" disabled={!pageCount} aria-pressed={inspector} onClick={onInspector}>Format</button>
    </div>
  )
}
