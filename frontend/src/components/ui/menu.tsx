import type { ReactNode } from 'react'
import { Check } from 'lucide-react'

export type MenuAction = {
  id: string
  label: string
  run: () => void
  disabled?: boolean
  checked?: boolean
  shortcut?: string
}

export function MenuLabel({ action, icon }: { action: MenuAction; icon?: ReactNode }) {
  return <>
    {icon}
    {action.checked !== undefined && <span className="folio-menu-check">{action.checked && <Check size={14} />}</span>}
    <span className="min-w-0 flex-1">{action.label}</span>
    {action.shortcut && <kbd>{action.shortcut}</kbd>}
  </>
}
