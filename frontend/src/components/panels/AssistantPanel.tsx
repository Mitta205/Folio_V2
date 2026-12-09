import { useEffect, useRef, useState } from 'react'
import { ArrowUp, BotMessageSquare, ChevronDown, Copy, MapPin, Sparkles } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { toast } from 'sonner'
import { ApplyAssistantEdits, ApplyOverlays, AskAssistant, ClipboardSetText, domain, errorMessage } from '../../services/bridge'
import { useTranslation } from '../../hooks/useSettings'
import type { RunDocument } from '../../hooks/useDocument'
import { useAssistantTurns, type AssistantMode, type AssistantTurn } from '../../store/assistant'
import { textKey } from '../canvas/FindReplaceBar'
import { reflowBlock } from '../canvas/TextBlockLayer'
import { defaultOverlayStyle } from '../inspector/OverlayFormatPanel'
import { AIModelPicker, OpenRouterConnection, useOpenRouter } from '../inspector/OpenRouterControls'
import { Button, IconButton } from '../ui/button'
import '../../styles/assistant.css'

const presets = [
  ['Summarize', 'Samenvatten', 'ask', 'Summarize the main points.'],
  ['Proofread', 'Corrigeren', 'edit', 'Correct typos, grammar, and punctuation while preserving the original meaning.'],
  ['Make concise', 'Inkorten', 'edit', 'Make the text more concise while preserving the original meaning.'],
  ['Formal tone', 'Formeler maken', 'edit', 'Rewrite the text in a formal tone while preserving the original meaning.'],
] as const

type Props = {
  document: domain.DocumentView
  page: number
  pages: domain.TextBlock[][]
  selected?: domain.TextBlock
  complete: boolean
  pageReady: boolean
  busy: boolean
  reviewer?: string
  run: RunDocument
  highlight: (key: string) => void
  focus: (key: string) => void
  scopeRequest?: { scope: 'block' | 'page' }
}

export function AssistantPanel({ document, page, pages, selected, complete, pageReady, busy, run,
  highlight, focus, reviewer, scopeRequest }: Props) {
  const t = useTranslation()
  const router = useOpenRouter()
  const thread = useAssistantTurns(document.id)
  const [scope, setScope] = useState<'block' | 'page' | 'full'>(selected ? 'block' : 'page')
  const [model, setModel] = useState('')
  const [prompt, setPrompt] = useState('')
  const [mode, setMode] = useState<AssistantMode>('ask')
  const composer = useRef<HTMLTextAreaElement>(null)
  const conversation = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)
  const pageId = document.pageIds[page - 1]
  const activeScope = scope === 'block' && !selected ? 'page' : scope
  const visible = new Map(pages.flatMap((blocks, index) => blocks.map(block => [textKey(block), { block, page: index + 1 }] as const)))
  const all = [...visible.values()]
  const scoped = (activeScope === 'full' ? all : activeScope === 'page' ? all.filter(item => item.page === page)
    : all.filter(item => selected && item.block === selected)).filter(item => item.block.text.trim() !== '')
  const ready = (activeScope === 'full' ? complete : activeScope === 'page' ? pageReady : !!selected) && scoped.length > 0
  const context = activeScope === 'block' ? t('Text block', 'Tekstblok') : activeScope === 'full' ? t('Document text', 'Documenttekst') : t('Page ', 'Pagina ') + page
  const limited = scoped.length > 160 || scoped.slice(0, 160).some(item => [...item.block.text].length > 2500)
  const isPending = thread.pending

  useEffect(() => {
    if (!scopeRequest) return
    setScope(scopeRequest.scope)
    const frame = requestAnimationFrame(() => composer.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [scopeRequest])
  useEffect(() => {
    const element = conversation.current
    if (element) element.scrollTop = element.scrollHeight
  }, [thread.turns.length, isPending])
  useEffect(() => () => highlight(''), [highlight])

  const ask = async (action: AssistantMode, instruction: string) => {
    const trimmed = instruction.trim()
    if (!trimmed || !ready || isPending || inFlight.current || !router.status?.source) return
    inFlight.current = true
    const id = crypto.randomUUID()
    thread.begin({ id, instruction: trimmed, mode: action, context, pageId, pending: true })
    setMode(action)
    setPrompt('')
    highlight('')
    try {
      const request = domain.AssistantRequest.createFrom({ model: model || router.status.defaultModel, mode: action, prompt: trimmed })
      const blocks = scoped.map(item => domain.AssistantBlock.createFrom({ blockId: textKey(item.block), page: item.page, text: item.block.text }))
      thread.update(id, { result: await AskAssistant(request, blocks), pending: false })
    } catch (reason) {
      thread.update(id, { error: errorMessage(reason), pending: false })
      void router.refresh()
    } finally { inFlight.current = false }
  }
  const dismiss = (turn: AssistantTurn, edits: domain.EditProposal[]) => {
    highlight('')
    if (!turn.result) return
    const ids = new Set(edits.map(edit => edit.blockId))
    thread.update(turn.id, { result: domain.AssistantResult.createFrom({
      ...turn.result, edits: turn.result.edits.filter(edit => !ids.has(edit.blockId)),
    }) })
  }
  const stale = (edit: domain.EditProposal) => visible.get(edit.blockId)?.block.text !== edit.before
  const apply = (turn: AssistantTurn, edits: domain.EditProposal[]) => void run(async () => {
    const updates = edits.map(edit => {
      const block = visible.get(edit.blockId)?.block
      if (!block || block.text !== edit.before) throw new Error(t('The target text changed. Request a new proposal.', 'De doeltekst is veranderd. Vraag een nieuw voorstel.'))
      return domain.AssistantEdit.createFrom({
        before: edit.before, block: reflowBlock(domain.TextBlock.createFrom({ ...block, text: edit.after })),
      })
    })
    const result = await ApplyAssistantEdits(document.id, document.preview.id, updates)
    dismiss(turn, edits)
    toast.success(t('Edits applied', 'Bewerkingen toegepast'))
    return result
  })
  const pin = (turn: AssistantTurn, summary: string) => void run(async () => {
    const index = document.pageIds.indexOf(turn.pageId ?? '')
    const sheet = document.preview.pages[index]
    if (!sheet) return null
    const note = domain.Overlay.createFrom({ ...defaultOverlayStyle('note'), id: crypto.randomUUID(), kind: 'note',
      pageId: turn.pageId, rect: { x: Math.min(24, sheet.widthPt / 2), y: Math.min(24, sheet.heightPt / 2), w: 20, h: 20 },
      text: summary, author: reviewer?.trim() || 'Reviewer', angle: 0, points: [], resolved: false, asset: '',
    })
    const result = await ApplyOverlays(document.id, document.preview.id, 'add', [note], [])
    toast.success(t('Pinned as a sticky note', 'Als plaknotitie vastgezet'))
    return result
  })

  return <section className="folio-assistant" aria-label={t('Document Assistant', 'Documentassistent')}>
    <div className="folio-assistant-conversation" ref={conversation} aria-live="polite">
      {!thread.turns.length && <div className="folio-assistant-intro">
        <BotMessageSquare size={22} />
        <h3>{t('What would you like to do?', 'Wat wil je doen?')}</h3>
        <p>{t('Ask about your PDF or review proposed edits alongside the page.', 'Stel een vraag over je PDF of beoordeel voorgestelde bewerkingen naast de pagina.')}</p>
      </div>}
      {thread.turns.map(turn => {
        const edits = turn.result?.edits ?? []
        const summary = turn.result?.summary
        return <article className="folio-turn" key={turn.id}>
          <div className="folio-turn-prompt"><small>{turn.context}</small><p>{turn.instruction}</p></div>
          {turn.pending && <p className="folio-assistant-status" role="status">{t('Waiting for OpenRouter…', 'Wachten op OpenRouter…')}</p>}
          {turn.error && <p className="folio-assistant-status" role="alert">{turn.error}</p>}
          {summary && <div className="folio-turn-answer">
            <p>{summary}</p>
            <div className="folio-turn-actions">
              <IconButton label={t('Copy answer', 'Antwoord kopiëren')} onClick={() => void ClipboardSetText(summary)
                .then(ok => { if (!ok) throw new Error(t('Copy failed', 'Kopiëren mislukt')); toast.success(t('Copied', 'Gekopieerd')) })
                .catch(reason => toast.error(errorMessage(reason)))}><Copy /></IconButton>
              <IconButton label={t('Pin as sticky note', 'Als plaknotitie vastzetten')} disabled={busy || !document.pageIds.includes(turn.pageId ?? '')}
                onClick={() => pin(turn, summary)}><MapPin /></IconButton>
            </div>
          </div>}
          {!!edits.length && <div className="folio-turn-review">
            <Button size="compact" disabled={busy || edits.some(stale)} onClick={() => apply(turn, edits)}>
              {t('Apply all', 'Alles toepassen')} ({edits.length})
            </Button>
            {edits.map(edit => <div className="folio-assistant-diff" key={edit.blockId} onPointerEnter={() => highlight(edit.blockId)} onPointerLeave={() => highlight('')}>
              {visible.has(edit.blockId) && <Button variant="ghost" size="compact" onClick={() => focus(edit.blockId)}>
                {t('Page', 'Pagina')} {visible.get(edit.blockId)?.page}
              </Button>}
              <small>{t('Before', 'Vóór')}</small><del>{edit.before}</del>
              <small>{t('After', 'Na')}</small><ins>{edit.after || t('Remove text', 'Tekst verwijderen')}</ins>
              {edit.reason && <small>{edit.reason}</small>}
              {stale(edit) && <p className="folio-assistant-status">{t('Text changed. Request a new proposal.', 'Tekst gewijzigd. Vraag een nieuw voorstel.')}</p>}
              <div className="folio-turn-actions">
                <Button size="compact" disabled={busy || stale(edit)} onClick={() => apply(turn, [edit])}>{t('Apply', 'Toepassen')}</Button>
                <Button size="compact" variant="ghost" onClick={() => dismiss(turn, [edit])}>{t('Dismiss', 'Afwijzen')}</Button>
              </div>
            </div>)}
          </div>}
          {turn.result && !summary && !edits.length && <p className="folio-assistant-status">{t('No proposals pending review.', 'Geen voorstellen meer te beoordelen.')}</p>}
        </article>
      })}
    </div>
    {!router.status?.source ? <div className="folio-assistant-composer"><OpenRouterConnection router={router} showStatus /></div>
      : <form className="folio-assistant-composer" onSubmit={event => { event.preventDefault(); void ask(mode, prompt) }}>
        <div className="folio-assistant-context">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild><Button size="compact" aria-label={t('Document scope', 'Documentbereik')}>
              {context}<ChevronDown />
            </Button></DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="folio-menu" side="top" align="start" sideOffset={4}>
                <DropdownMenu.RadioGroup value={activeScope}>
                  {(['block', 'page', 'full'] as const).map(item => <DropdownMenu.RadioItem key={item} value={item}
                    className="folio-menu-item" disabled={item === 'block' && !selected} onSelect={() => setScope(item)}>
                    {item === 'block' ? t('Text block', 'Tekstblok') : item === 'page' ? t('Page ', 'Pagina ') + page : t('Document text', 'Documenttekst')}
                  </DropdownMenu.RadioItem>)}
                </DropdownMenu.RadioGroup>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          <AIModelPicker label={t('Model', 'Model')} value={model || router.status.defaultModel} disabled={isPending} onChange={setModel} />
        </div>
        <p className="folio-assistant-status">{!ready ? t('Select a scope with readable text.', 'Kies een bereik met leesbare tekst.')
          : limited ? t('OpenRouter receives up to 160 blocks and 2,500 characters per block.', 'OpenRouter ontvangt maximaal 160 blokken en 2.500 tekens per blok.')
          : t('Text from this scope is sent to OpenRouter.', 'Tekst uit dit bereik gaat naar OpenRouter.')}</p>
        <textarea ref={composer} value={prompt} onChange={event => setPrompt(event.target.value)} maxLength={4000} rows={3}
          aria-label={t('Assistant prompt', 'Opdracht voor de assistent')}
          placeholder={mode === 'ask' ? t('Ask a question about this PDF…', 'Stel een vraag over deze PDF…') : t('Describe the edits you want…', 'Beschrijf de gewenste bewerking…')}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault()
              void ask(mode, prompt)
            }
          }} />
        <div className="folio-composer-actions">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild><IconButton label={t('Quick actions', 'Snelle acties')} disabled={!ready || isPending}><Sparkles /></IconButton></DropdownMenu.Trigger>
            <DropdownMenu.Portal><DropdownMenu.Content className="folio-menu" side="top" align="start" sideOffset={4}>
              {presets.map(([en, nl, action, instruction]) => <DropdownMenu.Item key={en} className="folio-menu-item"
                onSelect={() => void ask(action, instruction)}>{t(en, nl)}</DropdownMenu.Item>)}
            </DropdownMenu.Content></DropdownMenu.Portal>
          </DropdownMenu.Root>
          <select aria-label={t('Response type', 'Antwoordtype')} value={mode} onChange={event => setMode(event.target.value === 'ask' ? 'ask' : 'edit')}>
            <option value="ask">{t('Ask', 'Vraag stellen')}</option>
            <option value="edit">{t('Propose edits', 'Bewerking voorstellen')}</option>
          </select>
          <span className="flex-1" />
          <IconButton type="submit" variant="primary" label={t('Send', 'Verzenden')} disabled={!ready || isPending || !prompt.trim()}><ArrowUp /></IconButton>
        </div>
      </form>}
  </section>
}
