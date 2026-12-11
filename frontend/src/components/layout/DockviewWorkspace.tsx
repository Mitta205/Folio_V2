import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { DockviewReact, themeLight, type DockviewApi, type DockviewPanelApi, type DockviewReadyEvent, type IDockviewHeaderActionsProps,
  type IDockviewPanelHeaderProps, type IDockviewPanelProps } from 'dockview-react'
import { Dock, ExternalLink, Minus, Square, X } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from '../../hooks/useSettings'
import { usePanelDrag } from '../../hooks/usePanelDrag'
import { useWorkspace, type PanelId } from '../../store/workspace'
import { Button, IconButton } from '../ui/button'
import { PortalTarget } from '../ui/portalTarget'
import { closePanel, detachPanel, documentPanel, isPanelMinimized, panelMinimum, panelTitle, restoreLayout, saveLayout, setPanelMinimized } from './panelLayout'
import 'dockview-react/dist/styles/dockview.css'
import '../../styles/dockview.css'

export type PanelContents = Record<PanelId | 'document', ReactNode>
const PanelContext = createContext<PanelContents | null>(null)
const PanelDragContext = createContext<ReturnType<typeof usePanelDrag>['bind'] | null>(null)

function usePanelPortal(api?: DockviewPanelApi) {
  const [target, setTarget] = useState<HTMLElement>()
  useLayoutEffect(() => {
    const sync = () => setTarget(api?.group.element.ownerDocument.body)
    sync()
    const location = api?.onDidLocationChange(sync)
    return () => location?.dispose()
  }, [api])
  return target
}

function PanelContent({ api }: IDockviewPanelProps) {
  const contents = useContext(PanelContext)
  const portal = usePanelPortal(api)
  const { minimumWidth, minimumHeight } = panelMinimum(api.id)
  return <PortalTarget.Provider value={portal}><div className={api.id === documentPanel ? 'folio-center' : 'folio-dock-content'}
    style={api.id === documentPanel ? undefined : { minWidth: minimumWidth, minHeight: minimumHeight - 32 }}>
    {contents?.[api.id as keyof PanelContents]}
  </div></PortalTarget.Provider>
}

function PanelTitle({ api, containerApi }: IDockviewPanelHeaderProps) {
  const bind = useContext(PanelDragContext)
  const t = useTranslation()
  const { minimumWidth, minimumHeight } = panelMinimum(api.id)
  const title = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const constrain = () => {
      const floating = title.current?.closest<HTMLElement>('.dv-resize-container')
      if (!floating) return
      floating.style.minWidth = `${minimumWidth}px`
      floating.style.minHeight = `${minimumHeight}px`
    }
    constrain()
    const location = api.onDidLocationChange(constrain)
    return () => location.dispose()
  }, [api, minimumWidth, minimumHeight])
  return <span ref={title} className="folio-panel-title" data-panel={api.id}
    {...bind?.(api, containerApi)}>{panelTitle(api.id, t)}</span>
}

const components = { folio: PanelContent }
const folioTheme = { ...themeLight, name: 'Folio', className: 'dockview-theme-folio', colorScheme: undefined }

function PanelActions({ activePanel, containerApi }: IDockviewHeaderActionsProps) {
  const t = useTranslation()
  const portal = usePanelPortal(activePanel?.api)
  if (!activePanel || activePanel.id === documentPanel) return null
  const title = panelTitle(activePanel.id, t)
  const docked = activePanel.api.location.type !== 'popout'
  return <PortalTarget.Provider value={portal}><div className="folio-panel-actions">
    {docked ? <>
      <IconButton label={t(`Detach ${title}`, `${title} losmaken`)} onClick={() => {
        const bounds = activePanel.group.element.getBoundingClientRect()
        void detachPanel(containerApi, activePanel.api, window.screenX + bounds.left + 24, window.screenY + bounds.top + 24)
      }}><ExternalLink /></IconButton>
      <IconButton label={t(`Minimize ${title}`, `${title} minimaliseren`)} onClick={() => setPanelMinimized(containerApi, activePanel, true)}><Minus /></IconButton>
    </>
      : <IconButton label={t(`Dock ${title}`, `${title} vastzetten`)} onClick={() => {
        containerApi.getPopouts().find(popout => popout.group === activePanel.group)?.window.close()
      }}><Dock /></IconButton>}
    <IconButton label={t(`Close ${title}`, `${title} sluiten`)} onClick={() => closePanel(containerApi, activePanel)}><X /></IconButton>
  </div></PortalTarget.Provider>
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
    const syncAppearance = () => {
      const main = document.documentElement
      for (const { window: popout } of api.getPopouts()) {
        if (popout.closed) continue
        const root = popout.document.documentElement
        for (const attribute of ['lang', 'data-theme', 'data-accent', 'data-density']) {
          root.setAttribute(attribute, main.getAttribute(attribute) ?? '')
        }
      }
    }
    const appearance = new MutationObserver(syncAppearance)
    appearance.observe(document.documentElement, { attributes: true })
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
    const subscriptions = [api.onDidLayoutChange(changes), api.onDidAddPanel(changes), api.onDidRemovePanel(changes),
      api.onDidAddPopoutGroup(({ group, window: popout }) => {
        syncAppearance()
        const title = group.activePanel?.id
        if (title) popout.document.title = `Folio – ${panelTitle(title, t)}`
      }), api.onDidOpenPopoutWindowFail(() => {
        toast.error(t('Could not detach the panel in this window.', 'Dit paneel kon niet worden losgemaakt.'))
      })]
    window.addEventListener('pagehide', flush)
    return () => {
      clearTimeout(timer)
      appearance.disconnect()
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
        <div className="folio-dock-stage">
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
