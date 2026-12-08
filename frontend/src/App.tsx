import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DefaultPreferences, LoadSettings, OpenDraft, OpenSample, Samples, UpdateSettings } from '../wailsjs/go/app/App'
import { domain } from '../wailsjs/go/models'
import { DocumentStage } from './components/canvas/DocumentStage'
import { HistoryPanel } from './components/canvas/HistoryPanel'
import { LeftStudioRail } from './components/layout/LeftStudioRail'
import { StudioToolbar } from './components/layout/StudioToolbar'
import { TopHeaderBar } from './components/layout/TopHeaderBar'
import type { Mode } from './components/layout/TopHeaderBar'
import { PageCardStyles } from './components/rail/PagesTab'
import { OrganizePagesView } from './components/workspaces/OrganizePagesView'
import { SettingsWorkspace } from './components/workspaces/SettingsWorkspace'
import { useDocument } from './hooks/useDocument'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useSettings } from './hooks/useSettings'
import { useViewportZoom } from './hooks/useViewportZoom'
import './styles/tokens.css'

export default function App() {
  const [preferences, setPreferences] = useState<domain.StudioPreferences | null>(null)
  const [samples, setSamples] = useState<domain.SampleDescriptor[]>([])
  const [mode, setMode] = useState<Mode>('edit')
  const [sidebar, setSidebar] = useState(true)
  const [page, setPage] = useState(1)
  const [jump, setJump] = useState<{ index: number }>()
  const booted = useRef(false)
  const zoomStarted = useRef(false)
  const { setSettings } = useSettings()
  const { viewport, zoom, step, reset, fitWidth, changeZoom } = useViewportZoom((preferences?.zoomStep ?? 15) / 100)
  const workspace = useDocument(preferences?.autosaveMs ?? 2000)
  const { run, refreshDrafts, report, document, busy } = workspace
  const preview = document?.preview

  useEffect(() => {
    if (booted.current) return
    booted.current = true
    void run(async () => {
      const [examples, settings, drafts] = await Promise.all([
        Samples(),
        LoadSettings().catch((reason: unknown) => { report(reason); return DefaultPreferences() }),
        refreshDrafts(),
      ])
      setSamples(examples)
      setPreferences(settings)
      setSettings(settings.appearance)
      for (const draft of drafts) {
        try {
          return await OpenDraft(draft.id)
        } catch (reason) {
          report(reason)
        }
      }
      return examples.length ? OpenSample(examples[0].id) : null
    }, true)
  }, [run, refreshDrafts, report, setSettings])

  useLayoutEffect(() => {
    if (zoomStarted.current || !preferences || !preview || mode !== 'edit') return
    zoomStarted.current = true
    if (preferences.startupZoom === 'fit') fitWidth(preview.pages[0].widthPt)
    else changeZoom(Number(preferences.startupZoom) / 100)
  }, [changeZoom, fitWidth, mode, preferences, preview])

  useLayoutEffect(() => {
    if (!jump || mode !== 'edit') return
    const sheet = viewport.current?.querySelector('.page-stack')?.children[jump.index]
    sheet?.scrollIntoView({ block: 'start', inline: 'nearest' })
  }, [jump, mode, viewport])

  const showPage = (index: number) => {
    setMode('edit')
    setJump({ index })
  }
  const commitSettings = async (settings: domain.StudioPreferences) => {
    const view = await UpdateSettings(settings)
    setPreferences(settings)
    setSettings(settings.appearance)
    return view
  }
  const changePreferences = (settings: domain.StudioPreferences) => void run(() => commitSettings(settings))
  const toggleHistory = () => {
    if (preferences) changePreferences(domain.StudioPreferences.createFrom({ ...preferences, showHistory: !preferences.showHistory }))
  }

  useKeyboardShortcuts({ undo: workspace.undo, redo: workspace.redo, step, reset, zoomEnabled: mode === 'edit' && !!document })

  const pageControls = document ? { document, busy, show: showPage, edit: workspace.editPages } : null

  return (
    <div className="studio-shell" style={mode === 'edit' ? undefined : { gridTemplateRows: '48px 0 minmax(0, 1fr)' }}>
      <style>{`
        .folio-editor-body, .folio-organize, .folio-settings { grid-row: 3; }
        .folio-editor-body:not([hidden]) { display: grid; grid-template-columns: auto minmax(0, 1fr); min-height: 0; }
        .folio-viewer { grid-column: 2; min-width: 0; min-height: 0; display: grid; position: relative; }
        .folio-viewer[data-grid="false"] { --canvas-dot: transparent; }
        .folio-viewer[data-shadows="false"] { --shadow-paper: none; }
        .folio-viewer[data-dimensions="false"] .page-caption { display: none; }
        @media (max-width: 760px) {
          .studio-toolbar { gap: 6px; padding-inline: 8px; }
          .studio-toolbar .sample-select { display: none; }
        }
      `}</style>
      <PageCardStyles />
      <TopHeaderBar key={document?.id} title={preview?.title} mode={mode} busy={busy} onModeChange={setMode}
        saveStatus={workspace.saveStatus} onRename={workspace.rename} retrySave={workspace.retrySave} />
      <div hidden={mode !== 'edit'}>
        <StudioToolbar busy={busy} page={page} pageCount={preview?.pages.length ?? 0}
          zoom={zoom} samples={samples} onOpen={workspace.open} onSample={workspace.openSample}
          onStep={step} onReset={reset} onFit={() => fitWidth(preview?.pages[page - 1]?.widthPt ?? 0)}
          sidebar={sidebar} history={document?.history} historyOpen={preferences?.showHistory ?? false}
          onSidebar={() => setSidebar(!sidebar)} onHistory={toggleHistory} onUndo={workspace.undo} onRedo={workspace.redo} />
      </div>
      <div className="folio-editor-body" hidden={mode !== 'edit'}>
        <div hidden={!sidebar} style={{ minHeight: 0 }}>
          {sidebar && <LeftStudioRail pages={pageControls && { ...pageControls, current: page - 1 }}
            files={{ ...workspace, samples, activeID: document?.id }} />}
        </div>
        <div className="folio-viewer" data-grid={preferences?.dotGrid} data-shadows={preferences?.paperShadows}
          data-dimensions={preferences?.dimensions}>
          <DocumentStage doc={preview ?? null} viewport={viewport} zoom={zoom} busy={busy} onPageChange={setPage} />
          {mode === 'edit' && document && preferences?.showHistory && <HistoryPanel key={document.id} history={document.history}
            busy={busy} undo={workspace.undo} redo={workspace.redo} goTo={workspace.goTo} close={toggleHistory} />}
        </div>
      </div>
      {mode === 'organize' && pageControls && <OrganizePagesView key={document?.id} {...pageControls}
        merge={workspace.merge} extract={workspace.extract} />}
      {mode === 'settings' && preferences && <SettingsWorkspace settings={preferences} drafts={workspace.drafts.length}
        busy={busy} change={changePreferences} reset={() => void run(async () => commitSettings(await DefaultPreferences()))}
        back={() => setMode('edit')} />}
      {busy && <div className="opening-status" role="status">Working…</div>}
      {workspace.notice && !busy && <div className="opening-status" role="status">{workspace.notice}</div>}
      {workspace.error && (
        <div className="error-toast" role="alert">
          <div><strong>Folio</strong><span>{workspace.error}</span></div>
          <button className="control icon-button" aria-label="Dismiss error" onClick={workspace.dismissError}>×</button>
        </div>
      )}
      {workspace.dragging && <div className="drop-overlay" aria-hidden="true"><div>Drop a PDF to open</div></div>}
    </div>
  )
}
