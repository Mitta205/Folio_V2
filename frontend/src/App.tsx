import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ApplyText, DefaultPreferences, LoadSettings, OpenDraft, OpenSample, PickTextColor, Samples, UpdateSettings } from '../wailsjs/go/app/App'
import { domain } from '../wailsjs/go/models'
import { DocumentStage } from './components/canvas/DocumentStage'
import { FindReplaceBar, textKey } from './components/canvas/FindReplaceBar'
import type { FindMarks } from './components/canvas/FindReplaceBar'
import { HistoryPanel } from './components/canvas/HistoryPanel'
import { OverlayLayerStyles } from './components/canvas/OverlayLayer'
import { reflowBlock, TextBlockLayer, TextLayerStyles } from './components/canvas/TextBlockLayer'
import type { EditTool, TextAction } from './components/canvas/TextBlockLayer'
import { RightDock } from './components/inspector/RightDock'
import { AssistantPanel } from './components/inspector/AssistantPanel'
import { OverlayFormatPanel } from './components/inspector/OverlayFormatPanel'
import { withTextColor } from './components/inspector/TextFormatPanel'
import type { ColorTarget } from './components/inspector/TextFormatPanel'
import { LeftStudioRail } from './components/layout/LeftStudioRail'
import { StudioToolbar } from './components/layout/StudioToolbar'
import { TopHeaderBar } from './components/layout/TopHeaderBar'
import { UpdateToast } from './components/layout/UpdateToast'
import type { Mode } from './components/layout/TopHeaderBar'
import { SignatureModal } from './components/modals/SignatureModal'
import { FontsTab, fontSubstitution, useStudioFonts } from './components/rail/FontsTab'
import { PageCardStyles } from './components/rail/PagesTab'
import { FontsWorkspace } from './components/workspaces/FontsWorkspace'
import { OrganizePagesView } from './components/workspaces/OrganizePagesView'
import { SettingsWorkspace } from './components/workspaces/SettingsWorkspace'
import { useDocument } from './hooks/useDocument'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useOverlayWorkspace } from './hooks/useOverlayWorkspace'
import { LanguageContext, useSettings, useTranslation } from './hooks/useSettings'
import { useTextPages } from './hooks/useTextPages'
import { useViewportZoom } from './hooks/useViewportZoom'
import './styles/tokens.css'
export default function App() {
  const [preferences, setPreferences] = useState<domain.StudioPreferences | null>(null)
  return <LanguageContext.Provider value={preferences?.language ?? 'en'}><Studio {...{ preferences, setPreferences }} /></LanguageContext.Provider>
}

function Studio({ preferences, setPreferences }: {
  preferences: domain.StudioPreferences | null; setPreferences: (preferences: domain.StudioPreferences) => void
}) {
  const t = useTranslation()
  const [mode, setMode] = useState<Mode>('edit')
  const [forgeOpened, setForgeOpened] = useState(false)
  const [sidebar, setSidebar] = useState(true)
  const [page, setPage] = useState(1)
  const [jump, setJump] = useState<{ index: number }>()
  const booted = useRef(false)
  const zoomStarted = useRef(false)
  const { setSettings } = useSettings(preferences?.language ?? 'en')
  const { viewport, zoom, step, reset, fitWidth, changeZoom } = useViewportZoom((preferences?.zoomStep ?? 15) / 100)
  const workspace = useDocument(preferences?.autosaveMs ?? 2000)
  const { run, refreshDrafts, report, document, busy } = workspace
  const preview = document?.preview
  const studioFonts = useStudioFonts(preview?.id, report)
  const overlay = useOverlayWorkspace(document, run, report, busy, preferences?.reviewerName?.trim() || 'Reviewer')
  const stageMode = mode === 'edit' || mode === 'annotate' || mode === 'insert' ? mode : null
  const text = useTextPages(document, report)
  const [tool, setTool] = useState<EditTool>('edit')
  const [formatOpen, setFormatOpen] = useState(true)
  const [selection, setSelection] = useState('')
  const [find, setFind] = useState(0)
  const [marks, setMarks] = useState<FindMarks>({ keys: new Set() })
  const [assistantMark, setAssistantMark] = useState('')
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
  }, [run, refreshDrafts, report, setPreferences, setSettings])
  useLayoutEffect(() => {
    if (zoomStarted.current || !preferences || !preview || mode !== 'edit') return
    zoomStarted.current = true
    if (preferences.startupZoom === 'fit') fitWidth(preview.pages[0].widthPt)
    else changeZoom(Number(preferences.startupZoom) / 100)
  }, [changeZoom, fitWidth, mode, preferences, preview])
  useLayoutEffect(() => {
    if (!jump || !stageMode) return
    const sheet = viewport.current?.querySelector('.page-stack')?.children[jump.index]
    sheet?.scrollIntoView({ block: 'start', inline: 'nearest' })
  }, [jump, stageMode, viewport])

  const changeMode = (next: Mode) => {
    if (next === mode) return
    if (next === 'fonts') setForgeOpened(true)
    overlay.reset()
    setMode(next)
  }
  const showPage = (index: number) => {
    if (!stageMode) changeMode('edit')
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
  const navigateFind = useCallback((key: string, focus = false) => {
    const target = viewport.current?.querySelector<HTMLElement>(`[data-text-key="${CSS.escape(key)}"]`)
    target?.scrollIntoView({ block: 'center', inline: 'nearest' })
    if (focus) requestAnimationFrame(() => target?.focus({ preventScroll: true }))
  }, [viewport])
  const showFind = () => {
    if (!document || overlay.modal) return false
    changeMode('edit'); setFind(current => current + 1)
    return true
  }
  useKeyboardShortcuts({
    undo: workspace.undo, redo: workspace.redo, step, reset, zoomEnabled: !!stageMode && !!document && !overlay.modal, find: showFind,
    escape: () => {
      if (mode !== 'edit') {
        if (overlay.placement) { overlay.cancel(); return true }
        if (stageMode && overlay.selected) { overlay.select(''); return true }
        return false
      }
      if (picker) cancelPick()
      else if (find) setFind(0)
      else if (selection) setSelection('')
      else return false
      return true
    },
    clearText: () => {
      if (mode !== 'edit') return !!stageMode && !overlay.modal && overlay.remove()
      if (!selected || tool === 'pan' || picker) return false
      if (!busy) applyText(selected.isOriginal ? 'clear' : 'delete', [selected])
      return true
    },
    moveText: (x, y) => {
      if (mode !== 'edit') return !!stageMode && !overlay.modal && overlay.move(x, y)
      if (!selected || tool === 'pan' || picker) return false
      if (!busy) applyText('move', [domain.TextBlock.createFrom({
        ...selected, rect: { ...selected.rect, x: selected.rect.x + x, y: selected.rect.y + y },
      })])
      return true
    },
  })
  const pageControls = document ? { document, busy, show: showPage, edit: workspace.editPages } : null
  return (
    <div className="studio-shell" style={stageMode ? undefined : { gridTemplateRows: '48px 0 minmax(0, 1fr)' }}>
      <PageCardStyles />
      <TextLayerStyles />
      <OverlayLayerStyles />
      {overlay.imagePicker}
      {overlay.modal && <SignatureModal close={overlay.closeModal} place={overlay.placeSignature}
        saved={overlay.signatures} removed={overlay.removeSignature} />}
      <TopHeaderBar key={document?.id} title={preview?.title} mode={mode} busy={busy} onModeChange={changeMode} onExport={overlay.exportPDF} missingFonts={studioFonts.missing}
        saveStatus={workspace.saveStatus} onRename={workspace.rename} retrySave={workspace.retrySave} />
      <div hidden={!stageMode}>
        <StudioToolbar busy={busy} mode={stageMode ?? 'edit'} overlayTool={overlay.tool} onOverlayTool={overlay.changeTool}
          page={page} pageCount={preview?.pages.length ?? 0}
          zoom={zoom} onOpen={workspace.open}
          onStep={step} onReset={reset} onFit={() => fitWidth(preview?.pages[page - 1]?.widthPt ?? 0)}
          sidebar={sidebar} history={document?.history} historyOpen={preferences?.showHistory ?? false}
          onSidebar={() => setSidebar(!sidebar)} onHistory={toggleHistory} onUndo={workspace.undo} onRedo={workspace.redo}
          tool={tool} onTool={next => { cancelPick(); setTool(next) }} onFind={showFind}
          inspector={formatOpen} onInspector={() => setFormatOpen(!formatOpen)} />
      </div>
      <div className="folio-editor-body" hidden={!stageMode}>
        <div hidden={!sidebar} style={{ minHeight: 0 }}>
          {sidebar && <LeftStudioRail pages={pageControls && { ...pageControls, current: page - 1 }}
            fonts={<FontsTab studio={studioFonts} open={(family, installed = false) => { studioFonts.select({ family, installed }); changeMode('fonts') }}
              substitute={text.complete && !busy ? (entry, family) => applyText('style', fontSubstitution(text.pages, entry, family)) : undefined} />}
            files={{ ...workspace, activeID: document?.id }} notes={overlay.notes} openNote={note => {
              overlay.changeTool('select'); overlay.select(note.overlay.id); setMode('annotate'); setJump({ index: note.page })
            }} />}
        </div>
        <div className="folio-viewer" data-grid={preferences?.dotGrid} data-shadows={preferences?.paperShadows}
          data-dimensions={preferences?.dimensions} data-text-hover="true">
          <DocumentStage doc={preview ?? null} viewport={viewport} zoom={zoom} busy={busy} onPageChange={setPage}
            pan={mode === 'edit' && tool === 'pan' && !picker} renderText={index => document && <>
            <TextBlockLayer key={mode === 'edit' ? 'text-edit' : 'text-view'} pageID={document.pageIds[index]} zoom={zoom}
              tool={mode === 'edit' ? tool : 'pan'}
              blocks={text.pages[index] ?? []} original={text.original?.[index] ?? []} selected={selection} busy={busy}
              marks={assistantMark ? { ...marks, active: assistantMark } : marks} colorPreview={textPreview} picking={!!picker} onSelect={setSelection} onApply={applyText}
              onPick={({ x, y }, commit) => pick(index, x, y, commit)} />
            {overlay.render(index, zoom, mode === 'annotate' || mode === 'insert')}
          </>} />
          {overlay.placement && <div className="folio-pipette" role="status">{overlay.placement.kind === 'signature'
            ? t('Click anywhere on a page to place the signature.', 'Klik op een pagina om de handtekening te plaatsen.')
            : t('Click anywhere on a page to place the image.', 'Klik op een pagina om de afbeelding te plaatsen.')}
            <button className="control" onClick={overlay.cancel}>{t("Cancel", "Annuleren")}</button></div>}
          {mode === 'edit' && !!find && <FindReplaceBar focusRequest={find} pages={text.pages} complete={text.complete}
            failed={text.failed} busy={busy} onClose={() => setFind(0)} onMarks={setMarks} onNavigate={navigateFind}
            onReplace={(action, blocks) => applyText(action, blocks.map(block => reflowBlock(block)))} />}
          {picker && <div className="folio-pipette" role="status">
            <span style={{ backgroundColor: sampled || 'var(--color-surface-subtle)' }} />
            {sampled || t('Pick a color from the page', 'Kies een kleur op de pagina')}
            <button className="control" onClick={cancelPick}>{t("Cancel", "Annuleren")}</button>
          </div>}
          {stageMode && document && preferences?.showHistory && <HistoryPanel key={document.id} history={document.history}
            busy={busy} undo={workspace.undo} redo={workspace.redo} goTo={workspace.goTo} close={toggleHistory} />}
        </div>
        {formatOpen && document && mode === 'edit' && <RightDock selected={selected} page={preview?.pages[page - 1]} blockCount={text.pages[page - 1]?.length ?? 0}
          busy={busy} originalFonts={fonts} installedFonts={studioFonts.installed} recommendedFonts={studioFonts.recommended} recent={recent} onClose={() => setFormatOpen(false)}
          onChange={updateStyle} onPreview={block => setTextPreview(reflowBlock(block))} onColor={changeColor}
          onPick={target => { setSampled(''); setPicker(target) }} assistant={<AssistantPanel key={preview?.id} document={document}
            page={page} pages={text.pages} selected={selected} pageReady={!!text.original?.[page - 1]} complete={text.complete}
            run={run} busy={busy} reviewer={preferences?.reviewerName} highlight={setAssistantMark} focus={key => { setTool('edit'); setSelection(key); navigateFind(key, true) }} />} />}
        {formatOpen && stageMode && stageMode !== 'edit' && <OverlayFormatPanel {...overlay} close={() => setFormatOpen(false)}
          busy={busy} preview={overlay.setPreview} change={overlay.changeStyle} />}
      </div>
      {mode === 'organize' && pageControls && <OrganizePagesView key={document?.id} {...pageControls}
        merge={workspace.merge} extract={workspace.extract} />}
      {forgeOpened && <FontsWorkspace key={`forge:${document?.id ?? ''}`} studio={studioFonts} preview={preview?.id} busy={busy} report={report}
        open={workspace.open} hidden={mode !== 'fonts'} back={() => changeMode('edit')} />}
      {mode === 'settings' && preferences && <SettingsWorkspace settings={preferences} drafts={workspace.drafts.length}
        busy={busy} change={changePreferences} reset={() => void run(async () => commitSettings(await DefaultPreferences()))}
        back={() => setMode('edit')} />}
      {busy && <div className="opening-status" role="status">{t("Working…", "Bezig…")}</div>}
      {(overlay.notice || workspace.notice) && !busy && <div className="opening-status" role="status">{overlay.notice || workspace.notice}</div>}
      <UpdateToast />
      {workspace.error && (
        <div className="error-toast" role="alert">
          <div><strong>Folio</strong><span>{workspace.error}</span></div>
          <button className="control icon-button" aria-label={t("Dismiss error", "Foutmelding sluiten")} onClick={workspace.dismissError}>×</button>
        </div>
      )}
      {workspace.dragging && <div className="drop-overlay" aria-hidden="true"><div>{t("Drop a PDF to open", "Sleep een PDF hierheen om te openen")}</div></div>}
    </div>
  )
}
