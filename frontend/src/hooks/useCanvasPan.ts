import { useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import { canvasInset, scrollCanvas } from './canvasPosition'

export function useCanvasPan(viewport: RefObject<HTMLElement | null>, enabled: boolean, panTool: boolean) {
  const [panning, setPanning] = useState(false)
  const start = useRef<{ id: number; middle: boolean; x: number; y: number; left: number; top: number }>(null)

  const stop = (event: PointerEvent<HTMLElement>) => {
    if (start.current?.id !== event.pointerId) return
    start.current = null
    setPanning(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const preventMiddleClick = (event: MouseEvent<HTMLElement>) => {
    if (event.button === 1) event.preventDefault()
  }

  return {
    'data-pan-tool': panTool,
    'data-panning': panning,
    onMouseDownCapture: preventMiddleClick,
    onAuxClickCapture: preventMiddleClick,
    onPointerDownCapture: (event: PointerEvent<HTMLElement>) => {
      const stage = viewport.current
      if (!enabled || !stage || start.current || !event.isPrimary || !(event.target instanceof Element)) return
      const middle = event.button === 1
      const onStage = stage.contains(event.target)
      if (middle ? !onStage && !event.target.closest('.folio-guide')
        : !onStage || !panTool || event.button !== 0 || event.target.closest('button')) return
      event.preventDefault()
      event.stopPropagation()
      start.current = { id: event.pointerId, middle, x: event.clientX, y: event.clientY,
        left: stage.scrollLeft - canvasInset(stage, 'left'), top: stage.scrollTop - canvasInset(stage, 'top') }
      event.currentTarget.setPointerCapture(event.pointerId)
      setPanning(true)
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const origin = start.current
      if (origin?.id !== event.pointerId) return
      if (!(event.buttons & (origin.middle ? 4 : 1))) { stop(event); return }
      const stage = viewport.current
      if (!stage) { stop(event); return }
      const left = origin.left + origin.x - event.clientX + canvasInset(stage, 'left')
      const top = origin.top + origin.y - event.clientY + canvasInset(stage, 'top')
      if (origin.middle) scrollCanvas(stage, left, top)
      else stage.scrollTo(left, top)
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onLostPointerCapture: stop,
  }
}
