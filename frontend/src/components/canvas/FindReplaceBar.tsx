import { useTranslation } from '../../hooks/useSettings'
import { useEffect, useMemo, useRef, useState } from 'react'
import { domain } from '../../../wailsjs/go/models'

export const textKey = (block: domain.TextBlock) => `${block.pageId}/${block.id}`

export type FindMarks = { keys: Set<string>; active?: string }
type Match = { block: domain.TextBlock; at: number; length: number }
type Props = {
  focusRequest: number
  pages: domain.TextBlock[][]
  complete: boolean
  failed: boolean
  busy: boolean
  onClose: () => void
  onMarks: (marks: FindMarks) => void
  onNavigate: (key: string) => void
  onReplace: (action: 'replace' | 'replace-all', blocks: domain.TextBlock[]) => void
}

function findMatches(pages: Props['pages'], term: string, matchCase: boolean): Match[] {
  if (!term) return []
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(escaped, matchCase ? 'gu' : 'giu')
  return pages.flatMap(blocks => blocks.flatMap(block => {
    pattern.lastIndex = 0
    return Array.from(block.text.matchAll(pattern), match => ({
      block, at: match.index, length: match[0].length,
    }))
  }))
}

export function FindReplaceBar({ focusRequest, pages, complete, failed, busy, onClose, onMarks, onNavigate, onReplace }: Props) {
  const t = useTranslation()
  const search = useRef<HTMLInputElement>(null)
  const [term, setTerm] = useState('')
  const [replacement, setReplacement] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [cursor, setCursor] = useState(0)
  const matches = useMemo(() => findMatches(pages, term, matchCase), [pages, term, matchCase])
  const index = Math.min(cursor, matches.length - 1)
  const active = matches[index]
  const activeKey = active && textKey(active.block)

  useEffect(() => {
    search.current?.focus()
    search.current?.select()
  }, [focusRequest])

  useEffect(() => {
    onMarks({ keys: new Set(matches.map(match => textKey(match.block))), active: activeKey })
  }, [matches, activeKey, onMarks])

  useEffect(() => {
    if (activeKey) onNavigate(activeKey)
  }, [index, activeKey, onNavigate])

  useEffect(() => () => onMarks({ keys: new Set() }), [onMarks])

  const step = (direction: number) => {
    if (matches.length) setCursor((index + direction + matches.length) % matches.length)
  }
  const replace = (all: boolean) => {
    if (!active) return
    const groups = new Map<string, Match[]>()
    for (const match of all ? matches : [active]) {
      const key = textKey(match.block)
      const group = groups.get(key) ?? []
      group.push(match)
      groups.set(key, group)
    }
    const blocks = Array.from(groups.values(), group => {
      const { block } = group[0]
      let text = block.text
      for (const { at, length } of [...group].reverse()) {
        text = text.slice(0, at) + replacement + text.slice(at + length)
      }
      return domain.TextBlock.createFrom({ ...block, text })
    })
    onReplace(all ? 'replace-all' : 'replace', blocks)
  }

  return <section className="folio-find" aria-label={t("Find and Replace", "Zoeken en vervangen")}>
    <style>{`
      .folio-find { position: absolute; z-index: 3; inset: 12px 16px auto auto; width: min(336px, calc(100% - 32px));
        display: grid; gap: 7px; padding: 10px; background: var(--color-surface); border: 1px solid var(--color-border-hairline);
        border-radius: 9px; box-shadow: var(--shadow-panel); }
      .folio-find div { display: flex; align-items: center; gap: 4px; }
      .folio-find input { flex: 1; min-width: 0; min-height: 28px; padding: 3px 7px; font: inherit; color: var(--color-ink);
        background: var(--color-surface-subtle); border: 1px solid var(--color-border-hairline); border-radius: 5px; }
      .folio-find output { flex: 1; color: var(--color-ink-secondary); }
    `}</style>
    <div>
      <input ref={search} value={term} aria-label={t("Find text", "Tekst zoeken")} placeholder={t("Find text", "Tekst zoeken")} onChange={event => {
        setTerm(event.target.value); setCursor(0)
      }} onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); step(event.shiftKey ? -1 : 1) }
      }} />
      <button className="control" aria-label={t("Match case", "Hoofdlettergevoelig")} aria-pressed={matchCase}
        onClick={() => { setMatchCase(!matchCase); setCursor(0) }}>Aa</button>
      <button className="control icon-button" aria-label={t("Previous match", "Vorige treffer")} disabled={!active} onClick={() => step(-1)}>↑</button>
      <button className="control icon-button" aria-label={t("Next match", "Volgende treffer")} disabled={!active} onClick={() => step(1)}>↓</button>
    </div>
    <div>
      <input value={replacement} aria-label={t("Replace with", "Vervangen door")} placeholder={t("Replace with", "Vervangen door")} onChange={event => setReplacement(event.target.value)} />
      <button className="control" disabled={!active || busy} onClick={() => replace(false)}>{t("Replace", "Vervangen")}</button>
      <button className="control" disabled={!active || busy || !complete} onClick={() => replace(true)}>{t("All", "Alles")}</button>
    </div>
    <div><output aria-live="polite">
      {term && failed ? t('Some pages could not be read', 'Sommige pagina’s konden niet worden gelezen')
        : term && !complete ? t('Reading document text…', 'Documenttekst lezen…')
          : active ? t(`${index + 1} of ${matches.length}`, `${index + 1} van ${matches.length}`) : t('0 matches', '0 treffers')}
    </output><button className="control icon-button" aria-label={t("Close Find and Replace", "Zoeken en vervangen sluiten")} onClick={onClose}>×</button></div>
  </section>
}
