import { useTranslation } from '../../hooks/useSettings'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ApplyAssistantEdits, ApplyOverlays, AskAssistant, ConnectOpenRouter, DisconnectOpenRouter, OpenRouterModels, OpenRouterStatus,
} from '../../../wailsjs/go/app/App'
import { ClipboardSetText } from '../../../wailsjs/runtime/runtime'
import { domain } from '../../../wailsjs/go/models'
import type { RunDocument } from '../../hooks/useDocument'
import { errorMessage } from '../../services/bridge'
import { textKey } from '../canvas/FindReplaceBar'
import { reflowBlock } from '../canvas/TextBlockLayer'
import { defaultOverlayStyle } from './OverlayFormatPanel'

export function useOpenRouter(visible = true) {
  const [status, setStatus] = useState<domain.OpenRouterStatus>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const refresh = useCallback(() => OpenRouterStatus().then(value => {
    setStatus(value); setError('')
  }).catch(reason => setError(errorMessage(reason))), [])
  useEffect(() => { if (visible) void refresh() }, [refresh, visible])
  useEffect(() => {
    if (!status?.callbackUrl) return
    const timer = window.setInterval(() => void refresh(), 1200)
    return () => window.clearInterval(timer)
  }, [status?.callbackUrl, refresh])
  const change = async (action: typeof ConnectOpenRouter) => {
    setPending(true)
    setError('')
    try { setStatus(await action()) }
    catch (reason) { setError(errorMessage(reason)) }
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
    <AIStyles />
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
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [models, setModels] = useState<domain.AIModel[]>()
  const trigger = useRef<HTMLButtonElement>(null)
  const search = query.trim().toLowerCase()
  const matches = models?.filter(model => `${model.name} ${model.id}`.toLowerCase().includes(search)) ?? []
  const custom = query.trim()
  const useCustom = custom.includes('/') && !matches.some(model => model.id === custom)
  const close = () => { setOpen(false); trigger.current?.focus() }
  const select = (model: string) => { onChange(model); close() }
  const show = () => {
    setOpen(true); setQuery(''); setError('')
    void OpenRouterModels().then(setModels).catch(reason => setError(errorMessage(reason)))
  }
  const option = (model: domain.AIModel) => <button className="control" key={model.id} onClick={() => select(model.id)}>
    <strong>{model.name || model.id}</strong><small>{model.id}</small>
    <small>{model.contextLength.toLocaleString()} context · {modelPrice(model.inputPrice)} in / {modelPrice(model.outputPrice)} {t('out per 1M', 'uit per 1 mln')}</small>
  </button>
  return <div className="folio-ai folio-model">
    <AIStyles />
    <button ref={trigger} className="control folio-model-trigger" aria-expanded={open} disabled={disabled}
      onClick={open ? close : show}>{label} <strong>{value === recommended?.id ? recommended.name : value || t('Choose a model', 'Kies een model')}</strong></button>
    {open && <div className="folio-model-menu" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.parentElement?.contains(event.relatedTarget)) setOpen(false)
    }} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
    }}>
      <input aria-label={t("Search OpenRouter models", "OpenRouter-modellen zoeken")} placeholder={t("Search or enter provider/model", "Zoek of voer aanbieder/model in")} autoFocus maxLength={225}
        value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          const model = matches.find(item => item.id === custom)?.id ?? (useCustom ? custom : search ? matches[0]?.id : recommended?.id || matches[0]?.id)
          if (model) select(model)
        }} />
      {error && <small role="alert">{error}</small>}
      {!models && !error && <small role="status">{t("Loading models…", "Modellen laden…")}</small>}
      {!search && recommended && <button className="control" onClick={() => select(recommended.id)}>
        <strong>{recommended.name}</strong><small>{t('Recommended', 'Aanbevolen')}</small>
      </button>}
      {useCustom && <button className="control" onClick={() => select(custom)}>{t(`Use ${custom}`, `${custom} gebruiken`)}</button>}
      {!!matches.length && <div className="folio-model-options">
        {!search && <><strong>{t("Most Used", "Meest gebruikt")}</strong>{matches.slice(0, 5).map(option)}<strong>{t("All Models", "Alle modellen")}</strong></>}
        {matches.map(option)}
      </div>}
      {models && !matches.length && !useCustom && <small>{t("No models found.", "Geen modellen gevonden.")}</small>}
    </div>}
  </div>
}

function modelPrice(price: number) {
  return price < 0 ? '—' : `$${price.toLocaleString(undefined, { maximumFractionDigits: 4 })}`
}

const presets = [
  ['Summarize', 'Samenvatten', 'ask', 'Summarize the main points.'],
  ['Proofread', 'Corrigeren', 'edit', 'Correct typos, grammar, and punctuation while preserving the original meaning.'],
  ['Make Concise', 'Inkorten', 'edit', 'Make the text more concise while preserving the original meaning.'],
  ['Formal Tone', 'Formeler maken', 'edit', 'Rewrite the text in a formal tone while preserving the original meaning.'],
] as const

type Props = {
  document: domain.DocumentView; page: number; pages: domain.TextBlock[][]; selected?: domain.TextBlock
  complete: boolean; pageReady: boolean; busy: boolean; reviewer?: string; run: RunDocument
  highlight: (key: string) => void; focus: (key: string) => void
}

export function AssistantPanel(props: Props) {
  const t = useTranslation()
  const { document, page, pages, selected, complete, pageReady, busy, run, highlight, focus } = props
  const router = useOpenRouter()
  const [scope, setScope] = useState<'block' | 'page' | 'full'>(selected ? 'block' : 'page')
  const [model, setModel] = useState('')
  const [prompt, setPrompt] = useState('')
  const [mode, setMode] = useState<'edit' | 'ask'>('edit')
  const [answer, setAnswer] = useState<domain.AssistantResult>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const visible = new Map(pages.flatMap((blocks, index) => blocks.map(block => [textKey(block), { block, page: index + 1 }] as const)))
  const scoped = scope === 'full' ? [...visible.values()] : scope === 'page'
    ? [...visible.values()].filter(item => item.page === page) : selected ? [visible.get(textKey(selected))!] : []
  const ready = (scope === 'full' ? complete : scope === 'page' ? pageReady : !!selected) &&
    scoped.some(item => item.block.text.trim() !== '')
  useEffect(() => () => highlight(''), [highlight])

  const ask = async (action: 'edit' | 'ask', instruction: string) => {
    if (!instruction.trim() || !ready || pending) return
    setMode(action); setAnswer(undefined); setError(''); setNotice(''); setPending(true); highlight('')
    try {
      const request = domain.AssistantRequest.createFrom({ model: model || router.status?.defaultModel, mode: action, prompt: instruction })
      const blocks = scoped.map(item => domain.AssistantBlock.createFrom({ blockId: textKey(item.block), page: item.page, text: item.block.text }))
      setAnswer(await AskAssistant(request, blocks))
    } catch (reason) {
      setError(errorMessage(reason))
      void router.refresh()
    } finally { setPending(false) }
  }
  const dismiss = (ids: string[]) => {
    highlight('')
    setAnswer(current => current && domain.AssistantResult.createFrom({
      ...current, edits: current.edits.filter(edit => !ids.includes(edit.blockId)),
    }))
  }
  const apply = (edits: domain.EditProposal[]) => void run(async () => {
    const updates = edits.map(edit => {
      const block = visible.get(edit.blockId)?.block
      if (!block || block.text !== edit.before) throw new Error('The target text changed. Request a new proposal.')
      return domain.AssistantEdit.createFrom({
        before: edit.before, block: reflowBlock(domain.TextBlock.createFrom({ ...block, text: edit.after })),
      })
    })
    const result = await ApplyAssistantEdits(document.id, document.preview.id, updates)
    dismiss(edits.map(edit => edit.blockId))
    setNotice(edits.length === 1 ? 'Edit applied.' : `${edits.length} edits applied.`)
    return result
  })
  const pin = (summary: string) => void run(async () => {
    const sheet = document.preview.pages[page - 1]
    if (!sheet) return null
    const note = domain.Overlay.createFrom({ ...defaultOverlayStyle('note'), id: crypto.randomUUID(), kind: 'note',
      pageId: document.pageIds[page - 1], rect: { x: Math.min(24, sheet.widthPt / 2), y: Math.min(24, sheet.heightPt / 2), w: 20, h: 20 },
      text: summary, author: props.reviewer?.trim() || 'Reviewer', angle: 0, points: [], resolved: false, asset: '',
    })
    const result = await ApplyOverlays(document.id, document.preview.id, 'add', [note], [])
    setNotice(`Pinned to page ${page}.`)
    return result
  })
  const edits = answer?.edits ?? []
  if (!router.status?.source && !answer && !pending) return <div className="folio-assistant">
    <OpenRouterConnection router={router} />{error && <p role="alert">{error}</p>}
  </div>
  return <section className="folio-assistant folio-ai" aria-label={t("Document Assistant", "Documentassistent")} aria-busy={pending}>
    <AIModelPicker label="Model" value={model || router.status?.defaultModel || ''} disabled={pending} onChange={setModel} />
    <div className="folio-ai-row" role="group" aria-label={t("Target scope", "Bereik")}>
      {(['block', 'page', 'full'] as const).map((value, i) => <button className="control" key={value}
        disabled={pending || (value === 'block' && !selected)} aria-pressed={scope === value}
        onClick={() => setScope(value)}>{[t('Block', 'Tekstblok'), t(`Page ${page}`, `Pagina ${page}`), t('Full PDF', 'Hele PDF')][i]}</button>)}
    </div>
    {!ready && <small role="status">{scope === 'block' && !selected ? t('Select a text block.', 'Selecteer een tekstblok.')
      : t('Waiting for readable text in this scope.', 'Wachten op leesbare tekst in dit bereik.')}</small>}
    {ready && scoped.filter(item => item.block.text.trim() !== '').length > 160 &&
      <small>{t("This scope exceeds the request limit. The first 160 text blocks will be sent.", "Dit bereik is te groot. De eerste 160 tekstblokken worden verzonden.")}</small>}
    <div className="folio-ai-presets">{presets.map(([en, nl, action, instruction]) =>
      <button key={en} className="control" disabled={!ready || pending} onClick={() => void ask(action, instruction)}>{t(en, nl)}</button>)}</div>
    <textarea aria-label={t("Assistant prompt", "Opdracht voor de assistent")} placeholder={t("Enter an instruction or ask a question", "Geef een opdracht of stel een vraag")} maxLength={4000} rows={4}
      value={prompt} onChange={event => setPrompt(event.target.value)} onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault()
          void ask(mode, prompt)
        }
      }} />
    <div className="folio-ai-row">
      <button className="control" disabled={!ready || pending || !prompt.trim()} onClick={() => void ask('edit', prompt)}>{t("Propose Edits", "Bewerkingen voorstellen")}</button>
      <button className="control" disabled={!ready || pending || !prompt.trim()} onClick={() => void ask('ask', prompt)}>{t("Summarize / Ask", "Samenvatten of vragen")}</button>
    </div>
    {pending && <p role="status">{t("Waiting for OpenRouter…", "Wachten op OpenRouter…")}</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {answer?.summary && <article className="folio-ai-card">
      <p>{answer.summary}</p><div className="folio-ai-row">
        <button className="control" onClick={() => void ClipboardSetText(answer.summary).then(ok => {
          if (ok) setNotice('Copied.'); else setError('Could not copy the summary.')
        }).catch(reason => setError(errorMessage(reason)))}>{t("Copy", "Kopiëren")}</button>
        <button className="control" disabled={busy} onClick={() => pin(answer.summary)}>{t("Pin as Sticky Note", "Als notitie vastzetten")}</button>
      </div>
    </article>}
    {!!edits.length && <button className="control" disabled={busy || edits.some(edit => visible.get(edit.blockId)?.block.text !== edit.before)}
      onClick={() => apply(edits)}>{t(`Apply All (${edits.length})`, `Alles toepassen (${edits.length})`)}</button>}
    {edits.map(edit => {
      const target = visible.get(edit.blockId)
      const stale = target?.block.text !== edit.before
      return <article className="folio-ai-card" key={edit.blockId} onPointerEnter={() => highlight(edit.blockId)} onPointerLeave={() => highlight('')}>
        {target && <button className="control" onClick={() => focus(edit.blockId)}>{t("Page", "Pagina")} {target.page}</button>}
        <div><small>{t("Before", "Vóór")}</small><del>{edit.before}</del></div>
        <div><small>{t("After", "Na")}</small><ins>{edit.after || '(empty)'}</ins></div>
        {edit.reason && <small>{edit.reason}</small>}
        {stale && <small role="status">{t("The target text has changed.", "De geselecteerde tekst is gewijzigd.")}</small>}
        <div className="folio-ai-row"><button className="control" disabled={busy || stale} onClick={() => apply([edit])}>{t("Apply", "Toepassen")}</button>
          <button className="control" onClick={() => dismiss([edit.blockId])}>{t("Dismiss", "Afwijzen")}</button></div>
      </article>
    })}
    {answer && !answer.summary && !edits.length && !notice && <p role="status">{t("No edit proposals to review.", "Er zijn geen voorgestelde bewerkingen.")}</p>}
  </section>
}

function AIStyles() {
  return <style>{`
    .folio-ai { display: grid; gap: 8px; min-width: 0; color: var(--color-ink); overflow-wrap: anywhere; }
    .folio-assistant { padding: 10px; }
    .folio-ai p { margin: 0; }
    .folio-ai-row { display: flex; flex-wrap: wrap; gap: 4px; }
    .folio-ai-presets { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
    .folio-ai input, .folio-ai textarea { width: 100%; padding: 6px; font: inherit; color: var(--color-ink);
      background: var(--color-surface-subtle); border: 1px solid var(--color-border-hairline); border-radius: 5px; }
    .folio-ai textarea { resize: vertical; }
    .folio-ai .control { white-space: normal; }
    .folio-model-trigger, .folio-model-options .control { display: grid; text-align: left; justify-content: stretch; }
    .folio-model-menu, .folio-model-options, .folio-ai-card { display: grid; gap: 5px; }
    .folio-model-options { max-height: 238px; overflow: auto; }
    .folio-model-options > strong { padding: 3px 4px; color: var(--color-ink-secondary); }
    .folio-ai small { color: var(--color-ink-secondary); }
    .folio-ai [role="alert"], .folio-ai del { color: var(--color-danger); }
    .folio-ai-card { padding: 8px; border: 1px solid var(--color-border-hairline);
      background: var(--color-surface-subtle); border-radius: 6px; }
    .folio-ai-card p, .folio-ai-card del, .folio-ai-card ins { display: block; white-space: pre-wrap; }
    .folio-ai-card ins { color: var(--color-accent-ink); background: var(--color-accent-tint); }
  `}</style>
}
