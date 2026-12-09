import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { DockviewReact, themeLight, type DockviewApi, type DockviewReadyEvent, type IDockviewHeaderActionsProps, type IDockviewPanelProps } from 'dockview-react'
import { DropdownMenu } from 'radix-ui'
import { Ellipsis, ExternalLink, PanelRight, X } from 'lucide-react'
import { useTranslation } from '../../hooks/useSettings'
import { useWorkspace, type PanelId } from '../../store/workspace'
import { IconButton } from '../ui/button'
import { compactWorkspace, documentPanel, panelTitle, restoreLayout, saveLayout } from './panelLayout'
import 'dockview-react/dist/styles/dockview.css'
import '../../styles/dockview.css'

export type PanelContents = Record<PanelId | 'document', ReactNode>
const PanelContext = createContext<PanelContents | null>(null)

function PanelContent({ api }: IDockviewPanelProps) {
  const contents = useContext(PanelContext)
  return <div className={api.id === documentPanel ? 'folio-center' : 'folio-dock-content'}>
    {contents?.[api.id as keyof PanelContents]}
  </div>
}

const components = { folio: PanelContent }
const folioTheme = { ...themeLight, name: 'Folio', className: 'dockview-theme-folio', colorScheme: undefined }

function PanelActions({ activePanel, api, containerApi }: IDockviewHeaderActionsProps) {
  const t = useTranslation()
  if (!activePanel || activePanel.id === documentPanel) return null
  const floating = api.location.type === 'floating'
  const move = () => {
    if (floating) {
      const center = containerApi.getPanel(documentPanel)
      if (center) activePanel.api.moveTo({ group: center.group, position: 'right' })
    } else {
      containerApi.addFloatingGroup(activePanel, { width: Math.max(300, api.width), height: 420 })
    }
  }
  return <DropdownMenu.Root>
    <DropdownMenu.Trigger asChild>
      <IconButton label={t('Panel options', 'Paneelopties')} className="folio-panel-options"><Ellipsis /></IconButton>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content className="folio-menu" align="end" sideOffset={4}>
        <DropdownMenu.Item className="folio-menu-item" onSelect={move}>
          {floating ? <PanelRight size={14} /> : <ExternalLink size={14} />}
          {floating ? t('Dock panel', 'Paneel vastzetten') : t('Float panel', 'Paneel losmaken')}
        </DropdownMenu.Item>
        <DropdownMenu.Item className="folio-menu-item" onSelect={() => activePanel.api.close()}>
          <X size={14} />{t('Close panel', 'Paneel sluiten')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
}

export function DockviewWorkspace({ panels, showHistory }: { panels: PanelContents; showHistory: boolean }) {
  const t = useTranslation()
  const [api, setApi] = useState<DockviewApi | null>(null)
  const onReady = useCallback(({ api }: DockviewReadyEvent) => {
    restoreLayout(api, t, showHistory, window.matchMedia(compactWorkspace).matches)
    setApi(api)
  }, [showHistory, t])

  useEffect(() => {
    if (!api) return
    const query = window.matchMedia(compactWorkspace)
    let compact = query.matches
    const refresh = () => useWorkspace.getState().setDock(api, api.panels.map(panel => panel.id))
    refresh()
    let timer: ReturnType<typeof setTimeout> | undefined
    const layout = api.onDidLayoutChange(() => {
      clearTimeout(timer)
      timer = setTimeout(() => saveLayout(api, compact), 150)
    })
    const added = api.onDidAddPanel(refresh)
    const removed = api.onDidRemovePanel(refresh)
    const flush = () => saveLayout(api, compact)
    let restoreScroll = 0
    const resize = () => {
      if (query.matches === compact) return
      const before = document.querySelector('.document-stage')
      const scroll = { left: before?.scrollLeft ?? 0, top: before?.scrollTop ?? 0 }
      clearTimeout(timer)
      flush()
      compact = query.matches
      restoreLayout(api, t, showHistory, compact)
      refresh()
      cancelAnimationFrame(restoreScroll)
      restoreScroll = requestAnimationFrame(() => document.querySelector('.document-stage')?.scrollTo(scroll))
    }
    query.addEventListener('change', resize)
    window.addEventListener('pagehide', flush)
    return () => {
      clearTimeout(timer)
      layout.dispose()
      added.dispose()
      removed.dispose()
      cancelAnimationFrame(restoreScroll)
      query.removeEventListener('change', resize)
      window.removeEventListener('pagehide', flush)
    }
  }, [api, showHistory, t])

  useEffect(() => {
    for (const panel of api?.panels ?? []) panel.api.setTitle(panelTitle(panel.id, t))
  }, [api, t])

  return <PanelContext.Provider value={panels}>
    <DockviewReact className="folio-dock" theme={folioTheme} components={components}
      rightHeaderActionsComponent={PanelActions} onReady={onReady} />
  </PanelContext.Provider>
}
