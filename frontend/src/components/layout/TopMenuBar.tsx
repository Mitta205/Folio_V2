import { useState, type ReactNode } from 'react'
import { BotMessageSquare, Download, FileText, FolderOpen, Save, Settings, TypeOutline } from 'lucide-react'
import { Menubar } from 'radix-ui'
import { Button, IconButton } from '../ui/button'
import { MenuLabel, type MenuAction } from '../ui/menu'
import { useTranslation } from '../../hooks/useSettings'

export type MenuGroup = { label: string; actions: MenuAction[] }

type Props = {
  menus: MenuGroup[]
  title?: string
  busy: boolean
  status?: string
  open: () => void
  save: () => void
  rename: (name: string) => void
  exportPDF: () => void
  assistant: () => void
  forge: () => void
  settings: () => void
  settingsReady: boolean
  toolSettings: ReactNode
}

export function TopMenuBar({ menus, title, busy, status, open, save, rename, exportPDF, assistant, forge, settings, settingsReady, toolSettings }: Props) {
  const t = useTranslation()
  const [name, setName] = useState('')
  const [editing, setEditing] = useState(false)
  const closeTitle = (commit: boolean) => {
    setEditing(false)
    if (commit && name.trim() && title !== name.trim()) rename(name.trim())
  }
  return <header className="folio-top">
    <div className="folio-menu-row">
      <div className="folio-wordmark"><FileText size={16} /><span>Folio</span></div>
      <Menubar.Root className="folio-menubar">
        {menus.map(menu => <Menubar.Menu key={menu.label}>
          <Menubar.Trigger className="folio-menu-trigger">{menu.label}</Menubar.Trigger>
          <Menubar.Portal>
            <Menubar.Content className="folio-menu" align="start" sideOffset={4}>
              {menu.actions.map(action => action.checked === undefined
                ? <Menubar.Item key={action.id} className="folio-menu-item" disabled={action.disabled} onSelect={action.run}>
                  <MenuLabel action={action} />
                </Menubar.Item>
                : <Menubar.CheckboxItem key={action.id} className="folio-menu-item" checked={action.checked}
                  disabled={action.disabled} onSelect={action.run}><MenuLabel action={action} /></Menubar.CheckboxItem>)}
            </Menubar.Content>
          </Menubar.Portal>
        </Menubar.Menu>)}
      </Menubar.Root>
      <Button variant="ghost" size="compact" className="folio-menu-trigger" disabled={!settingsReady} onClick={settings}>
        <Settings />{t('Settings', 'Instellingen')}
      </Button>
      <div className="folio-document-name">
        {editing && title ? <input autoFocus aria-label={t('Document name', 'Documentnaam')} value={name}
          onFocus={event => event.currentTarget.select()} onChange={event => setName(event.target.value)} onBlur={() => closeTitle(true)}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              closeTitle(event.key === 'Enter')
            }
          }} /> : <button type="button" disabled={!title || busy} title={t('Rename document', 'Document hernoemen')}
          onClick={() => { setName(title ?? ''); setEditing(true) }}>{title || t('No document', 'Geen document')}</button>}
        {status && <span role="status">{status}</span>}
      </div>
    </div>
    <div className="folio-action-row">
      <div className="folio-header-actions">
        <Button className="folio-header-button" variant="ghost" onClick={open} disabled={busy} aria-label={t('Open', 'Openen')}><FolderOpen /><span>{t('Open', 'Openen')}</span></Button>
        <IconButton className="folio-header-button folio-header-icon" label={t('Save draft (Ctrl+S)', 'Concept opslaan (Ctrl+S)')} onClick={save} disabled={!title || busy}><Save /></IconButton>
        <Button className="folio-header-button" variant="ghost" onClick={forge} disabled={busy} aria-label="Font Forge" title="Font Forge"><TypeOutline /><span>Font Forge</span></Button>
      </div>
      <div className="folio-header-settings">{toolSettings}</div>
      <div className="folio-header-actions">
        <Button className="folio-header-button" variant="ghost" onClick={assistant} aria-label={t('Assistant', 'Assistent')}><BotMessageSquare /><span>{t('Assistant', 'Assistent')}</span></Button>
        <Button variant="primary" onClick={exportPDF} disabled={!title || busy} aria-label={t('Export PDF', 'PDF exporteren')}><Download /><span>{t('Export PDF', 'PDF exporteren')}</span></Button>
      </div>
    </div>
  </header>
}
