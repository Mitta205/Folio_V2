import { useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import type { domain } from '../../../wailsjs/go/models'
import { TextFormatPanel } from './TextFormatPanel'

type Props = Omit<ComponentProps<typeof TextFormatPanel>, 'block'> & {
  selected?: domain.TextBlock
  page?: domain.PageDescriptor
  blockCount: number
  busy: boolean
  onClose: () => void
  assistant: ReactNode
}

export function RightDock({ selected, page, blockCount, busy, onClose, assistant, ...format }: Props) {
  const [tab, setTab] = useState<'Format' | 'Assistant'>('Format')
  return <aside className="folio-format" aria-label="Format inspector">
    <style>{`
      .folio-format { min-height: 0; width: clamp(204px, 22vw, 276px); overflow: auto; color: var(--color-ink);
        background: var(--color-surface); border-inline-start: 1px solid var(--color-border-hairline); }
      .folio-format-head { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px;
        background: var(--color-surface-subtle); border-bottom: 1px solid var(--color-border-hairline); }
      .folio-format-head h2 { font: 700 13px var(--font-display); margin: 0; }
      .folio-format fieldset { border: 0; min-width: 0; padding: 12px; margin: 0; }
      .folio-format-fields, .folio-color-body { display: grid; gap: 12px; }
      .folio-format-fields label, .folio-color-body label { display: block; min-width: 0; color: var(--color-ink-secondary); }
      .folio-format-fields output { float: right; font: 11px var(--font-mono); }
      .folio-format-fields input, .folio-format-fields select { width: 100%; min-width: 0; font: inherit; margin: 3px 0 0;
        color: var(--color-ink); background: var(--color-surface-subtle); border: 1px solid var(--color-border-hairline); border-radius: 5px; }
      .folio-format-fields input:not([type="range"]) { padding: 4px; }
      .folio-format-fields input[type="range"] { accent-color: var(--color-accent); }
      .folio-format-size, .folio-format-buttons, .folio-color-head, .folio-color-recent { display: flex; gap: 4px; align-items: center; }
      .folio-format-size label { flex: 1; white-space: nowrap; padding-inline-end: 4px; }
      .folio-format-size input { width: 58px; margin: 0; }
      .folio-format-buttons .control { flex: 1; min-width: 0; padding-inline: 3px; }
      .folio-format .control[aria-pressed="true"] {
        color: var(--color-accent-ink); background: var(--color-accent-tint); border-color: var(--color-accent); }
      .folio-format-summary { margin: 12px; color: var(--color-ink-secondary); }
      .folio-text-geometry { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; margin: 0; font: 11px var(--font-mono); }
      .folio-text-geometry div { display: flex; justify-content: space-between; padding: 5px; background: var(--color-surface-subtle); }
      .folio-text-geometry dd { margin: 0; }
      .folio-color-head > :first-child { flex: 1; justify-content: flex-start; }
      .folio-swatch { display: inline-block; width: 18px; height: 18px; padding: 0; border-radius: 4px;
        border: 1px solid var(--color-border-hairline); }
      .folio-color-body { padding: 10px 0 0; }
      .folio-hsv-wheel { display: block; position: relative; justify-self: center; width: min(144px, 88%); aspect-ratio: 1;
        border: 1px solid var(--color-border-hairline); border-radius: 50%; touch-action: none; }
      .folio-wheel-dot { position: absolute; width: 12px; height: 12px; border: 2px solid var(--color-on-accent);
        border-radius: 50%; transform: translate(-50%, -50%); pointer-events: none; box-shadow: var(--shadow-panel); }
      .folio-rgb { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px; }
      .folio-format-fields .folio-hex-input { font: 12px var(--font-mono); }
    `}</style>
    <div className="folio-format-head"><div className="folio-format-buttons" role="group" aria-label="Inspector tab">
      {(['Format', 'Assistant'] as const).map(item => <button key={item} className="control" aria-pressed={tab === item}
        onClick={() => setTab(item)}>{item}</button>)}
    </div>
      <button className="control icon-button" aria-label="Hide format inspector" onClick={onClose}>×</button></div>
    <div hidden={tab !== 'Format'}>{selected
      ? <fieldset disabled={busy}><TextFormatPanel key={`${selected.pageId}/${selected.id}`} block={selected} {...format} /></fieldset>
      : <div className="folio-format-summary">
        {page && <p>Page {page.index + 1} · {Math.round(page.widthPt)} × {Math.round(page.heightPt)} pt<br />
          {blockCount} text {blockCount === 1 ? 'block' : 'blocks'}</p>}
        <p>Select a text block to change its format.</p>
      </div>}</div>
    <div hidden={tab !== 'Assistant'}>{assistant}</div>
  </aside>
}
