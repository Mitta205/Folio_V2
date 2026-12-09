import { useState } from 'react'
import { domain } from '../../../wailsjs/go/models'

export type NumberedNote = { overlay: domain.Overlay; page: number; number: number }
export const noteColors = [
  ['Amber', '#D97706'], ['Blue', '#1D4ED8'], ['Green', '#16A34A'], ['Red', '#DC2626'],
] as const

export function numberNotes(overlays: domain.Overlay[], pageIDs: string[]): NumberedNote[] {
  const pages = new Map(pageIDs.map((id, index) => [id, index]))
  return overlays.flatMap(overlay => {
    const page = pages.get(overlay.pageId)
    return overlay.kind === 'note' && page !== undefined ? [{ overlay, page }] : []
  }).sort((a, b) => a.page - b.page).map((note, index) => ({ ...note, number: index + 1 }))
}

export function NotesTab({ notes, open }: { notes: NumberedNote[]; open: (note: NumberedNote) => void }) {
  const [filter, setFilter] = useState<'All' | 'Open' | 'Resolved'>('All')
  const visible = notes.filter(({ overlay }) => filter === 'All' || overlay.resolved === (filter === 'Resolved'))
  return <section className="folio-notes-tab" aria-label="Notes">
    <style>{`
      .folio-notes-tab { display: grid; align-content: start; gap: 8px; overflow: auto; padding: 10px 12px; }
      .folio-notes-filters { display: flex; gap: 3px; }
      .folio-notes-filters button { flex: 1; padding-inline: 5px; }
      .folio-notes-tab .folio-note-card { display: grid; justify-items: start; text-align: start;
        gap: 4px; padding: 8px; border-inline-start-width: 3px; }
      .folio-note-card span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3;
        overflow: hidden; overflow-wrap: anywhere; white-space: pre-wrap; color: var(--color-ink-secondary); }
      .folio-note-card small, .folio-notes-tab p { color: var(--color-ink-muted); }
    `}</style>
    <div className="folio-notes-filters" role="group" aria-label="Filter notes">
      {(['All', 'Open', 'Resolved'] as const).map(value => <button key={value} className="control"
        aria-pressed={filter === value} onClick={() => setFilter(value)}>{value}</button>)}
    </div>
    {visible.map(note => <button key={note.overlay.id} className="control folio-note-card"
      style={{ borderInlineStartColor: note.overlay.color }} onClick={() => open(note)}>
      <strong>Note #{note.number} · Page {note.page + 1}</strong>
      {note.overlay.resolved && <small>✓ Resolved</small>}
      {note.overlay.text && <span>{note.overlay.text}</span>}
    </button>)}
    {!visible.length && <p>{notes.length ? 'No notes match this filter.' : 'Use Note in Annotate to add a sticky note.'}</p>}
  </section>
}

export function NoteFields({ note, change, remove }: {
  note: domain.Overlay; change: (note: domain.Overlay) => void; remove: () => void
}) {
  const [text, setText] = useState(note.text)
  const [baseline, setBaseline] = useState(note.text)
  const value = baseline === note.text ? text : note.text
  const update = (patch: Partial<domain.Overlay>) => {
    const next = domain.Overlay.createFrom({ ...note, text: value, ...patch })
    setText(next.text)
    change(next)
  }
  return <div className="folio-note-fields">
    <style>{`
      .folio-note-fields { display: grid; gap: 7px; }
      .folio-note-fields small { color: var(--color-ink-secondary); }
      .folio-note-fields textarea { width: 100%; font: inherit; resize: vertical; padding: 6px; color: var(--color-ink);
        border: 1px solid var(--color-border-hairline); border-radius: 5px; background: var(--color-surface-subtle); }
      .folio-note-actions, .folio-note-colors { display: flex; gap: 6px; }
      .folio-note-colors button { width: 22px; min-height: 22px; padding: 0; border-radius: 50%; }
      .folio-note-colors button[aria-pressed=true] { outline: 2px solid var(--color-accent); outline-offset: 2px; }
    `}</style>
    <small>{note.author}</small>
    <textarea aria-label="Note text" rows={3} maxLength={4000} value={value}
      onChange={event => { setBaseline(note.text); setText(event.target.value) }}
      onBlur={event => {
        if (event.relatedTarget instanceof Element && event.currentTarget.parentElement?.contains(event.relatedTarget)) return
        if (value !== note.text) update({})
      }} />
    <div className="folio-note-colors" role="group" aria-label="Note color">
      {noteColors.map(([label, color]) => <button key={color} type="button" className="control"
        title={label} aria-label={label} aria-pressed={note.color === color}
        style={{ backgroundColor: color }} onClick={() => update({ color })} />)}
    </div>
    <div className="folio-note-actions">
      <button className="control" onClick={() => update({ resolved: !note.resolved })}>
        {note.resolved ? 'Reopen' : 'Resolve'}
      </button>
      <button className="control" onClick={remove}>Delete</button>
    </div>
  </div>
}
