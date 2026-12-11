import { useTranslation } from '../../hooks/useSettings'
import { useFramePreview } from '../../hooks/useFramePreview'
import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { domain } from '../../services/bridge'
import { areaShape, imageKind, strokeKind } from '../inspector/OverlayFormatPanel'
import type { OverlayStyle, OverlayTool } from '../inspector/OverlayFormatPanel'
import { NoteFields } from '../panels/NotesPanel'
import { isEmbeddedImage } from '../../hooks/useEmbeddedImages'

export type OverlayAction = 'add' | 'style' | 'move' | 'resize' | 'note' | 'delete' | 'erase'
export type AssetPlacement = { kind: 'signature' | 'image'; url: string; ratio: number }
type Point = domain.PointPt
type Corner = 'nw' | 'se'
type Gesture = { start: Point; last: Point; tool: OverlayTool; item?: domain.Overlay; corner?: Corner; points: Point[]; erased: Set<string> }
type Props = {
  pageID: string; page: domain.PageDescriptor; zoom: number; overlays: domain.Overlay[]
  tool?: OverlayTool; style: OverlayStyle; radius: number; selected: string; preview?: domain.Overlay
  noteNumbers: ReadonlyMap<string, number>; author: string; placement?: AssetPlacement; busy: boolean
  select: (id: string) => void; apply: (action: OverlayAction, updates?: domain.Overlay[], removed?: string[]) => Promise<void> | undefined
  selectInserted: (id: string) => void
}

const point = (x: number, y: number) => domain.PointPt.createFrom({ x, y })
const rect = (x: number, y: number, w: number, h: number) => domain.RectPt.createFrom({ x, y, w, h })
const box = (a: Point, b: Point) => rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(1, Math.abs(a.x - b.x)), Math.max(1, Math.abs(a.y - b.y)))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const multiply = (item: domain.Overlay) => item.kind === 'highlight' || item.kind === 'marker'

export function translateOverlay(item: domain.Overlay, dx: number, dy: number) {
  const { x, y, w, h } = item.rect
  return domain.Overlay.createFrom({ ...item, rect: rect(x + dx, y + dy, w, h),
    points: (item.points ?? []).map(p => point(p.x + dx, p.y + dy)) })
}

function resize(item: domain.Overlay, corner: Corner, dx: number, dy: number, free: boolean) {
  const r = item.rect, sign = corner === 'nw' ? -1 : 1
  let w = Math.max(4, r.w + sign * dx), h = Math.max(4, r.h + sign * dy)
  if (imageKind(item.kind) && !free) {
    const scale = Math.max(4 / Math.min(r.w, r.h), Math.abs(dx / r.w) >= Math.abs(dy / r.h) ? w / r.w : h / r.h)
    w = r.w * scale
    h = r.h * scale
  }
  const x = corner === 'nw' ? r.x + r.w - w : r.x, y = corner === 'nw' ? r.y + r.h - h : r.y
  return domain.Overlay.createFrom({ ...item, rect: rect(x, y, w, h),
    points: (item.points ?? []).map(p => point(x + (p.x - r.x) * w / r.w, y + (p.y - r.y) * h / r.h)) })
}

function draft(g: Gesture, end: Point, shift: boolean, props: Props) {
  const dx = end.x - g.start.x, dy = end.y - g.start.y
  if (g.item) return g.corner ? resize(g.item, g.corner, dx, dy, shift) : translateOverlay(g.item, dx, dy)
  const kind = g.tool
  const maxX = dx < 0 ? g.start.x : props.page.widthPt - g.start.x
  const maxY = dy < 0 ? g.start.y : props.page.heightPt - g.start.y
  const side = Math.min(maxX, maxY, Math.max(Math.abs(dx), Math.abs(dy)))
  let bounds = shift && areaShape(kind)
    ? rect(g.start.x - (dx < 0 ? side : 0), g.start.y - (dy < 0 ? side : 0), Math.max(1, side), Math.max(1, side))
    : box(g.start, end)
  const points = strokeKind(kind) ? g.points : kind === 'line' || kind === 'arrow' ? [g.start, end] : []
  if (strokeKind(kind)) {
    let minX = g.start.x, minY = g.start.y, maxX = minX, maxY = minY
    for (const p of points) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y)
    }
    bounds = box(point(minX, minY), point(maxX, maxY))
  }
  if (kind === 'note') bounds = rect(g.start.x, g.start.y, 20, 20)
  if (props.placement) {
    const ratio = props.placement.ratio
    const w = Math.min(props.placement.kind === 'signature' ? 160 : 240, props.page.widthPt * 0.65, props.page.heightPt * 0.65 * ratio)
    bounds = rect(Math.min(g.start.x, props.page.widthPt - w), Math.min(g.start.y, props.page.heightPt - w / ratio), w, w / ratio)
  }
  return domain.Overlay.createFrom({ ...props.style, id: '', pageId: props.pageID, kind, rect: bounds, angle: 0,
    points, asset: props.placement?.url ?? '', text: '', author: kind === 'note' ? props.author : '', resolved: false })
}

function paint(item: domain.Overlay, number: number, erasing = false) {
  const r = item.rect, points = item.points ?? []
  if (isEmbeddedImage(item)) return <g data-overlay={item.id} data-kind={item.kind}>
    <polygon fill={erasing ? 'var(--color-danger)' : 'transparent'} fillOpacity={erasing ? 0.3 : 1}
      pointerEvents="all" points={points.map(p => `${p.x},${p.y}`).join(' ')} />
  </g>
  const vertical = item.angle % 180 !== 0
  const w = vertical ? r.h : r.w, h = vertical ? r.w : r.h
  const x = r.x + (item.angle === 90 || item.angle === 180 ? r.w : 0)
  const y = r.y + (item.angle === 180 || item.angle === 270 ? r.h : 0)
  let geometry
  if (points.length === 1) geometry = <circle cx={points[0].x} cy={points[0].y} r={item.width / 2} fill={item.color} stroke="none" />
  else if (points.length > 1) {
    const end = points[points.length - 1], start = points[0]
    const angle = Math.atan2(end.y - start.y, end.x - start.x), length = Math.max(8, item.width * 4)
    const tip = (a: number) => `${end.x + length * Math.cos(a)},${end.y + length * Math.sin(a)}`
    geometry = <><polyline points={points.map(p => `${p.x},${p.y}`).join(' ')} fill="none" />
      {item.kind === 'arrow' && <polyline points={`${tip(angle + Math.PI * .83)} ${end.x},${end.y} ${tip(angle - Math.PI * .83)}`} fill="none" />}</>
  } else if (item.kind === 'note') {
    const radius = Math.max(10, String(number).length * 4)
    geometry = <><ellipse cx={r.x} cy={r.y} rx={radius} ry={10} fill={item.color} stroke="none" />
      <text x={r.x} y={r.y} dy=".34em" textAnchor="middle" fill="var(--color-on-accent)" stroke="none"
        fontSize={9} fontWeight={700} pointerEvents="none">{number || ''}</text></>
  } else {
    const fill = item.fill || 'none'
    const shape = item.kind === 'highlight' ? <rect width={w} height={h} fill={item.color} stroke="none" />
      : item.kind === 'underline' || item.kind === 'strike' ? <line y1={item.kind === 'strike' ? h / 2 : h} x2={w} y2={item.kind === 'strike' ? h / 2 : h} />
      : imageKind(item.kind) ? <image href={item.asset} width={w} height={h} preserveAspectRatio="none" />
      : item.kind === 'triangle' ? <polygon points={`${w / 2},0 ${w},${h} 0,${h}`} fill={fill} />
      : item.kind === 'ellipse' ? <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={fill} />
      : <rect width={w} height={h} rx={item.kind === 'rounded' ? Math.min(8, w / 2, h / 2) : 0} fill={fill} />
    geometry = <g transform={`translate(${x} ${y}) rotate(${item.angle})`}>{shape}</g>
  }
  return <g data-overlay={item.id} data-kind={item.kind} stroke={item.color} strokeWidth={item.width}
    pointerEvents={areaShape(item.kind) || imageKind(item.kind) ? 'all' : undefined}
    strokeLinecap={item.kind === 'marker' ? 'square' : 'round'} strokeLinejoin="round" opacity={item.opacity}>{geometry}</g>
}

function eraserSweep(svg: SVGSVGElement, g: Gesture, end: Point, radius: number) {
  const screen = svg.getScreenCTM()
  if (!screen) return
  const steps = Math.max(1, Math.ceil(distance(g.last, end) / (radius / 2)))
  for (const geometry of svg.querySelectorAll<SVGGeometryElement>('g[data-overlay] :is(rect, ellipse, circle, line, polyline, polygon)')) {
    const group = geometry.closest<SVGGElement>('g[data-overlay]')
    if (!group || !group.dataset.overlay || group.dataset.kind === 'note' || g.erased.has(group.dataset.overlay)) continue
    const inverse = geometry.getScreenCTM()?.inverse()
    if (!inverse) continue
    const matrix = inverse.multiply(screen)
    const filled = getComputedStyle(geometry).fill !== 'none'
    for (let i = 0; i <= steps && !g.erased.has(group.dataset.overlay); i++) {
      const x = g.last.x + (end.x - g.last.x) * i / steps, y = g.last.y + (end.y - g.last.y) * i / steps
      for (let j = 0; j <= 32; j++) {
        const angle = j * Math.PI / 8, offset = j === 32 ? 0 : j < 16 ? radius : radius / 2
        const p = new DOMPoint(x + Math.cos(angle) * offset, y + Math.sin(angle) * offset).matrixTransform(matrix)
        if (geometry.isPointInStroke(p) || filled && geometry.isPointInFill(p)) {
          g.erased.add(group.dataset.overlay)
          break
        }
      }
    }
  }
}

function paintGroups(items: domain.Overlay[]) {
  const groups: { blend: boolean; items: domain.Overlay[] }[] = []
  for (const item of items) {
    const blend = multiply(item), last = groups.at(-1)
    if (!blend && last && !last.blend) last.items.push(item)
    else groups.push({ blend, items: [item] })
  }
  return groups
}

export function OverlayLayer(props: Props) {
  const t = useTranslation()
  const { tool, page, zoom, overlays, noteNumbers, selected, busy, placement, radius, select, apply } = props
  const gesture = useRef<Gesture | undefined>(undefined)
  const livePreview = useFramePreview<domain.Overlay>()
  const live = livePreview.value
  const [cursor, setCursor] = useState<Point>()
  const [erased, setErased] = useState<Set<string>>(new Set())
  const items = overlays.map(o => live?.id === o.id ? live : props.preview?.id === o.id ? props.preview : o)
  const item = tool && items.find(o => o.id === selected)
  const findPoint = (event: PointerEvent<SVGSVGElement>) => {
    const r = event.currentTarget.getBoundingClientRect()
    return point(Math.max(0, Math.min(page.widthPt, (event.clientX - r.left) / zoom)),
      Math.max(0, Math.min(page.heightPt, (event.clientY - r.top) / zoom)))
  }
  const reset = () => {
    if (!gesture.current) return
    gesture.current = undefined
    livePreview.set()
    setErased(new Set())
  }
  const down = (event: PointerEvent<SVGSVGElement>) => {
    if (!tool || busy || event.button !== 0 || !event.isPrimary) return
    const start = findPoint(event)
    const hit = event.target instanceof Element ? event.target.closest<SVGGElement>('g[data-overlay]')?.dataset.overlay : undefined
    const target = tool === 'select' ? items.find(o => o.id === hit) : undefined
    const handle = event.target instanceof Element ? event.target.getAttribute('data-handle') : ''
    const base = target ?? (tool === 'select' && (handle === 'nw' || handle === 'se') ? item || undefined : undefined)
    if (tool === 'select') select(base?.id ?? '')
    if (tool === 'select' && !base) return
    const g: Gesture = { start, last: start, item: base, corner: handle === 'nw' || handle === 'se' ? handle : undefined,
      tool, points: [start], erased: new Set() }
    gesture.current = g
    event.currentTarget.setPointerCapture(event.pointerId)
    if (tool === 'eraser') eraserSweep(event.currentTarget, g, start, radius)
    else if (!placement && !g.item) livePreview.set(draft(g, start, event.shiftKey, props))
    setErased(new Set(g.erased))
  }
  const move = (event: PointerEvent<SVGSVGElement>, finish = false) => {
    if (!event.isPrimary) return
    const g = gesture.current
    if (!g && tool !== 'eraser') return
    const end = findPoint(event)
    if (tool === 'eraser') setCursor(end)
    if (!g) return
    if (tool === 'eraser') {
      eraserSweep(event.currentTarget, g, end, radius)
      if (finish && g.erased.size) apply('erase', [], [...g.erased])
      else setErased(new Set(g.erased))
    } else {
      const lastPoint = g.points[g.points.length - 1]
      if (strokeKind(g.tool) && distance(lastPoint, end) >= 0.3 && g.points.length < 32000) g.points.push(end)
      const next = draft(g, end, event.shiftKey, props)
      if (!finish && !placement) livePreview.schedule(next)
      else if (finish && (placement || g.tool === 'note' || strokeKind(g.tool) || distance(g.start, end) >= 2)) {
        if (!g.item) {
          next.id = [...crypto.getRandomValues(new Uint32Array(4))].map(word => word.toString(16).padStart(8, '0')).join('')
        }
        gesture.current = undefined
        livePreview.set(next)
        const commit = apply(g.item ? g.corner ? 'resize' : 'move' : 'add', [next])
        void Promise.resolve(commit).finally(() => livePreview.set())
        if (!g.item) {
          if (placement || areaShape(g.tool) || g.tool === 'line' || g.tool === 'arrow' || g.tool === 'freehand') {
            props.selectInserted(next.id)
          } else if (g.tool === 'note') {
            select(next.id)
          }
        }
      }
    }
    g.last = end
    if (finish) reset()
  }
  const selection = item && item.kind !== 'note' ? item.rect : undefined
  const viewBox = `0 0 ${page.widthPt} ${page.heightPt}`
  const draw = (o: domain.Overlay) => <g key={o.id} className={erased.has(o.id) ? 'folio-erase-hit' : undefined}>
    {paint(o, noteNumbers.get(o.id) ?? 0, erased.has(o.id))}</g>
  const visible = (live && !items.some(o => o.id === live.id) ? [...items, live] : items)
    .filter(o => !isEmbeddedImage(o) || erased.has(o.id))
  return <>
    {paintGroups(visible).map(group => <svg className="folio-overlay-paint" key={group.items[0].id} viewBox={viewBox}
      style={{ mixBlendMode: group.blend ? 'multiply' : undefined }} aria-hidden="true">
      {group.items.map(draw)}
    </svg>)}
    <svg className="folio-overlay-layer" viewBox={viewBox} aria-hidden="true"
      style={{ pointerEvents: tool && !busy ? 'auto' : 'none', touchAction: 'none',
        cursor: placement || tool && tool !== 'select' ? 'crosshair' : undefined }}
      onPointerDown={down} onPointerMove={event => move(event)} onPointerUp={event => move(event, true)}
      onPointerLeave={() => setCursor(undefined)} onPointerCancel={reset} onLostPointerCapture={reset}>
      {tool && <g opacity={0}>{items.map(o => <g key={o.id}>{paint(o, noteNumbers.get(o.id) ?? 0)}</g>)}</g>}
      {item && selection && tool === 'select' && <g fill="var(--color-surface)" stroke="var(--color-accent)" strokeWidth={1 / zoom}>
        <rect x={selection.x} y={selection.y} width={selection.w} height={selection.h}
          fill="none" strokeDasharray={`${4 / zoom} ${2 / zoom}`} pointerEvents="none" />
        {(isEmbeddedImage(item) ? [] : imageKind(item.kind) ? ['nw', 'se'] : ['se']).map(handle => <rect key={handle} data-handle={handle}
          x={selection.x + (handle === 'se' ? selection.w : 0) - 4 / zoom}
          y={selection.y + (handle === 'se' ? selection.h : 0) - 4 / zoom} width={8 / zoom} height={8 / zoom}
          style={{ cursor: 'nwse-resize' }} />)}
      </g>}
      {tool === 'eraser' && cursor && <circle cx={cursor.x} cy={cursor.y} r={radius} fill="none"
        stroke="var(--color-danger)" strokeWidth={1 / zoom} strokeDasharray="3 2" pointerEvents="none" />}
    </svg>
    {item && item.kind === 'note' && <div className="folio-note-popover" style={{
      left: Math.max(4, Math.min((item.rect.x + 14) * zoom, page.widthPt * zoom - 232)),
      top: Math.max(4, Math.min(item.rect.y * zoom, page.heightPt * zoom - 188)),
    }}>
      <header><strong>{t("Note #", "Notitie #")}{noteNumbers.get(item.id)}</strong>
        <button className="control icon-button" aria-label={t("Close note", "Notitie sluiten")} onClick={() => select('')}>×</button></header>
      <fieldset disabled={busy}><NoteFields key={item.id} note={item} change={o => apply('note', [o])}
        remove={() => { apply('delete', [], [item.id]); select('') }} /></fieldset>
    </div>}
  </>
}

export function OverlayLayerStyles() {
  return <style>{`
    .folio-overlay-layer, .folio-overlay-paint { position: absolute; inset: 0; width: 100%; height: 100%; }
    .folio-overlay-paint, .folio-overlay-paint * { pointer-events: none; }
    .folio-overlay-layer g[data-overlay]:hover { cursor: inherit; }
    .folio-erase-hit :is(rect, ellipse, circle, line, polyline, polygon) { stroke: var(--color-danger); }
    .folio-erase-hit g[data-kind=highlight] rect { fill: var(--color-danger); }
    .folio-note-popover { position: absolute; z-index: 4; width: 224px; padding: 8px; border-radius: 7px;
      border: 1px solid var(--color-border-hairline); background: var(--color-surface); box-shadow: var(--shadow-panel); }
    .folio-note-popover header { display: flex; align-items: center; justify-content: space-between; }
    .folio-note-popover fieldset { border: 0; padding: 0; margin: 0; }
  `}</style>
}
