import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { DockviewReact, themeLight, type DockviewApi, type DockviewReadyEvent, type IDockviewHeaderActionsProps,
  type IDockviewPanelHeaderProps, type IDockviewPanelProps } from 'dockview-react'
import { Minus, Square, X } from 'lucide-react'
import { useTranslation } from '../../hooks/useSettings'
import { usePanelDrag } from '../../hooks/usePanelDrag'
import { useWorkspace, type PanelId } from '../../store/workspace'
import { Button, IconButton } from '../ui/button'
import { assistantMinimumHeight, closePanel, documentPanel, isPanelMinimized, panelTitle, restoreLayout, saveLayout, setPanelMinimized } from './panelLayout'
import 'dockview-react/dist/styles/dockview.css'
import '../../styles/dockview.css'

export type PanelContents = Record<PanelId | 'document', ReactNode>
const PanelContext = createContext<PanelContents | null>(null)
const PanelDragContext = createContext<ReturnType<typeof usePanelDrag>['bind'] | null>(null)

function PanelContent({ api }: IDockviewPanelProps) {
  const contents = useContext(PanelContext)
  return <div className={api.id === documentPanel ? 'folio-center' : 'folio-dock-content'}>
    {contents?.[api.id as keyof PanelContents]}
  </div>
}

function PanelTitle({ api, containerApi }: IDockviewPanelHeaderProps) {
  const bind = useContext(PanelDragContext)
  const t = useTranslation()
  return <span className="folio-panel-title" data-panel={api.id} {...bind?.(api, containerApi)}>{panelTitle(api.id, t)}</span>
}

const components = { folio: PanelContent }
const folioTheme = { ...themeLight, name: 'Folio', className: 'dockview-theme-folio', colorScheme: undefined }

function PanelActions({ activePanel, containerApi }: IDockviewHeaderActionsProps) {
  const t = useTranslation()
  if (!activePanel || activePanel.id === documentPanel) return null
  const title = panelTitle(activePanel.id, t)
  return <div className="folio-panel-actions">
    <IconButton label={t(`Minimize ${title}`, `${title} minimaliseren`)} onClick={() => setPanelMinimized(containerApi, activePanel, true)}><Minus /></IconButton>
    <IconButton label={t(`Close ${title}`, `${title} sluiten`)} onClick={() => closePanel(containerApi, activePanel)}><X /></IconButton>
  </div>
}

export function DockviewWorkspace({ panels }: { panels: PanelContents }) {
  const t = useTranslation()
  const root = useRef<HTMLDivElement>(null)
  const { bind, preview } = usePanelDrag(root)
  const [api, setApi] = useState<DockviewApi | null>(null)
  const [minimized, setMinimized] = useState<string[]>([])
  const onReady = useCallback(({ api }: DockviewReadyEvent) => {
    restoreLayout(api, t)
    setApi(api)
  }, [t])

  useEffect(() => {
    if (!api) return
    const refresh = () => {
      const workspace = useWorkspace.getState()
      const ids = api.panels.map(panel => panel.id)
      if (workspace.api !== api || ids.join() !== workspace.panels.join()) workspace.setDock(api, ids)
      const hidden = api.panels.filter(isPanelMinimized).map(panel => panel.id)
      setMinimized(current => current.join() === hidden.join() ? current : hidden)
    }
    refresh()
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = () => saveLayout(api, t)
    const changes = () => {
      refresh()
      clearTimeout(timer)
      timer = setTimeout(flush, 150)
    }
    const subscriptions = [api.onDidLayoutChange(changes), api.onDidAddPanel(changes), api.onDidRemovePanel(changes)]
    window.addEventListener('pagehide', flush)
    return () => {
      clearTimeout(timer)
      subscriptions.forEach(subscription => subscription.dispose())
      window.removeEventListener('pagehide', flush)
    }
  }, [api, t])

  useEffect(() => {
    for (const panel of api?.panels ?? []) panel.api.setTitle(panelTitle(panel.id, t))
  }, [api, t])

  return <PanelContext.Provider value={panels}>
    <PanelDragContext.Provider value={bind}>
      <div className="folio-dock-area">
        <div className="folio-dock-stage" style={{ '--folio-assistant-panel-height': `${assistantMinimumHeight}px` } as CSSProperties}>
          <DockviewReact ref={root} className="folio-dock" theme={folioTheme} components={components}
            disableDnd singleTabMode="fullwidth" disableTabsOverflowList floatingGroupDragHandle="tabbar"
            floatingGroupBounds="boundedWithinViewport" defaultTabComponent={PanelTitle}
            rightHeaderActionsComponent={PanelActions} onReady={onReady} />
          {preview && <div className="folio-panel-drop" data-dock={!!preview.side} style={preview.box} aria-hidden="true" />}
        </div>
        {minimized.length > 0 && <div className="folio-minimized-panels" role="group" aria-label={t('Minimized panels', 'Geminimaliseerde panels')}>
          {minimized.map(id => {
            const panel = api?.getPanel(id)
            if (!api || !panel) return null
            const title = panelTitle(id, t)
            return <div className="folio-minimized-panel" key={id}>
              <Button size="compact" variant="ghost" aria-label={t(`Restore ${title}`, `${title} herstellen`)}
                onClick={() => setPanelMinimized(api, panel, false)}><Square />{title}</Button>
              <IconButton label={t(`Close ${title}`, `${title} sluiten`)} onClick={() => closePanel(api, panel)}><X /></IconButton>
            </div>
          })}
        </div>}
      </div>
    </PanelDragContext.Provider>
  </PanelContext.Provider>
}
