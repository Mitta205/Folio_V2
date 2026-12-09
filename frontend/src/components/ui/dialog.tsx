import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { Button } from './button'
import { useTranslation } from '../../hooks/useSettings'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  children: ReactNode
  className?: string
  busy?: boolean
}

export function StudioDialog({ open, onOpenChange, title, children, className = '', busy = false }: Props) {
  const t = useTranslation()
  return <Dialog.Root open={open} onOpenChange={value => { if (!busy) onOpenChange(value) }}>
    <Dialog.Portal>
      <Dialog.Overlay className="folio-dialog-overlay" />
      <Dialog.Content className={`folio-dialog ${className}`} aria-describedby={undefined}
        onEscapeKeyDown={event => { if (busy) event.preventDefault() }}
        onInteractOutside={event => { if (busy) event.preventDefault() }}>
        <div className="folio-dialog-heading">
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Close asChild><Button variant="ghost" size="icon" disabled={busy} aria-label={t('Close', 'Sluiten')}><X /></Button></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
