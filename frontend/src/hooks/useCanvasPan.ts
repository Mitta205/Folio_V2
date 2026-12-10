import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'

export function useCanvasPan(enabled: boolean, panTool: boolean) {
  const [panning, setPanning] = useState(false)
  const start = useRef<{ id: number; buttons: number; x: number; y: number; left: number; top: number }>(null)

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
      if (!enabled || start.current || !event.isPrimary) return
      const middle = event.button === 1
      if (!middle && (!panTool || event.button !== 0 || (event.target instanceof Element && event.target.closest('button')))) return
      event.preventDefault()
      event.stopPropagation()
      const stage = event.currentTarget
      start.current = { id: event.pointerId, buttons: middle ? 4 : 1, x: event.clientX, y: event.clientY,
        left: stage.scrollLeft, top: stage.scrollTop }
      stage.setPointerCapture(event.pointerId)
      setPanning(true)
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const origin = start.current
      if (origin?.id !== event.pointerId) return
      if (!(event.buttons & origin.buttons)) { stop(event); return }
      event.currentTarget.scrollTo(origin.left + origin.x - event.clientX, origin.top + origin.y - event.clientY)
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onLostPointerCapture: stop,
  }
}
