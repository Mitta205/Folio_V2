import { useTranslation } from '../../hooks/useSettings'
import { useEffect, useRef, useState } from 'react'
import { domain } from '../../../wailsjs/go/models'
import { NoteFields, noteColors } from '../rail/NotesTab'

export type OverlayTool = 'select' | 'highlight' | 'underline' | 'strike' | 'note' | 'pen' | 'marker' | 'pencil' | 'eraser'
  | 'signature' | 'image' | 'rectangle' | 'rounded' | 'ellipse' | 'triangle' | 'line' | 'arrow' | 'freehand'
export type OverlayStyle = Pick<domain.Overlay, 'color' | 'fill' | 'width' | 'opacity'>

export const annotateTools: [OverlayTool, string, string][] = [
  ['select', 'Select', 'Selecteren'], ['highlight', 'Highlight', 'Markeren'], ['underline', 'Underline', 'Onderstrepen'],
  ['strike', 'Strike', 'Doorhalen'], ['note', 'Note', 'Notitie'], ['pen', 'Pen', 'Pen'], ['marker', 'Marker', 'Markeerstift'],
  ['pencil', 'Pencil', 'Potlood'], ['eraser', 'Eraser', 'Gum'],
]
export const insertTools: [OverlayTool, string, string][] = [
  annotateTools[0], ['signature', 'Signature', 'Handtekening'], ['image', 'Image', 'Afbeelding'],
  ['rectangle', 'Rectangle', 'Rechthoek'], ['rounded', 'Rounded', 'Afgeronde rechthoek'], ['ellipse', 'Ellipse', 'Ellips'],
  ['triangle', 'Triangle', 'Driehoek'], ['line', 'Line', 'Lijn'], ['arrow', 'Arrow', 'Pijl'], ['freehand', 'Freehand', 'Vrij tekenen'],
]
export const areaShape = (kind: string) => ['rectangle', 'rounded', 'ellipse', 'triangle'].includes(kind)
export const imageKind = (kind: string) => kind === 'image' || kind === 'signature'
export const strokeKind = (kind: string) => ['pen', 'marker', 'pencil', 'freehand'].includes(kind)

export function defaultOverlayStyle(tool: OverlayTool): OverlayStyle {
  const color = tool === 'note' ? noteColors[0][1] : tool === 'marker' || tool === 'highlight' ? '#FACC15' : '#1D4ED8'
  const width = tool === 'marker' ? 12 : tool === 'pencil' ? 1 : 2
  const opacity = tool === 'pencil' ? 0.82 : tool === 'highlight' ? 0.36 : tool === 'marker' ? 0.45 : 1
  return { color, width, opacity, fill: '' }
}

function Slider({ label, value, min, max, step, preview, commit, suffix = ' pt' }: {
  label: string; value: number; min: number; max: number; step: number; suffix?: string
  preview?: (value: number) => void; commit: (value: number) => void
}) {
  const [live, setLive] = useState<number>()
  const finish = (number: number) => {
    setLive(undefined)
    if (number !== value) commit(number)
  }
  return <label>{label} <output>{live ?? value}{suffix}</output>
    <input type="range" min={min} max={max} step={step} value={live ?? value}
      onChange={event => { setLive(event.target.valueAsNumber); preview?.(event.target.valueAsNumber) }}
      onBlur={event => { if (live !== undefined) finish(event.target.valueAsNumber) }}
      onKeyUp={event => { if (live !== undefined) finish(event.currentTarget.valueAsNumber) }}
      onPointerUp={event => { if (live !== undefined) finish(event.currentTarget.valueAsNumber) }} />
  </label>
}

function ColorInput({ label, value, preview, commit }: {
  label: string; value: string; preview: (value: string) => void; commit: (value: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const onCommit = useRef(commit)
  useEffect(() => { onCommit.current = commit }, [commit])
  useEffect(() => {
    const element = input.current
    if (!element) return
    element.value = value
    // Native change fires when the color picker commits.
    const finish = () => onCommit.current(element.value)
    element.addEventListener('change', finish)
    return () => element.removeEventListener('change', finish)
  }, [value])
  return <label>{label}<input ref={input} type="color" defaultValue={value}
    onInput={event => preview(event.currentTarget.value)} /></label>
}

export function OverlayFormatPanel({ tool, style, selected, radius, setRadius, close, preview, change, remove, busy }: {
  tool: OverlayTool; style: OverlayStyle; selected?: domain.Overlay; radius: number; setRadius: (value: number) => void
  close: () => void; preview: (overlay: domain.Overlay) => void
  change: (patch: Partial<domain.Overlay>) => void; remove: () => void; busy: boolean
}) {
  const t = useTranslation()
  const kind = selected?.kind ?? tool
  const current = selected ?? style
  const updatePreview = (patch: Partial<domain.Overlay>) => {
    if (selected) preview(domain.Overlay.createFrom({ ...selected, ...patch }))
  }
  const [, en, nl] = [...annotateTools, ...insertTools].find(([id]) => id === kind) ?? [kind, kind, kind]
  const title = kind === 'select' ? t('Select an annotation to format.', 'Selecteer een annotatie om de opmaak te wijzigen.') : t(en, nl)
  const widthRange = kind === 'marker' ? [4, 28, 1] : kind === 'pencil' ? [0.5, 4, 0.5] : [0.5, 24, 0.5]
  return <aside className="folio-overlay-format" aria-label={t("Annotation format", "Annotatieopmaak")}>
    <style>{`
      .folio-overlay-format { width: clamp(204px, 22vw, 276px); min-height: 0; overflow: auto;
        background: var(--color-surface); border-inline-start: 1px solid var(--color-border-hairline); }
      .folio-overlay-format header { display: flex; align-items: center; justify-content: space-between;
        padding: 8px 12px; background: var(--color-surface-subtle); border-bottom: 1px solid var(--color-border-hairline); }
      .folio-overlay-format h2 { font: 700 13px var(--font-display); margin: 0; }
      .folio-overlay-format fieldset { display: grid; gap: 12px; margin: 0; padding: 12px; border: 0; min-width: 0; }
      .folio-overlay-format label { display: grid; grid-template-columns: 1fr auto; gap: 5px; align-items: center; }
      .folio-overlay-format input[type=range] { grid-column: 1 / -1; width: 100%; accent-color: var(--color-accent); }
      .folio-overlay-format input[type=color] { width: 38px; height: 25px; padding: 2px;
        border: 1px solid var(--color-border-hairline); background: var(--color-surface-subtle); }
      .folio-overlay-format output { font: 11px var(--font-mono); color: var(--color-ink-secondary); }
      .folio-note-colors { display: flex; gap: 6px; }
      .folio-note-colors button { width: 22px; min-height: 22px; padding: 0; border-radius: 50%; }
      .folio-note-colors button[aria-pressed=true] { outline: 2px solid var(--color-accent); outline-offset: 2px; }
    `}</style>
    <header><h2>{t("Format", "Opmaak")}</h2><button className="control icon-button" aria-label={t("Hide format inspector", "Opmaakpaneel verbergen")} onClick={close}>×</button></header>
    <fieldset disabled={busy} key={selected?.id ?? tool}>
      <strong>{title}</strong>
      {kind === 'eraser' && <Slider label={t("Eraser radius", "Gumradius")} value={radius} min={6} max={40} step={1} preview={setRadius} commit={setRadius} />}
      {selected && kind === 'note' && <NoteFields note={selected} change={change} remove={remove} />}
      {!selected && kind === 'note' && <div className="folio-note-colors" role="group" aria-label={t("New note color", "Kleur van nieuwe notitie")}>
        {noteColors.map(([en, color, nl]) => <button key={color} className="control" title={t(en, nl)} aria-label={t(en, nl)}
          aria-pressed={current.color === color} style={{ backgroundColor: color }} onClick={() => change({ color })} />)}
      </div>}
      {!['select', 'eraser', 'note'].includes(kind) && !imageKind(kind) && <>
        <ColorInput label={t("Color", "Kleur")} value={current.color} preview={color => updatePreview({ color })} commit={color => change({ color })} />
        {kind !== 'highlight' && <Slider label={t("Stroke width", "Lijnbreedte")} value={current.width}
          min={widthRange[0]} max={widthRange[1]} step={widthRange[2]} preview={width => updatePreview({ width })}
          commit={width => change({ width })} />}
        {areaShape(kind) && <><ColorInput label={t("Fill", "Vulling")} value={current.fill || current.color}
          preview={fill => updatePreview({ fill })} commit={fill => change({ fill })} />
          <button className="control" disabled={!current.fill} onClick={() => change({ fill: '' })}>{t("No fill", "Geen vulling")}</button></>}
      </>}
      {!['select', 'eraser', 'note', 'highlight', 'pencil'].includes(kind) && <Slider label={t("Opacity", "Dekking")} suffix="%"
        value={Math.round(current.opacity * 100)} min={kind === 'marker' ? 15 : 0} max={kind === 'marker' ? 85 : 100} step={1}
        preview={value => updatePreview({ opacity: value / 100 })} commit={value => change({ opacity: value / 100 })} />}
      {selected && kind !== 'note' && <button className="control" onClick={remove}>{t("Delete annotation", "Annotatie verwijderen")}</button>}
    </fieldset>
  </aside>
}
