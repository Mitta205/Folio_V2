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

function elapsed(now: number, time: number) {
  const seconds = Math.max(0, Math.floor((now - time) / 1000))
  if (seconds < 5) return 'Now'
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  return `${Math.floor(seconds / 3600)}h ago`
}

export function HistoryPanel({ history, busy, undo, redo, goTo, close }: Props) {
  const [expanded, setExpanded] = useState(true)
  const [now, setNow] = useState(Date.now)
  const { entries, index } = history

  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 5000)
    return () => window.clearInterval(interval)
  }, [])

  return (
    <aside className="folio-history" aria-label="Edit history">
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
        <strong>History</strong><span>{index + 1}/{entries.length}</span>
        <button className="control icon-button" title="Undo" aria-label="Undo" disabled={busy || index === 0} onClick={undo}>↶</button>
        <button className="control icon-button" title="Redo" aria-label="Redo" disabled={busy || index === entries.length - 1} onClick={redo}>↷</button>
        <button className="control icon-button" aria-expanded={expanded} aria-label={expanded ? 'Collapse history' : 'Expand history'}
          onClick={() => setExpanded(!expanded)}>{expanded ? '⌄' : '⌃'}</button>
        <button className="control icon-button" aria-label="Close history" onClick={close}>×</button>
      </header>
      {expanded ? <>
        <ol>
          {entries.map((entry, i) => <li key={i} data-future={i > index}>
            <button className="control" disabled={busy} aria-current={i === index ? 'step' : undefined} onClick={() => goTo(i)}>
              <span>{i + 1}</span><span>{entry.label}{entry.detail && <small>{entry.detail}</small>}</span>
              <time dateTime={new Date(entry.timeMs).toISOString()}>{elapsed(now, entry.timeMs)}</time>
            </button>
          </li>)}
        </ol>
        <footer><span>Ctrl/⌘ Z · Undo</span><button className="control" disabled={busy || index === 0} onClick={() => goTo(0)}>Origin</button></footer>
      </> : <p>{entries[index].label} · Ctrl/⌘ Z</p>}
    </aside>
  )
}
