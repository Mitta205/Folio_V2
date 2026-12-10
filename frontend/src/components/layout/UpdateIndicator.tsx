import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronUp } from 'lucide-react'
import { Popover } from 'radix-ui'
import { toast } from 'sonner'
import { errorMessage, EventsOn, InstallUpdate, UpdateStatus } from '../../services/bridge'
import { useTranslation } from '../../hooks/useSettings'
import { Button } from '../ui/button'

export function UpdateIndicator() {
  const t = useTranslation()
  const [status, setStatus] = useState<Awaited<ReturnType<typeof UpdateStatus>>>()
  const [readError, setReadError] = useState('')
  const [installing, setInstalling] = useState(false)
  const installPending = useRef(false)
  const announced = useRef('')
  const install = useCallback(async () => {
    if (installPending.current) return
    installPending.current = true
    setInstalling(true)
    try { await InstallUpdate() }
    catch (reason) {
      installPending.current = false
      setInstalling(false)
      toast.error(t('Could not start the installer.', 'Het installatieprogramma kon niet worden gestart.'), {
        description: errorMessage(reason),
      })
    }
  }, [t])

  useEffect(() => {
    let active = true
    let request = 0
    const refresh = async () => {
      const current = ++request
      try {
        const next = await UpdateStatus()
        if (active && current === request) {
          setReadError('')
          setStatus(next)
        }
      } catch (reason) {
        if (active && current === request) setReadError(errorMessage(reason))
      }
    }
    const unsubscribe = EventsOn('updater:status', () => void refresh())
    void refresh()
    return () => { active = false; unsubscribe() }
  }, [])

  const error = readError || status?.error
  useEffect(() => {
    if (error) toast.error(t('Could not check or download updates.', 'Updates konden niet worden gecontroleerd of gedownload.'), {
      description: error, id: 'folio-update-error',
    })
  }, [error, t])
  const restart = t('Restart & Install', 'Herstarten en installeren')
  const available = status?.availableVersion
  const isReady = status?.phase === 'ready'
  useEffect(() => {
    if (!isReady || !available || announced.current === available) return
    announced.current = available
    const id = `folio-update-${available}`
    toast.success(t(`Update ${available} is ready to install.`, `Update ${available} staat klaar voor installatie.`), {
      id, duration: Infinity, action: { label: restart, onClick: () => void install() },
      cancel: { label: t('Later', 'Later'), onClick: () => toast.dismiss(id) },
    })
  }, [available, install, isReady, restart, t])

  const version = status?.version ?? '—'
  const label = t('Version and updates', 'Versie en updates')
  const messages: Record<string, string> = {
    current: t('Folio is up to date.', 'Folio is bijgewerkt.'),
    development: t('Development build. Automatic updates are disabled.', 'Ontwikkelversie. Automatische updates staan uit.'),
    unsupported: t('Automatic updates are available on Windows.', 'Automatische updates zijn beschikbaar op Windows.'),
    checking: t('Checking for updates…', 'Controleren op updates…'),
  }
  const statusText = messages[status?.phase ?? 'checking'] ?? messages.checking
  return <Popover.Root>
    <Popover.Trigger asChild>
      <Button variant="ghost" size="compact" aria-label={`${label}, ${version}`}>
        <span className="folio-numeric">{version}</span><ChevronUp />
      </Button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="folio-popover folio-update-popover" side="top" align="start" sideOffset={7} aria-label={label}>
        <strong>Folio {version}</strong>
        {error ? <p role="alert">{error}</p> : status?.phase === 'downloading' ? <>
          <label htmlFor="folio-update-progress">{t(`Downloading ${available}`, `${available} downloaden`)} · {status.percent}%</label>
          <progress id="folio-update-progress" value={status.percent} max={100} />
        </> : isReady ? <>
          <p role="status">{t(`Update ${available} is ready.`, `Update ${available} staat klaar.`)}</p>
          <Button size="compact" variant="primary" disabled={installing} onClick={() => void install()}>
            {installing ? t('Starting installer…', 'Installatieprogramma starten…') : restart}
          </Button>
        </> : <p role="status">{statusText}</p>}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}
