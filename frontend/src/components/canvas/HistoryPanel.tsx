import { useTranslation } from '../../hooks/useSettings'
import { useEffect, useState } from 'react'
import type { domain } from '../../../wailsjs/go/models'

type Props = {
  history: domain.HistoryState
  busy: boolean
  undo: () => void
  redo: () => void
  goTo: (index: number) => void
  close: () => void
}

const historyLabels: Record<string, string> = {
  'Opened document': 'Document geopend', 'Opened draft': 'Concept geopend', 'Renamed document': 'Document hernoemd',
  'Added text box': 'Tekstvak toegevoegd', 'Duplicated text': 'Tekst gedupliceerd', 'Edited text': 'Tekst bewerkt',
  'Styled text': 'Tekst opgemaakt', 'Moved text': 'Tekst verplaatst', 'Resized text': 'Tekstvak vergroot of verkleind',
  'Rotated text': 'Tekst gedraaid', 'Reverted text block': 'Origineel tekstblok hersteld', 'Cleared original text': 'Originele tekst gewist',
  'Deleted text': 'Tekst verwijderd', 'Replaced text': 'Tekst vervangen', 'Replaced all matches': 'Alle treffers vervangen',
  'Inserted blank page': 'Lege pagina ingevoegd', 'Rotated pages': 'Pagina’s gedraaid', 'Deleted pages': 'Pagina’s verwijderd',
  'Duplicated page': 'Pagina gedupliceerd', 'Reordered pages': 'Pagina’s opnieuw geordend',
  'Added annotation': 'Annotatie toegevoegd', 'Styled annotation': 'Annotatie opgemaakt', 'Moved annotation': 'Annotatie verplaatst',
  'Resized annotation': 'Annotatie vergroot of verkleind', 'Edited note': 'Notitie bewerkt', 'Deleted annotation': 'Annotatie verwijderd',
  'Erased annotations': 'Annotaties gewist', 'Applied AI edit': 'AI-bewerking toegepast',
}

function dutchHistoryLabel(label: string) {
  return historyLabels[label] ?? label.replace(/^Merged (\d+) pages$/, '$1 pagina’s samengevoegd')
    .replace(/^Applied (\d+) AI edits$/, '$1 AI-bewerkingen toegepast')
}

function elapsed(now: number, time: number, t: ReturnType<typeof useTranslation>) {
  const seconds = Math.max(0, Math.floor((now - time) / 1000))
  if (seconds < 5) return t('Now', 'Nu')
  if (seconds < 60) return t(`${seconds}s ago`, `${seconds}s geleden`)
  if (seconds < 3600) return t(`${Math.floor(seconds / 60)}m ago`, `${Math.floor(seconds / 60)}m geleden`)
  return t(`${Math.floor(seconds / 3600)}h ago`, `${Math.floor(seconds / 3600)}u geleden`)
}

export function HistoryPanel({ history, busy, undo, redo, goTo, close }: Props) {
  const t = useTranslation()
  const [expanded, setExpanded] = useState(true)
  const [now, setNow] = useState(Date.now)
  const { entries, index } = history

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 5000)
    return () => window.clearInterval(interval)
  }, [])

  return (
    <aside className="folio-history" aria-label={t("Edit history", "Bewerkingsgeschiedenis")}>
      <style>{`
        .folio-history { position: absolute; z-index: 1; bottom: 14px; left: 14px; width: min(268px, calc(100% - 28px));
          display: grid; gap: 7px; padding: 9px; border: 1px solid var(--color-border-hairline); border-radius: 9px;
          background: color-mix(in srgb, var(--color-surface) 94%, transparent); backdrop-filter: blur(12px);
          box-shadow: var(--shadow-panel); }
        .folio-history header, .folio-history footer { display: flex; align-items: center; gap: 4px; }
        .folio-history header strong, .folio-history footer span { margin-inline-end: auto; }
        .folio-history header span, .folio-history time, .folio-history footer span { color: var(--color-ink-secondary); font-size: 11px; }
        .folio-history ol { display: grid; gap: 4px; list-style: none; margin: 0; padding: 0 2px; overflow: auto;
          max-height: 212px; scrollbar-color: var(--scroll-thumb) transparent; }
        .folio-history li button { width: 100%; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 6px;
          justify-content: stretch; text-align: start; white-space: normal; font-size: 11px; }
        .folio-history li button span { overflow-wrap: anywhere; }
        .folio-history li button[aria-current="step"] { background: var(--color-accent-tint); color: var(--color-accent-ink); }
        .folio-history li[data-future="true"] { opacity: .62; }
        .folio-history small { display: block; font-weight: 400; color: var(--color-ink-secondary); }
        .folio-history p { margin: 0; color: var(--color-ink-secondary); }
      `}</style>
      <header>
        <strong>{t("History", "Geschiedenis")}</strong><span>{index + 1}/{entries.length}</span>
        <button className="control icon-button" title={t("Undo", "Ongedaan maken")} aria-label={t("Undo", "Ongedaan maken")} disabled={busy || index === 0} onClick={undo}>↶</button>
        <button className="control icon-button" title={t("Redo", "Opnieuw")} aria-label={t("Redo", "Opnieuw")} disabled={busy || index === entries.length - 1} onClick={redo}>↷</button>
        <button className="control icon-button" aria-expanded={expanded} aria-label={expanded
          ? t('Collapse history', 'Geschiedenis inklappen') : t('Expand history', 'Geschiedenis uitklappen')}
          onClick={() => setExpanded(!expanded)}>{expanded ? '⌄' : '⌃'}</button>
        <button className="control icon-button" aria-label={t("Close history", "Geschiedenis sluiten")} onClick={close}>×</button>
      </header>
      {expanded ? <>
        <ol>
          {entries.map((entry, i) => <li key={i} data-future={i > index}>
            <button className="control" disabled={busy} aria-current={i === index ? 'step' : undefined} onClick={() => goTo(i)}>
              <span>{i + 1}</span><span>{t(entry.label, dutchHistoryLabel(entry.label))}{entry.detail && <small>{entry.detail}</small>}</span>
              <time dateTime={new Date(entry.timeMs).toISOString()}>{elapsed(now, entry.timeMs, t)}</time>
            </button>
          </li>)}
        </ol>
        <footer><span>{t("Ctrl/⌘ Z · Undo", "Ctrl/⌘ Z · Ongedaan maken")}</span><button className="control" disabled={busy || index === 0} onClick={() => goTo(0)}>{t("Origin", "Begin")}</button></footer>
      </> : <p>{t(entries[index].label, dutchHistoryLabel(entries[index].label))} · Ctrl/⌘ Z</p>}
    </aside>
  )
}
