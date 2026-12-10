import { useTranslation } from '../../hooks/useSettings'
import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { domain } from '../../services/bridge'
import { textKey } from './FindReplaceBar'
import type { FindMarks } from './FindReplaceBar'

export type EditTool = 'edit' | 'add' | 'select' | 'pan'
export type TextAction = 'add' | 'duplicate' | 'edit' | 'style' | 'move' | 'resize' | 'rotate' | 'revert' | 'clear' | 'delete' | 'replace' | 'replace-all'
type Point = { x: number; y: number }
type Handle = 'left' | 'right' | 'corner'
type Gesture = { start: Point; block?: domain.TextBlock; handle?: Handle }
type Props = {
  pageID: string
  blocks: domain.TextBlock[]
  original: domain.TextBlock[]
  selected: string
  zoom: number
  tool: EditTool
  busy: boolean
  marks: FindMarks & { assistant: ReadonlySet<string> }
  colorPreview?: domain.TextBlock
  picking: boolean
  onSelect: (key: string) => void
  onApply: (action: TextAction, blocks: domain.TextBlock[]) => void
  onPick: (point: Point, commit: boolean) => void
}
const scaleRect = (rect: domain.RectPt, zoom: number) => ({
  left: rect.x * zoom, top: rect.y * zoom, width: rect.w * zoom, height: rect.h * zoom,
})
const isVertical = (block: domain.TextBlock) => block.angle % 180 !== 0
const localWidth = (block: domain.TextBlock) => isVertical(block) ? block.rect.h : block.rect.w
const localHeight = (block: domain.TextBlock) => isVertical(block) ? block.rect.w : block.rect.h
const newID = () => 'added-' + Array.from(crypto.getRandomValues(new Uint32Array(4)), word => word.toString(16).padStart(8, '0')).join('')
const bounds = (a: Point, b: Point) => domain.RectPt.createFrom({
  x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y),
})

function layerStyle(block: domain.TextBlock): CSSProperties {
  const { style } = block
  const fallback = /courier|mono/i.test(style.font) ? 'monospace' : /times|serif/i.test(style.font) ? 'serif' : 'sans-serif'
  const radius = style.opticalStroke / 2
  // Offset the same glyph silhouette to avoid gaps between the fill and native stroke.
  const textShadow = radius > 0 ? Array.from({ length: 8 }, (_, index) => {
    const angle = index * Math.PI / 4
    return `${Math.cos(angle) * radius}px ${Math.sin(angle) * radius}px currentColor`
  }).join(', ') : undefined
  return {
    fontFamily: `"${style.font.replace(/["\\]/g, '')}", ${fallback}`,
    fontSize: `${style.fontSize}px`, lineHeight: style.lineHeight, fontWeight: style.bold ? 700 : 400,
    fontStyle: style.italic ? 'italic' : 'normal', textAlign: style.alignment as CSSProperties['textAlign'],
    letterSpacing: `${style.letterSpacing}px`, color: style.ink,
    textShadow, textRendering: 'geometricPrecision',
    textDecoration: [style.underline && 'underline', style.strike && 'line-through'].filter(Boolean).join(' '),
    whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
  }
}

export function reflowBlock(block: domain.TextBlock, minimumHeight = 0) {
  if (!block.text) return block
  const measure = document.createElement('div')
  Object.assign(measure.style, layerStyle(block), { position: 'fixed', visibility: 'hidden', width: `${localWidth(block)}px` })
  measure.textContent = block.text.endsWith('\n') ? block.text + '\u200b' : block.text
  document.body.append(measure)
  const extent = Math.max(minimumHeight, measure.getBoundingClientRect().height, block.isOriginal ? 1 : 32)
  measure.remove()
  return domain.TextBlock.createFrom({
    ...block, rect: isVertical(block) ? { ...block.rect, w: extent } : { ...block.rect, h: extent },
  })
}

function moveBlock(gesture: Gesture, end: Point) {
  const block = gesture.block!
  const dx = end.x - gesture.start.x, dy = end.y - gesture.start.y
  const offset = (block.angle === 90 ? dy : block.angle === 180 ? -dx : block.angle === 270 ? -dy : dx)
  const direction = gesture.handle === 'left' ? -1 : 1
  const width = Math.max(20, localWidth(block) + direction * offset)
  const delta = width - localWidth(block)
  const rect = !gesture.handle ? { ...block.rect, x: block.rect.x + dx, y: block.rect.y + dy }
    : isVertical(block) ? { ...block.rect, h: width, y: block.rect.y - (direction === (block.angle === 90 ? -1 : 1) ? delta : 0) }
      : { ...block.rect, w: width, x: block.rect.x - (direction === (block.angle === 0 ? -1 : 1) ? delta : 0) }
  return domain.TextBlock.createFrom({ ...block, rect, isModified: true })
}

function createText(pageID: string, rect: domain.RectPt) {
  return domain.TextBlock.createFrom({ id: newID(), pageId: pageID, text: '', rect, angle: 0,
    style: { font: 'Helvetica', fontSize: 14, lineHeight: 1.15, alignment: 'left', ink: '#000000',
      bold: false, italic: false, underline: false, strike: false, letterSpacing: 0, opticalStroke: 0 },
    isOriginal: false, isModified: true, originalLineRects: [], background: '', backgroundMode: 'none', backgroundCustom: '',
  })
}

function masks(block: domain.TextBlock, base: domain.TextBlock | undefined) {
  if (!block.isModified || (block.backgroundMode === 'none' && (!block.isOriginal || block.text))) return []
  const original = block.originalLineRects ?? []
  const source = original.map(rect => ({ x: rect.x - 1.5, y: rect.y - 1.5, w: rect.w + 3, h: rect.h + 3 }))
  if (block.isOriginal && base && (block.rect.x !== base.rect.x || block.rect.y !== base.rect.y ||
    block.angle !== base.angle || localWidth(block) > localWidth(base) + 0.1)) return [...source, block.rect]
  return block.isOriginal ? source : [block.rect]
}

const angleTransform = (block: domain.TextBlock, zoom: number) => {
  const x = block.angle === 90 || block.angle === 180 ? block.rect.w * zoom : 0
  const y = block.angle === 270 || block.angle === 180 ? block.rect.h * zoom : 0
  return `translate(${x}px, ${y}px) rotate(${block.angle}deg) scale(${zoom})`
}

export function TextBlockLayer({ pageID, blocks, original, selected, zoom, tool, busy, marks, picking, colorPreview,
  onSelect, onApply, onPick }: Props) {
  const t = useTranslation()
  const layer = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const skipClick = useRef(false)
  const pickAt = useRef(0)
  const [draft, setDraft] = useState<{ block: domain.TextBlock; added: boolean }>()
  const [dragged, setDragged] = useState<domain.TextBlock>()
  const [box, setBox] = useState<domain.RectPt>()
  const [laidOut, setLaidOut] = useState(blocks)
  const editable = tool === 'edit' || tool === 'select'
  const key = draft && textKey(draft.block)
  const position = (event: { clientX: number; clientY: number }) => {
    const r = layer.current!.getBoundingClientRect()
    return { x: (event.clientX - r.left) / zoom, y: (event.clientY - r.top) / zoom }
  }
  const startEdit = (block: domain.TextBlock, added = false) => {
    onSelect(textKey(block))
    setDraft({ block: reflowBlock(domain.TextBlock.createFrom({ ...block, isModified: true }), localHeight(block)), added })
  }
  const finishEdit = () => {
    if (!draft) return
    const { block, added } = draft
    setDraft(undefined)
    if (added || blocks.find(item => textKey(item) === textKey(block))?.text !== block.text) {
      onApply(added ? 'add' : 'edit', [reflowBlock(block)])
    }
  }
  useLayoutEffect(() => { if (key) input.current?.focus() }, [key])
  useLayoutEffect(() => {
    setLaidOut(blocks.map(block => block.isModified ? reflowBlock(block, localHeight(block)) : block))
  }, [blocks])
  const reset = () => { gesture.current = null; setBox(undefined); setDragged(undefined) }
  const startDrag = (event: PointerEvent, block?: domain.TextBlock, handle?: Handle) => {
    if (busy || picking || event.button !== 0 || event.target === input.current) return
    event.stopPropagation()
    if (draft) { finishEdit(); if (block) onSelect(textKey(block)); return }
    skipClick.current = false
    event.currentTarget.setPointerCapture(event.pointerId)
    if (block) onSelect(textKey(block))
    gesture.current = { start: position(event), block, handle }
  }
  const track = (event: PointerEvent) => {
    if (picking && performance.now() - pickAt.current > 100) {
      pickAt.current = performance.now()
      onPick(position(event), false)
    }
    const current = gesture.current
    if (!current) return
    const end = position(event)
    if (Math.hypot(end.x - current.start.x, end.y - current.start.y) * zoom < 3 && !skipClick.current) return
    skipClick.current = true
    if (current.block) {
      const next = moveBlock(current, end)
      setDragged(current.handle ? reflowBlock(next) : next)
    } else setBox(bounds(current.start, end))
  }
  const endDrag = (event: PointerEvent) => {
    const current = gesture.current
    if (!current) return
    const end = position(event)
    reset()
    if (current.block) {
      if (skipClick.current) onApply(current.handle ? 'resize' : 'move', [current.handle
        ? reflowBlock(moveBlock(current, end)) : moveBlock(current, end)])
      return
    }
    const paper = layer.current!.getBoundingClientRect()
    const rect = skipClick.current ? bounds(current.start, end) : domain.RectPt.createFrom({
      x: Math.max(0, Math.min(end.x, paper.width / zoom - 220)), y: Math.max(0, Math.min(end.y, paper.height / zoom - 32)), w: 220, h: 32,
    })
    startEdit(createText(pageID, domain.RectPt.createFrom({ ...rect, w: Math.max(20, rect.w), h: Math.max(32, rect.h) })), true)
  }
  const visible = draft?.added ? [...laidOut, draft.block] : laidOut
  const actual = (block: domain.TextBlock) => {
    const id = textKey(block)
    const override = [draft?.block, dragged, colorPreview].find(candidate => candidate && textKey(candidate) === id)
    return override ?? block
  }
  return <div ref={layer} className="folio-text-layer" data-tool={picking ? 'pick' : tool}
    onPointerDown={event => {
      if (picking || busy || event.target !== event.currentTarget) return
      if (tool === 'add') startDrag(event)
      else if (editable) { finishEdit(); onSelect('') }
    }}
    onPointerMove={track} onPointerUp={endDrag} onPointerCancel={reset}
    onClick={event => { if (picking && !busy) onPick(position(event), true) }}>
    <div className="folio-text-masks" aria-hidden="true">
      {visible.flatMap(item => {
        const block = actual(item)
        if (!block.isModified) return []
        const base = original.find(candidate => candidate.id === block.id)
        const fill = block.backgroundMode === 'custom' ? block.backgroundCustom : block.background || 'var(--color-paper)'
        return masks(block, base).map((rect, i) => <span key={`${block.id}-${i}`}
          style={{ ...scaleRect(domain.RectPt.createFrom(rect), zoom), background: fill }} />)
      })}
    </div>
    {box && <div className="folio-text-box-preview" style={scaleRect(box, zoom)} />}
    {visible.map(item => {
      const block = actual(item), id = textKey(block), editing = id === key
      const isSelected = editable && !picking && id === selected
      const active = marks.active === id, hit = marks.keys.has(id)
      const shown = block.isModified && (block.text || editing)
      return <div key={id} className="folio-text-block" data-assistant-review={marks.assistant.has(id) || undefined} style={scaleRect(block.rect, zoom)}
        data-text-key={id} data-selected={isSelected} data-match={active ? 'active' : hit ? 'yes' : undefined}
        tabIndex={editable && !picking && !editing ? 0 : undefined} aria-label={editing ? undefined : block.text || t('Empty text block', 'Leeg tekstblok')}
        role={editable && !picking && !editing ? 'button' : undefined}
        onFocus={() => { if (editable && !picking) onSelect(id) }}
        onKeyDown={event => { if (!editing && event.key === 'Enter' && editable && !busy) startEdit(item) }}
        onPointerDown={event => { if (editable) startDrag(event, item) }}
        onDoubleClick={() => { if (editable && !picking && !busy && !skipClick.current) startEdit(item) }}>
        <div className="folio-text-content" data-vertical={isVertical(block)} style={{
          width: localWidth(block), height: localHeight(block), transform: angleTransform(block, zoom),
          '--folio-text-handle-size': `${9 / zoom}px`,
        } as CSSProperties}>
          {editing ? <textarea ref={input} aria-label={t("Edit text on page", "Tekst op de pagina bewerken")} value={block.text} style={layerStyle(block)}
            onChange={event => setDraft({ ...draft!, block: reflowBlock(domain.TextBlock.createFrom({ ...block, text: event.target.value })) })}
            onBlur={finishEdit} onKeyDown={event => {
              if (event.key === 'Escape' && !picking) { event.preventDefault(); finishEdit() }
            }} /> : shown ? <div style={layerStyle(block)}>{block.text}</div> : null}
          {isSelected && !editing && ([['left', 'links'], ['right', 'rechts'], ['corner', 'hoek']] as const).map(([handle, nl]) =>
            <button type="button" className="folio-text-handle" key={handle} data-handle={handle} aria-label={t(`Resize text ${handle}`, `Tekstblok vergroten of verkleinen (${nl})`)}
              onPointerDown={event => startDrag(event, item, handle)} />)}
        </div>
        {isSelected && !editing && !dragged && <div className="folio-text-actions" onPointerDown={event => event.stopPropagation()}
          data-below={block.rect.y * zoom < 35}>
          <button className="control" disabled={busy} onClick={() => startEdit(item)}>{t("Edit text", "Tekst bewerken")}</button>
          {item.isOriginal && item.isModified && <button className="control" disabled={busy} onClick={() => onApply('revert', [item])}>{t("Revert to Original", "Origineel herstellen")}</button>}
          <button className="control" disabled={busy} onClick={() => {
            const copy = domain.TextBlock.createFrom({ ...item, id: newID(), isOriginal: false, originalLineRects: [],
              rect: { ...item.rect, x: item.rect.x + 12, y: item.rect.y + 12 } })
            onSelect(textKey(copy)); onApply('duplicate', [copy])
          }}>{t("Duplicate", "Dupliceren")}</button>
          <button className="control" disabled={busy} onClick={() => onApply(item.isOriginal ? 'clear' : 'delete', [item])}>
            {item.isOriginal ? t('Clear', 'Wissen') : t('Delete', 'Verwijderen')}</button>
        </div>}
      </div>
    })}
  </div>
}
export function TextLayerStyles() {
  return <style>{`
    .folio-text-layer { position: absolute; inset: 0; touch-action: none; }
    .folio-text-layer[data-tool="pan"] { pointer-events: none; }
    .folio-text-layer[data-tool="add"], .folio-text-layer[data-tool="pick"] { cursor: crosshair; }
    .folio-text-masks { position: absolute; inset: 0; overflow: clip; pointer-events: none; }
    .folio-text-masks span, .folio-text-box-preview, .folio-text-block { position: absolute; }
    .folio-text-box-preview { border: 1px solid var(--color-accent); background: var(--color-accent-tint); pointer-events: none; }
    .folio-text-layer[data-tool="add"] .folio-text-block:not(:has(textarea)),
    .folio-text-layer[data-tool="pick"] .folio-text-block { pointer-events: none; }
    .folio-text-block { cursor: move; }
    .folio-text-block[data-match="yes"] { outline: 2px solid var(--color-find-match); }
    .folio-text-block[data-match="active"], .folio-text-block[data-selected="true"],
    [data-text-hover="true"] .folio-text-layer:is([data-tool="edit"], [data-tool="select"]) .folio-text-block:hover { outline: 1px solid var(--color-accent); }
    .folio-text-block[data-selected="true"] { z-index: 1; }
    .folio-text-content { position: absolute; top: 0; left: 0; transform-origin: top left; pointer-events: none; }
    .folio-text-content textarea { display: block; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; resize: none; overflow: hidden;
      background: transparent; outline: 1px solid var(--color-accent); pointer-events: auto; }
    .folio-text-handle { position: absolute; width: var(--folio-text-handle-size); height: var(--folio-text-handle-size);
      padding: 0; border: 1px solid var(--color-accent);
      border-radius: 2px; background: var(--color-surface); pointer-events: auto; cursor: ew-resize; }
    .folio-text-handle[data-handle="left"] { left: 0; top: 50%; transform: translate(-50%, -50%); }
    .folio-text-handle[data-handle="right"] { right: 0; top: 50%; transform: translate(50%, -50%); }
    .folio-text-handle[data-handle="corner"] { right: 0; bottom: 0; transform: translate(50%, 50%); cursor: nwse-resize; }
    .folio-text-content[data-vertical="true"] .folio-text-handle:not([data-handle="corner"]) { cursor: ns-resize; }
    .folio-text-actions { display: flex; gap: 3px; position: absolute; bottom: calc(100% + 6px); left: 0; width: max-content;
      max-width: 75vw; flex-wrap: wrap; background: var(--color-surface); box-shadow: var(--shadow-panel); padding: 4px;
      border: 1px solid var(--color-border-hairline); border-radius: 6px; cursor: default; }
    .folio-text-actions[data-below="true"] { top: calc(100% + 6px); bottom: auto; }
  `}</style>
}
