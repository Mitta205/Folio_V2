import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { useWorkspace, type RulerGuide } from '../../store/workspace'

type RulerGeometry = { x: number; y: number; width: number; height: number }
type GuideDrag = { guide: RulerGuide; pointerId: number; grabOffset: number }
const emptyGuides: RulerGuide[] = []

const paperAt = (stage: HTMLElement, page: number) => stage.querySelector('.page-stack')?.children[page - 1]?.querySelector('.page-paper')

export function CanvasRulers({ viewport, zoom, page, pageId, documentId }: {
  viewport: RefObject<HTMLElement | null>; zoom: number; page: number; pageId: string; documentId: string
}) {
  const guides = useWorkspace(state => state.guides[documentId] ?? emptyGuides)
  const rulers = useRef<HTMLDivElement>(null)
  const drag = useRef<GuideDrag>(null)
  const [preview, setPreview] = useState<RulerGuide>()
  const [geometry, setGeometry] = useState<RulerGeometry>()
  useLayoutEffect(() => {
    const stage = viewport.current
    if (!stage) return
    const stack = stage.querySelector('.page-stack')
    const paper = paperAt(stage, page)
    if (!stack || !paper) return
    const update = () => {
      const bounds = stage.getBoundingClientRect()
      const rect = paper.getBoundingClientRect()
      setGeometry({ x: rect.left - bounds.left, y: rect.top - bounds.top, width: stage.clientWidth, height: stage.clientHeight })
    }
    let frame = 0
    const scroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update) }
    const observer = new ResizeObserver(update)
    observer.observe(stage)
    observer.observe(stack, { box: 'border-box' })
    observer.observe(paper)
    stage.addEventListener('scroll', scroll, { passive: true })
    update()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      stage.removeEventListener('scroll', scroll)
    }
  }, [documentId, page, pageId, viewport, zoom])

  const dragGuide = (event: PointerEvent, active: GuideDrag) => {
    const stage = viewport.current
    const paper = stage && paperAt(stage, page)
    if (!stage || !paper || active.guide.pageId !== pageId) return
    const bounds = stage.getBoundingClientRect()
    const { clientX: x, clientY: y } = event
    if (x < bounds.left || y < bounds.top || x >= bounds.left + stage.clientWidth || y >= bounds.top + stage.clientHeight) return
    const rect = paper.getBoundingClientRect()
    const offset = active.guide.axis === 'horizontal' ? y - rect.top : x - rect.left
    return { ...active.guide, position: (offset - active.grabOffset) / zoom }
  }
  const start = (event: PointerEvent, axis: RulerGuide['axis'], guide?: RulerGuide) => {
    if (!event.isPrimary || event.button !== 0 || !geometry || !rulers.current) return
    event.preventDefault()
    event.stopPropagation()
    const line = event.currentTarget.getBoundingClientRect()
    const grabOffset = !guide ? 0 : axis === 'horizontal'
      ? event.clientY - (line.top + line.height / 2) : event.clientX - (line.left + line.width / 2)
    drag.current = { guide: guide ?? { id: crypto.randomUUID(), pageId, axis, position: 0 }, pointerId: event.pointerId, grabOffset }
    rulers.current.setPointerCapture(event.pointerId)
  }
  const cancel = (event: PointerEvent) => {
    if (event.pointerId !== drag.current?.pointerId) return
    drag.current = null
    setPreview(undefined)
  }
  const ticks = (offset: number, length: number) => {
    const step = 10 * zoom
    const start = Math.ceil(-offset / step)
    const end = Math.floor((length - offset) / step)
    return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => {
      const tick = index + start
      return { position: offset + tick * step, value: tick * 10, major: tick % 5 === 0 }
    })
  }
  const visible = guides.filter(guide => guide.pageId === pageId && guide.id !== preview?.id)
  if (preview?.pageId === pageId) visible.push(preview)

  return <div ref={rulers} aria-hidden="true" className="folio-rulers"
    onPointerMove={event => {
      const active = drag.current
      if (active?.pointerId === event.pointerId) setPreview(dragGuide(event, active))
    }}
    onPointerUp={event => {
      const active = drag.current
      if (active?.pointerId !== event.pointerId) return
      const guide = dragGuide(event, active)
      if (guide) useWorkspace.getState().saveGuide(documentId, guide)
      cancel(event)
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel}>
    <span className="folio-ruler-unit">pt</span>
    <div className="folio-ruler-horizontal" onPointerDown={event => start(event, 'horizontal')}>{geometry && ticks(geometry.x, geometry.width).map(tick =>
      <span key={tick.value} style={{ left: tick.position }} data-major={tick.major}>{tick.major && tick.value}</span>)}</div>
    <div className="folio-ruler-vertical" onPointerDown={event => start(event, 'vertical')}>{geometry && ticks(geometry.y, geometry.height).map(tick =>
      <span key={tick.value} style={{ top: tick.position }} data-major={tick.major}>{tick.major && tick.value}</span>)}</div>
    {geometry && <div className="folio-guides" style={{ width: geometry.width, height: geometry.height }}>
      {visible.map(guide => <div key={guide.id} className="folio-guide" data-axis={guide.axis} data-preview={guide === preview}
        style={guide.axis === 'horizontal' ? { top: geometry.y + guide.position * zoom } : { left: geometry.x + guide.position * zoom }}
        onPointerDown={event => start(event, guide.axis, guide)} />)}
    </div>}
  </div>
}
