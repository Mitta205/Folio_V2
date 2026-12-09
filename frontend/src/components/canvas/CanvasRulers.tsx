import { useLayoutEffect, useState, type RefObject } from 'react'

type RulerGeometry = { x: number; y: number; width: number; height: number }

export function CanvasRulers({ viewport, zoom, page }: {
  viewport: RefObject<HTMLElement | null>; zoom: number; page: number
}) {
  const [geometry, setGeometry] = useState<RulerGeometry>()
  useLayoutEffect(() => {
    const stage = viewport.current
    if (!stage) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const bounds = stage.getBoundingClientRect()
        const paper = stage.querySelectorAll('.page-paper')[page - 1]?.getBoundingClientRect()
        if (paper) setGeometry({ x: paper.left - bounds.left, y: paper.top - bounds.top, width: bounds.width, height: bounds.height })
      })
    }
    const observer = new ResizeObserver(update)
    observer.observe(stage)
    stage.addEventListener('scroll', update, { passive: true })
    update()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      stage.removeEventListener('scroll', update)
    }
  }, [page, viewport, zoom])
  const ticks = (offset: number, length: number) => {
    const step = 10 * zoom
    const start = Math.ceil(-offset / step)
    const end = Math.floor((length - offset) / step)
    return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => {
      const tick = index + start
      return { position: offset + tick * step, value: tick * 10, major: tick % 5 === 0 }
    })
  }
  return <div aria-hidden="true" className="folio-rulers">
    <span className="folio-ruler-unit">pt</span>
    <div className="folio-ruler-horizontal">{geometry && ticks(geometry.x, geometry.width).map(tick =>
      <span key={tick.value} style={{ left: tick.position }} data-major={tick.major}>{tick.major && tick.value}</span>)}</div>
    <div className="folio-ruler-vertical">{geometry && ticks(geometry.y, geometry.height).map(tick =>
      <span key={tick.value} style={{ top: tick.position }} data-major={tick.major}>{tick.major && tick.value}</span>)}</div>
  </div>
}
