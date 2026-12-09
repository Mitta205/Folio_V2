import { Command } from 'cmdk'
import { Search } from 'lucide-react'
import { useTranslation } from '../../hooks/useSettings'
import { MenuLabel, type MenuAction } from '../ui/menu'
import { StudioDialog } from '../ui/dialog'
import type { MenuGroup } from './TopMenuBar'

type Props = {
  open: boolean
  setOpen: (open: boolean) => void
  groups: MenuGroup[]
  tools: MenuAction[]
}

export function CommandPalette({ open, setOpen, groups, tools }: Props) {
  const t = useTranslation()
  const sections = [...groups, { label: t('Tools', 'Gereedschap'), actions: tools }]
  return <StudioDialog open={open} onOpenChange={setOpen} title={t('Commands', 'Opdrachten')} className="folio-command">
    <Command loop label={t('Commands', 'Opdrachten')}>
      <div className="folio-command-search"><Search size={16} /><Command.Input autoFocus
        placeholder={t('Search actions, panels and tools…', 'Zoek acties, panelen en gereedschap…')} /></div>
      <Command.List className="folio-command-list">
        <Command.Empty>{t('No matching commands.', 'Geen passende opdrachten.')}</Command.Empty>
        {sections.map(group => <Command.Group key={group.label} heading={group.label}>
          {group.actions.map(action => <Command.Item key={action.id}
            value={action.id} keywords={[action.label, group.label]} disabled={action.disabled} className="folio-menu-item"
            onSelect={() => { setOpen(false); action.run() }}><MenuLabel action={action} /></Command.Item>)}
        </Command.Group>)}
      </Command.List>
    </Command>
  </StudioDialog>
}
