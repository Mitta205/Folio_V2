import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Command } from 'cmdk'
import { Popover } from 'radix-ui'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from '../../hooks/useSettings'
import { ConnectOpenRouter, DisconnectOpenRouter, OpenRouterModels, OpenRouterStatus, errorMessage, type domain } from '../../services/bridge'
import { Button } from '../ui/button'
import { PortalTarget } from '../ui/portalTarget'

export function useOpenRouter(visible = true) {
  const t = useTranslation()
  const [status, setStatus] = useState<domain.OpenRouterStatus>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const lastError = useRef('')
  const report = useCallback((message: string) => {
    if (message && message !== lastError.current) {
      toast.error(t('OpenRouter connection failed.', 'De OpenRouter-verbinding is mislukt.'), {
        description: message, id: 'openrouter-connection',
      })
    }
    lastError.current = message
  }, [t])
  const refresh = useCallback(() => OpenRouterStatus().then(value => {
    setStatus(value); setError(''); report(value.error)
  }).catch(reason => {
    const message = errorMessage(reason)
    setError(message); report(message)
  }), [report])
  useEffect(() => { if (visible) void refresh() }, [refresh, visible])
  useEffect(() => {
    if (!status?.callbackUrl) return
    const timer = window.setInterval(() => void refresh(), 1200)
    return () => window.clearInterval(timer)
  }, [status?.callbackUrl, refresh])
  const change = async (action: typeof ConnectOpenRouter) => {
    setPending(true)
    setError('')
    report('')
    try {
      const value = await action()
      setStatus(value); report(value.error)
    } catch (reason) {
      const message = errorMessage(reason)
      setError(message); report(message)
    }
    finally { setPending(false) }
  }
  return { status, error, pending, refresh, change }
}

export function OpenRouterConnection({ router, showStatus, description }: {
  router: ReturnType<typeof useOpenRouter>; showStatus?: boolean; description?: string
}) {
  const t = useTranslation()
  const { status, error, pending, change } = router
  const label = status?.source === 'oauth' ? t('Connected via Saved OAuth', 'Verbonden via opgeslagen OAuth')
    : status?.source === 'environment' ? t('Connected via Environment', 'Verbonden via de omgeving') : t('Not Connected', 'Geen verbinding')
  return <div className="folio-ai">
    {showStatus && status && <strong>{label}</strong>}
    {!status && !error && <span role="status">{t("Checking OpenRouter connection…", "OpenRouter-verbinding controleren…")}</span>}
    {!status?.source && !showStatus && <p>{description ?? t('Connect OpenRouter to ask questions and review suggested text edits.',
      'Koppel OpenRouter om vragen te stellen en voorgestelde tekstbewerkingen te bekijken.')}</p>}
    {status?.callbackUrl
      ? <><div role="status">{t("Finish authorization in your browser.", "Voltooi de autorisatie in je browser.")}</div>
        <div>{t("OAuth callback", "OAuth-retouradres")} <code>{status.callbackUrl}</code></div>
        <button className="control" disabled={pending} onClick={() => void change(DisconnectOpenRouter)}>{t("Cancel Connection", "Verbinding annuleren")}</button></>
      : status?.source === 'oauth'
        ? showStatus && <button className="control" disabled={pending} onClick={() => void change(DisconnectOpenRouter)}>{t("Disconnect Saved OAuth", "OAuth-verbinding verbreken")}</button>
        : <button className="control" disabled={pending || (!status && !error)} onClick={() => void change(ConnectOpenRouter)}>{t("Connect OpenRouter via OAuth", "OpenRouter koppelen via OAuth")}</button>}
    {(error || status?.error) && <p role="alert">{error || status?.error}</p>}
  </div>
}

export function AIModelPicker({ value, label, recommended, disabled, onChange }: {
  value: string; label: string; disabled?: boolean; onChange: (value: string) => void
  recommended?: Pick<domain.AIModel, 'id' | 'name'>
}) {
  const t = useTranslation()
  const portal = useContext(PortalTarget)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [models, setModels] = useState<domain.AIModel[]>()
  const request = useRef(0)
  const search = query.trim()
  const matches = models?.filter(model => `${model.name} ${model.id}`.toLowerCase().includes(search.toLowerCase())) ?? []
  const custom = /^[\w.-]+\/[\w.:-]+$/.test(search) && !matches.some(model => model.id === search)
  const select = (model: string) => { onChange(model); setOpen(false) }
  const toggle = (open: boolean) => {
    setOpen(open)
    if (!open) return
    const id = ++request.current
    setQuery('')
    setError('')
    void OpenRouterModels().then(value => {
      if (request.current === id) setModels(value)
    }).catch((reason: unknown) => {
      if (request.current !== id) return
      const message = errorMessage(reason)
      setError(message)
      toast.error(t('Could not load OpenRouter models.', 'De OpenRouter-modellen konden niet worden geladen.'), {
        description: message, id: 'openrouter-models',
      })
    })
  }
  const active = models?.find(model => model.id === value)
  const title = active?.name || (value === recommended?.id ? recommended.name : value) || t('Choose a model', 'Kies een model')
  return <Popover.Root open={open} onOpenChange={toggle}>
    <Popover.Trigger asChild><Button disabled={disabled} size="compact" className="folio-model-trigger" aria-label={`${label}: ${title}`}>
      <span>{title}</span><ChevronDown />
    </Button></Popover.Trigger>
    <Popover.Portal container={portal}>
      <Popover.Content className="folio-popover folio-model-popover" sideOffset={5} align="end">
        <Command shouldFilter={false} loop label={label}>
          <Command.Input value={query} onValueChange={setQuery} autoFocus maxLength={225}
            className="folio-model-search" placeholder={t('Search or enter provider/model', 'Zoek of voer aanbieder/model in')} />
          {error && <p className="folio-assistant-status" role="alert">{error}</p>}
          {!models && !error && <p className="folio-assistant-status" role="status">{t('Loading models…', 'Modellen laden…')}</p>}
          <Command.List className="folio-model-list">
            {!search && recommended && <Command.Item value={`recommended.${recommended.id}`} onSelect={() => select(recommended.id)}>
              <strong>{recommended.name}</strong><small>{t('Recommended', 'Aanbevolen')}</small>
            </Command.Item>}
            {custom && <Command.Item value={search} onSelect={() => select(search)}>
              <strong>{t(`Use ${search}`, `${search} gebruiken`)}</strong>
            </Command.Item>}
            {matches.map(model => <Command.Item key={model.id} value={model.id} onSelect={() => select(model.id)}>
              <strong>{model.name || model.id}</strong><small>{model.id}</small>
              <small>{model.contextLength.toLocaleString()} {t('context', 'context')} · {price(model.inputPrice)} / {price(model.outputPrice)} {t('per 1M in/out', 'per 1 mln in/uit')}</small>
            </Command.Item>)}
            {models && !matches.length && !custom && <Command.Empty>{t('No models found.', 'Geen modellen gevonden.')}</Command.Empty>}
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
}

function price(value: number) {
  return value < 0 ? '–' : `$${value.toLocaleString(undefined, { maximumFractionDigits: 4 })}`
}

