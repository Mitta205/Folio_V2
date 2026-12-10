import { useState } from 'react'
import { ChevronLeft, ChevronRight, Focus, Maximize, Minus, Plus } from 'lucide-react'
import { Popover } from 'radix-ui'
import { maxZoom, minZoom } from '../../hooks/useViewportZoom'
import { useTranslation } from '../../hooks/useSettings'
import { Button, IconButton } from '../ui/button'
import { StudioSlider } from '../ui/slider'
import { UpdateIndicator } from './UpdateIndicator'

type Props = {
  page: number
  count: number
  zoom: number
  busy: boolean
  dimensions?: string
  jump: (index: number) => void
  step: (direction: number) => void
  changeZoom: (zoom: number) => void
  fit: () => void
  center: () => void
}

export function StatusBar({ page, count, zoom, busy, dimensions, jump, step, changeZoom, fit, center }: Props) {
  const t = useTranslation()
  const [jumpOpen, setJumpOpen] = useState(false)
  const [number, setNumber] = useState('')
  const valid = Number.isInteger(Number(number)) && Number(number) >= 1 && Number(number) <= count
  return <footer className="folio-statusbar">
    <div className="folio-status-start">
      <UpdateIndicator />
      <span className="folio-status-info" role="status">{busy ? t('Working…', 'Bezig…') : dimensions}</span>
    </div>
    <div className="folio-page-nav">
      <IconButton label={t('Previous page', 'Vorige pagina')} disabled={busy || page <= 1} onClick={() => jump(page - 2)}><ChevronLeft /></IconButton>
      <Popover.Root open={jumpOpen} onOpenChange={open => { setJumpOpen(open); if (open) setNumber(String(page)) }}>
        <Popover.Trigger asChild><Button variant="ghost" size="compact" disabled={busy || !count} aria-label={t('Go to page', 'Ga naar pagina')}>
          <span className="folio-numeric">{count ? page : '–'} / {count || '–'}</span>
        </Button></Popover.Trigger>
        <Popover.Portal>
          <Popover.Content className="folio-popover" side="top" sideOffset={7}>
            <form className="flex items-center gap-2 p-1" onSubmit={event => {
              event.preventDefault()
              if (valid) { jump(Number(number) - 1); setJumpOpen(false) }
            }}>
              <input className="folio-compact-input" type="number" min={1} max={count} value={number}
                onChange={event => setNumber(event.target.value)} aria-label={t('Page number', 'Paginanummer')} />
              <Button size="compact" type="submit" disabled={!valid}>{t('Go', 'Ga')}</Button>
            </form>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <IconButton label={t('Next page', 'Volgende pagina')} disabled={busy || page >= count} onClick={() => jump(page)}><ChevronRight /></IconButton>
    </div>
    <div className="folio-zoom-nav">
      <IconButton label={t('Zoom out', 'Uitzoomen')} disabled={!count || zoom <= minZoom} onClick={() => step(-1)}><Minus /></IconButton>
      <Popover.Root>
        <Popover.Trigger asChild><Button variant="ghost" size="compact" disabled={!count} aria-label={t('Zoom settings', 'Zoominstellingen')}>
          <span className="folio-numeric">{Math.round(zoom * 100)}%</span>
        </Button></Popover.Trigger>
        <Popover.Portal>
          <Popover.Content className="folio-popover folio-zoom-popover" side="top" align="end" sideOffset={7}>
            <StudioSlider label={t('Zoom', 'Zoom')} min={minZoom * 100} max={maxZoom * 100}
              step={1} value={Math.round(zoom * 100)} onChange={value => changeZoom(value / 100)} />
            <div className="flex flex-wrap gap-1">
              {[75, 100, 115, 150, 200].map(value => <Popover.Close asChild key={value}>
                <Button size="compact" variant="ghost" onClick={() => changeZoom(value / 100)}>{value}%</Button>
              </Popover.Close>)}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <IconButton label={t('Zoom in', 'Inzoomen')} disabled={!count || zoom >= maxZoom} onClick={() => step(1)}><Plus /></IconButton>
      <IconButton label={t('Fit page width', 'Aan paginabreedte aanpassen')} disabled={!count} onClick={fit}><Maximize /></IconButton>
      <IconButton label={t('Center current page', 'Huidige pagina centreren')} disabled={!count} onClick={center}><Focus /></IconButton>
    </div>
  </footer>
}
