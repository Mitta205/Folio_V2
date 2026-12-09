import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ApplyText, DefaultPreferences, LoadSettings, OpenDraft, OpenSample, PickTextColor, Samples, TextPage, UpdateSettings } from '../wailsjs/go/app/App'
import { domain } from '../wailsjs/go/models'
import { DocumentStage } from './components/canvas/DocumentStage'
import { FindReplaceBar, textKey } from './components/canvas/FindReplaceBar'
import type { FindMarks } from './components/canvas/FindReplaceBar'
import { HistoryPanel } from './components/canvas/HistoryPanel'
import { reflowBlock, TextBlockLayer, TextLayerStyles } from './components/canvas/TextBlockLayer'
import type { EditTool, TextAction } from './components/canvas/TextBlockLayer'
import { RightDock } from './components/inspector/RightDock'
import { withTextColor } from './components/inspector/TextFormatPanel'
import type { ColorTarget } from './components/inspector/TextFormatPanel'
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

function useTextPages(document: domain.DocumentView | null, report: (reason: unknown) => void) {
  const [reading, setReading] = useState<{ id: string; pages: domain.TextBlock[][]; failed: boolean }>({ id: '', pages: [], failed: false })
  const id = document?.id, preview = document?.preview.id, count = document?.pageIds.length ?? 0
  useEffect(() => {
    if (!id || !preview) return
    let active = true
    void (async () => {
      const pages: domain.TextBlock[][] = []
      let failed = false
      for (let i = 0; i < count && active; i++) {
        try {
          pages.push(await TextPage(id, preview, i))
        } catch (reason) {
          pages.push([])
          failed = true
          if (active) report(reason)
        }
        if (active) setReading({ id: preview, pages: [...pages], failed })
      }
    })()
    return () => { active = false }
  }, [count, id, preview, report])
  const original = reading.id === preview ? reading.pages : undefined
  const pages = useMemo(() => {
    const edits = new Map((document?.textEdits ?? []).map(block => [textKey(block), block]))
    return (document?.pageIds ?? []).map((pageID, i) => [
      ...(original?.[i] ?? []).map(block => edits.get(textKey(block)) ?? block),
      ...(document?.textEdits ?? []).filter(block => block.pageId === pageID &&
        (!block.isOriginal || !(original?.[i] ?? []).some(base => base.id === block.id))),
    ])
  }, [document?.pageIds, document?.textEdits, original])
  const failed = reading.id === preview && reading.failed
  return { pages, original, complete: original?.length === count && !failed, failed }
}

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
  const text = useTextPages(document, report)
  const [tool, setTool] = useState<EditTool>('edit')
  const [formatOpen, setFormatOpen] = useState(true)
  const [selection, setSelection] = useState('')
  const [find, setFind] = useState(0)
  const [marks, setMarks] = useState<FindMarks>({ keys: new Set() })
  const [picker, setPicker] = useState<ColorTarget>()
  const [sampled, setSampled] = useState('')
  const [recent, setRecent] = useState<string[]>([])
  const [textPreview, setTextPreview] = useState<domain.TextBlock>()
  const pickRequest = useRef(0)
  const pickCommit = useRef(false)
  const selected = text.pages.flat().find(block => textKey(block) === selection)
  const fonts = useMemo(() => [...new Set(text.original?.flat().map(block => block.style.font))], [text.original])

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

  useEffect(() => {
    setTextPreview(undefined); setPicker(undefined); setSampled('')
    pickCommit.current = false; ++pickRequest.current
  }, [mode, preview?.id, selection])
  useEffect(() => { setSelection(''); setFind(0); setTool('edit') }, [document?.id])

  const applyText = (action: TextAction, blocks: domain.TextBlock[]) => {
    setTextPreview(undefined)
    if (document && preview) void run(() => ApplyText(document.id, preview.id, action, blocks))
  }
  const updateStyle = (block: domain.TextBlock, action: 'style' | 'rotate' = 'style') => applyText(action, [reflowBlock(block)])
  const changeColor = (target: ColorTarget, color: string) => {
    if (!selected) return
    setRecent(current => [color, ...current.filter(value => value !== color)].slice(0, 8))
    updateStyle(withTextColor(selected, target, color))
  }
  const cancelPick = () => { ++pickRequest.current; pickCommit.current = false; setPicker(undefined); setSampled('') }
  const pick = (index: number, x: number, y: number, commit: boolean) => {
    if (!picker || !preview || !selected || busy || pickCommit.current) return
    pickCommit.current = commit
    const request = ++pickRequest.current
    void PickTextColor(preview.id, index, x, y).then(color => {
      if (request !== pickRequest.current) return
      if (commit) { cancelPick(); changeColor(picker, color) }
      else setSampled(color)
    }).catch((reason: unknown) => {
      if (commit && request === pickRequest.current) { pickCommit.current = false; report(reason) }
    })
  }
  const navigateFind = useCallback((key: string) => {
    viewport.current?.querySelector(`[data-text-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [viewport])
  const showFind = () => {
    if (!document) return false
    setMode('edit'); setFind(current => current + 1)
    return true
  }
  useKeyboardShortcuts({
    undo: workspace.undo, redo: workspace.redo, step, reset, zoomEnabled: mode === 'edit' && !!document, find: showFind,
    escape: () => {
      if (mode !== 'edit') return false
      if (picker) cancelPick()
      else if (find) setFind(0)
      else if (selection) setSelection('')
      else return false
      return true
    },
    clearText: () => {
      if (mode !== 'edit' || !selected || tool === 'pan' || picker) return false
      if (!busy) applyText(selected.isOriginal ? 'clear' : 'delete', [selected])
      return true
    },
    moveText: (x, y) => {
      if (mode !== 'edit' || !selected || tool === 'pan' || picker) return false
      if (!busy) applyText('move', [domain.TextBlock.createFrom({
        ...selected, rect: { ...selected.rect, x: selected.rect.x + x, y: selected.rect.y + y },
      })])
      return true
    },
  })

  const pageControls = document ? { document, busy, show: showPage, edit: workspace.editPages } : null

  return (
    <div className="studio-shell" style={mode === 'edit' ? undefined : { gridTemplateRows: '48px 0 minmax(0, 1fr)' }}>
      <style>{`
        .folio-editor-body, .folio-organize, .folio-settings { grid-row: 3; }
        .folio-editor-body:not([hidden]) { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; min-height: 0; }
        .folio-viewer { grid-column: 2; min-width: 0; min-height: 0; display: grid; position: relative; }
        .folio-viewer[data-grid="false"] { --canvas-dot: transparent; }
        .folio-viewer[data-shadows="false"] { --shadow-paper: none; }
        .folio-viewer[data-dimensions="false"] .page-caption { display: none; }
        .folio-pipette { position: absolute; z-index: 3; inset: 12px auto auto 12px; display: flex; align-items: center;
          gap: 7px; padding: 6px; background: var(--color-surface); border: 1px solid var(--color-border-hairline);
          border-radius: 6px; box-shadow: var(--shadow-panel); }
        .folio-pipette span { width: 18px; height: 18px; border: 1px solid var(--color-border-hairline); border-radius: 4px; }
        @media (max-width: 760px) {
          .studio-toolbar { gap: 6px; padding-inline: 8px; }
          .studio-toolbar .sample-select { display: none; }
        }
      `}</style>
      <PageCardStyles />
      <TextLayerStyles />
      <TopHeaderBar key={document?.id} title={preview?.title} mode={mode} busy={busy} onModeChange={setMode}
        saveStatus={workspace.saveStatus} onRename={workspace.rename} retrySave={workspace.retrySave} />
      <div hidden={mode !== 'edit'}>
        <StudioToolbar busy={busy} page={page} pageCount={preview?.pages.length ?? 0}
          zoom={zoom} samples={samples} onOpen={workspace.open} onSample={workspace.openSample}
          onStep={step} onReset={reset} onFit={() => fitWidth(preview?.pages[page - 1]?.widthPt ?? 0)}
          sidebar={sidebar} history={document?.history} historyOpen={preferences?.showHistory ?? false}
          onSidebar={() => setSidebar(!sidebar)} onHistory={toggleHistory} onUndo={workspace.undo} onRedo={workspace.redo}
          tool={tool} onTool={next => { cancelPick(); setTool(next) }} onFind={showFind}
          inspector={formatOpen} onInspector={() => setFormatOpen(!formatOpen)} />
      </div>
      <div className="folio-editor-body" hidden={mode !== 'edit'}>
        <div hidden={!sidebar} style={{ minHeight: 0 }}>
          {sidebar && <LeftStudioRail pages={pageControls && { ...pageControls, current: page - 1 }}
            files={{ ...workspace, samples, activeID: document?.id }} />}
        </div>
        <div className="folio-viewer" data-grid={preferences?.dotGrid} data-shadows={preferences?.paperShadows}
          data-dimensions={preferences?.dimensions} data-text-hover="true">
          <DocumentStage doc={preview ?? null} viewport={viewport} zoom={zoom} busy={busy} onPageChange={setPage} pan={tool === 'pan' && !picker}
            renderText={index => document && <TextBlockLayer pageID={document.pageIds[index]} zoom={zoom} tool={tool}
              blocks={text.pages[index] ?? []} original={text.original?.[index] ?? []} selected={selection} busy={busy}
              marks={marks} colorPreview={textPreview} picking={!!picker} onSelect={setSelection} onApply={applyText}
              onPick={({ x, y }, commit) => pick(index, x, y, commit)} />} />
          {mode === 'edit' && !!find && <FindReplaceBar focusRequest={find} pages={text.pages} complete={text.complete}
            failed={text.failed} busy={busy} onClose={() => setFind(0)} onMarks={setMarks} onNavigate={navigateFind}
            onReplace={(action, blocks) => applyText(action, blocks.map(block => reflowBlock(block)))} />}
          {picker && <div className="folio-pipette" role="status">
            <span style={{ backgroundColor: sampled || 'var(--color-surface-subtle)' }} />
            {sampled || 'Pick a color from the page'}
            <button className="control" onClick={cancelPick}>Cancel</button>
          </div>}
          {mode === 'edit' && document && preferences?.showHistory && <HistoryPanel key={document.id} history={document.history}
            busy={busy} undo={workspace.undo} redo={workspace.redo} goTo={workspace.goTo} close={toggleHistory} />}
        </div>
        {formatOpen && document && <RightDock selected={selected} page={preview?.pages[page - 1]} blockCount={text.pages[page - 1]?.length ?? 0}
          busy={busy} originalFonts={fonts} recent={recent} onClose={() => setFormatOpen(false)}
          onChange={updateStyle} onPreview={block => setTextPreview(reflowBlock(block))} onColor={changeColor}
          onPick={target => { setSampled(''); setPicker(target) }} />}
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
