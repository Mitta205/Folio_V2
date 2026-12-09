import { useState, type ComponentProps, type ReactNode } from 'react'
import { Tooltip } from 'radix-ui'
import { useHotkeys } from 'react-hotkeys-hook'
import { Toaster } from 'sonner'
import { CommandPalette } from './CommandPalette'
import { DockviewWorkspace, type PanelContents } from './DockviewWorkspace'
import { ToolRail, toolCommands } from './ToolRail'
import { TopMenuBar, type MenuGroup } from './TopMenuBar'
import { StatusBar } from './StatusBar'
import { useTranslation } from '../../hooks/useSettings'
import { UpdateToast } from './UpdateToast'
import '../../styles/workspace.css'

type Props = {
  header: Omit<ComponentProps<typeof TopMenuBar>, 'menus'>
  toolbar: ComponentProps<typeof ToolRail>
  status: ComponentProps<typeof StatusBar>
  menus: MenuGroup[]
  panels: PanelContents
  showHistory: boolean
  dragging: boolean
  modalOpen: boolean
  ready: boolean
  children?: ReactNode
}

export function AppShell({ header, toolbar, status, menus, panels, showHistory, dragging, modalOpen, ready, children }: Props) {
  const t = useTranslation()
  const [palette, setPalette] = useState(false)
  const togglePalette = () => setPalette(value => !value)
  useHotkeys('mod+k', togglePalette, {
    enabled: !modalOpen, preventDefault: true, enableOnFormTags: true, enableOnContentEditable: true,
  })
  useHotkeys('mod+o', header.open, { enabled: !modalOpen && !header.busy, preventDefault: true })
  useHotkeys('mod+s', header.save, {
    enabled: !modalOpen && !header.busy && !!header.title, preventDefault: true,
    enableOnFormTags: true, enableOnContentEditable: true,
  })
  const paletteAction = { id: 'command-palette', label: t('Commands…', 'Opdrachten…'), run: togglePalette, shortcut: 'Ctrl+K' }
  const menuBar = menus.map((group, index) => index === 1 ? { ...group, actions: [...group.actions, paletteAction] } : group)
  return <Tooltip.Provider delayDuration={450}>
    <div className="folio-shell">
      <TopMenuBar {...header} menus={menuBar} />
      <div className="folio-workspace">
        <ToolRail {...toolbar} />
        {ready ? <DockviewWorkspace panels={panels} showHistory={showHistory} />
          : <p className="empty-stage" role="status">{t('Loading Folio…', 'Folio laden…')}</p>}
      </div>
      <StatusBar {...status} />
      <CommandPalette open={palette} setOpen={setPalette} groups={menus} tools={toolCommands(toolbar.tools, toolbar.disabled)} />
      <Toaster position="bottom-right" closeButton />
      <UpdateToast />
      {children}
      {dragging && <div className="drop-overlay" aria-hidden="true"><div>{t('Drop a PDF to open', 'Sleep een PDF hierheen om te openen')}</div></div>}
    </div>
  </Tooltip.Provider>
}
