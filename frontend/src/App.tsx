import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { OpenFontDemo, domain } from './services/bridge'
import { AppShell } from './components/layout/AppShell'
import { useToolGroups } from './components/layout/ToolRail'
import { ToolSettings } from './components/layout/ToolSettings'
import { panelTitle, showPanel } from './components/layout/panelLayout'
import { StudioCanvas } from './components/canvas/StudioCanvas'
import { OverlayLayerStyles } from './components/canvas/OverlayLayer'
import type { EditTool } from './components/canvas/TextBlockLayer'
import { AssistantPanel } from './components/panels/AssistantPanel'
import type { OverlayTool } from './components/inspector/OverlayFormatPanel'
import { SignatureModal } from './components/modals/SignatureModal'
import { studioPanels } from './components/panels/studioPanels'
import { fontSubstitution, useStudioFonts } from './components/panels/FontsPanel'
import { PageCardStyles } from './components/panels/PagesPanel'
import { OrganizePagesView } from './components/workspaces/OrganizePagesView'
import { SettingsWorkspace } from './components/workspaces/SettingsWorkspace'
import { StudioDialog } from './components/ui/dialog'
import { useDocument } from './hooks/useDocument'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { useOverlayWorkspace } from './hooks/useOverlayWorkspace'
import { LanguageContext, useTranslation } from './hooks/useSettings'
import { useStudioMenus } from './hooks/useStudioMenus'
import { useStudioPreferences } from './hooks/useStudioPreferences'
import { useTextWorkspace } from './hooks/useTextWorkspace'
import { useViewportZoom } from './hooks/useViewportZoom'
import { useWorkspace } from './store/workspace'
import './styles/tokens.css'

const FontsWorkspace = lazy(() => import('./components/workspaces/FontsWorkspace')
  .then(module => ({ default: module.FontsWorkspace })))

export default function App() {
  const [preferences, setPreferences] = useState<domain.StudioPreferences | null>(null)
  return <LanguageContext.Provider value={preferences?.language ?? 'en'}>
    <Studio preferences={preferences} setPreferences={setPreferences} />
  </LanguageContext.Provider>
}

function Studio({ preferences, setPreferences }: {
  preferences: domain.StudioPreferences | null
  setPreferences: (value: domain.StudioPreferences) => void
}) {
  const t = useTranslation()
  const { mode, setMode, tool, setTool, view, setView, rulers, api } = useWorkspace()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [forgeOpened, setForgeOpened] = useState(false)
  const [toolActivated, setToolActivated] = useState(false)
  const [page, setPage] = useState(1)
  const [jump, setJump] = useState<{ index: number }>()
  const [scopeRequest, setScopeRequest] = useState<{ scope: 'block' | 'page' }>()
  const zoomStarted = useRef(false)
  const workspace = useDocument(preferences?.autosaveMs ?? 2000)
  const { document, busy, run, report } = workspace
  const prefs = useStudioPreferences(workspace, preferences, setPreferences)
  const preview = document?.preview
  const zoom = useViewportZoom((preferences?.zoomStep ?? 15) / 100)
  const text = useTextWorkspace(workspace, mode, zoom.viewport)
  const fonts = useStudioFonts(preview?.id, report)
  const overlay = useOverlayWorkspace(document, run, report, busy, preferences?.reviewerName?.trim() || 'Reviewer')
  const historyVisible = useWorkspace(state => state.panels.includes('history'))

  useEffect(() => {
    setMode('edit')
    setTool('edit')
    setToolActivated(false)
    setScopeRequest(undefined)
    setPage(1)
  }, [document?.id, setMode, setTool])
  useLayoutEffect(() => {
    if (zoomStarted.current || !api || !preferences || !preview || !zoom.viewport.current) return
    zoomStarted.current = true
    if (preferences.startupZoom === 'fit') zoom.fitWidth(preview.pages[0].widthPt)
    else zoom.changeZoom(Number(preferences.startupZoom) / 100)
  }, [api, preferences, preview, zoom])
  useLayoutEffect(() => {
    if (!jump || view !== 'document') return
    const frame = requestAnimationFrame(() => {
      zoom.viewport.current?.querySelector('.page-stack')?.children[jump.index]?.scrollIntoView({ block: 'start', inline: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [jump, view, zoom.viewport])
  useEffect(() => {
    if (workspace.notice || overlay.notice) toast.success(overlay.notice || workspace.notice, { id: 'document-notice' })
  }, [workspace.notice, overlay.notice])

  const showPage = (index: number) => {
    setView('document')
    setJump({ index })
  }
  const chooseEdit = (next: EditTool) => {
    if (mode !== 'edit') overlay.reset()
    text.cancelPick()
    setMode('edit')
    setTool(next)
    setView('document')
  }
  const chooseOverlay = (next: OverlayTool, target: 'annotate' | 'insert') => {
    text.cancelPick()
    setMode(target)
    setView('document')
    overlay.changeTool(next)
  }
  const showFind = () => {
    if (!document || overlay.modal || settingsOpen) return false
    chooseEdit('edit')
    text.setFind(value => value + 1)
    return true
  }
  const fit = () => {
    setView('document')
    requestAnimationFrame(() => zoom.fitWidth(preview?.pages[page - 1]?.widthPt ?? 0))
  }
  const centerPage = () => {
    setView('document')
    requestAnimationFrame(() => zoom.centerPage(page - 1))
  }
  const forge = () => { setForgeOpened(true); setView('forge') }
  const openAssistant = () => {
    const dock = useWorkspace.getState().api
    if (dock) showPanel(dock, 'assistant', panelTitle('assistant', t))
  }
  const ask = (block?: string) => {
    if (block) text.select(block)
    setScopeRequest({ scope: block ? 'block' : 'page' })
    openAssistant()
  }
  const focusText = (key: string) => {
    chooseEdit('edit')
    text.select(key)
    requestAnimationFrame(() => text.navigate(key, true))
  }
  const openOverlay = (item: domain.Overlay, index?: number) => {
    chooseOverlay('select', 'annotate')
    overlay.select(item.id)
    showPage(index ?? page - 1)
  }
  const { menus, commands, visibility } = useStudioMenus({
    workspace, zoom, preferences, settings: () => setSettingsOpen(true), change: prefs.change,
    samples: prefs.examples, openSample: prefs.openSample, organize: () => setView('organize'), forge,
    find: showFind, exportPDF: overlay.exportPDF, fit, ask: () => ask(text.selection), openAssistant,
    selection: !!text.selected, missing: fonts.missing, page, reset: () => showPage(page - 1),
  })
  useKeyboardShortcuts({
    undo: workspace.undo, redo: workspace.redo, step: zoom.step, reset: zoom.reset, find: showFind,
    zoomEnabled: view === 'document' && !!document && !overlay.modal && !settingsOpen,
    escape: () => {
      if (settingsOpen || overlay.modal || view !== 'document') return false
      if (overlay.placement) overlay.cancel()
      else if (mode !== 'edit' && overlay.selected) overlay.select('')
      else if (text.picker) text.cancelPick()
      else if (text.find) text.setFind(0)
      else if (mode === 'edit' && text.newText.block) text.newText.finish()
      else if (mode === 'edit' && text.selection) text.select('')
      else return false
      return true
    },
    clearText: () => {
      if (settingsOpen || overlay.modal || view !== 'document') return false
      if (mode !== 'edit') return overlay.remove()
      if (!text.selected || tool === 'pan' || text.picker) return false
      if (!busy) text.apply(text.selected.isOriginal ? 'clear' : 'delete', [text.selected])
      return true
    },
    moveText: (x, y) => {
      if (settingsOpen || overlay.modal || view !== 'document') return false
      if (mode !== 'edit') return overlay.move(x, y)
      const block = text.selected
      if (!block || tool === 'pan' || text.picker) return false
      if (!busy) text.apply('move', [domain.TextBlock.createFrom({
        ...block, rect: { ...block.rect, x: block.rect.x + x, y: block.rect.y + y },
      })])
      return true
    },
  })
  const toolbar = { mode, tool, overlay: overlay.tool, disabled: busy || !document || !!overlay.modal,
    chooseEdit: (next: EditTool) => { setToolActivated(true); chooseEdit(next) },
    chooseOverlay: (next: OverlayTool, target: 'annotate' | 'insert') => { setToolActivated(true); chooseOverlay(next, target) },
  }
  const tools = useToolGroups(toolbar)
  const pageControls = document ? { document, busy, show: showPage, edit: workspace.editPages } : null
  const current = preview?.pages[page - 1]
  const center = <>
    <div className="folio-center-view" hidden={view !== 'document'}>
      <StudioCanvas {...{ workspace, zoom, overlay, text, preferences, mode, tool, page, rulers, ask, showFind }}
        onPage={setPage} onTextPlaced={() => chooseEdit('edit')} />
    </div>
    {view === 'organize' && pageControls && <div className="folio-center-view">
      <OrganizePagesView key={document?.id} {...pageControls} merge={workspace.merge} extract={workspace.extract}
        back={() => setView('document')} />
    </div>}
    {forgeOpened && <div className="folio-center-view" hidden={view !== 'forge'}>
      <Suspense fallback={<p className="empty-stage" role="status">{t('Loading Font Forge…', 'Font Forge laden…')}</p>}>
        <FontsWorkspace key={document?.id} studio={fonts} preview={preview?.id} busy={busy} report={report}
          open={workspace.open} demo={() => void run(OpenFontDemo, true)} hidden={view !== 'forge'} back={() => setView('document')} />
      </Suspense>
    </div>}
  </>
  const panels = studioPanels({
    center, workspace, overlay, fonts, text, page, pageControls, openOverlay, focusText,
    openFont: (family, installed = false) => { fonts.select({ family, installed }); forge() },
    substitute: text.complete && !busy ? (entry, family) => text.apply('style', fontSubstitution(text.pages, entry, family)) : undefined,
    assistant: document && <AssistantPanel key={document.id} document={document} page={page} pages={text.pages}
      selected={text.selected} pageReady={!!text.original?.[page - 1]} complete={text.complete} run={run} busy={busy}
      reviewer={preferences?.reviewerName} focus={focusText} scopeRequest={scopeRequest} />,
  })
  const toolSettings = view === 'document' && document && <ToolSettings {...{ mode, tool, text, overlay, busy }}
    activated={toolActivated} installedFonts={fonts.installed} recommendedFonts={fonts.recommended} />
  return <AppShell menus={menus} commands={commands} panels={panels} ready={!!preferences} dragging={workspace.dragging}
    modalOpen={settingsOpen || overlay.modal} toolbar={{ tools, disabled: toolbar.disabled }}
    header={{ title: preview?.title, busy, status: workspace.saveStatus, open: workspace.open, save: workspace.save,
      rename: workspace.rename, exportPDF: overlay.exportPDF, assistant: openAssistant, forge, toolSettings,
      settings: () => setSettingsOpen(true), settingsReady: !!preferences }}
    status={{ page, count: preview?.pages.length ?? 0, zoom: zoom.zoom, busy, jump: showPage,
      dimensions: current && preferences?.dimensions ? Math.round(current.widthPt) + ' × ' + Math.round(current.heightPt) + ' pt' : undefined,
      step: zoom.step, changeZoom: zoom.changeZoom, fit, center: centerPage }}>
    <PageCardStyles />
    <OverlayLayerStyles />
    {overlay.imagePicker}
    {overlay.modal && <SignatureModal close={overlay.closeModal} place={overlay.placeSignature}
      saved={overlay.signatures} removed={overlay.removeSignature} />}
    {settingsOpen && preferences && <StudioDialog open={settingsOpen} onOpenChange={setSettingsOpen} title={t('Settings', 'Instellingen')}>
      <SettingsWorkspace settings={domain.StudioPreferences.createFrom({ ...preferences, showHistory: historyVisible })}
        drafts={workspace.drafts.length} busy={busy} change={settings => {
          if (settings.showHistory !== historyVisible) visibility('history', settings.showHistory)
          prefs.change(settings)
        }} reset={() => { visibility('history', true); prefs.reset() }} />
    </StudioDialog>}
  </AppShell>
}
