import { useState } from 'react'
import { BotMessageSquare, Download, FileText, FolderOpen, Save } from 'lucide-react'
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
}

export function TopMenuBar({ menus, title, busy, status, open, save, rename, exportPDF, assistant }: Props) {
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
      <Button variant="ghost" onClick={open} disabled={busy}><FolderOpen /><span>{t('Open', 'Openen')}</span></Button>
      <IconButton label={t('Save draft (Ctrl+S)', 'Concept opslaan (Ctrl+S)')} onClick={save} disabled={!title || busy}><Save /></IconButton>
      <div className="flex-1" />
      <Button variant="ghost" onClick={assistant}><BotMessageSquare />{t('Assistant', 'Assistent')}</Button>
      <Button variant="primary" onClick={exportPDF} disabled={!title || busy}><Download />{t('Export PDF', 'PDF exporteren')}</Button>
    </div>
  </header>
}
