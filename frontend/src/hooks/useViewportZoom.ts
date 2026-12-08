import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export const minZoom = 0.4
export const maxZoom = 2.5
export const defaultZoom = 1.15
const zoomStep = 0.15

export function useViewportZoom() {
  const viewport = useRef<HTMLElement>(null)
  const [zoom, setZoom] = useState(defaultZoom)
  const currentZoom = useRef(defaultZoom)
  const anchor = useRef<{ x: number; y: number } | null>(null)

  const changeZoom = useCallback((requested: number) => {
    const next = Math.max(minZoom, Math.min(maxZoom, Math.round(requested * 100) / 100))
    if (next === currentZoom.current) return

    const stage = viewport.current
    if (stage && stage.scrollWidth > 0 && stage.scrollHeight > 0 && !anchor.current) {
      anchor.current = {
        x: (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth,
        y: (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight,
      }
    }
    currentZoom.current = next
    setZoom(next)
  }, [])

  useLayoutEffect(() => {
    const stage = viewport.current
    const center = anchor.current
    anchor.current = null
    if (!stage || !center) return
    stage.scrollLeft = center.x * stage.scrollWidth - stage.clientWidth / 2
    stage.scrollTop = center.y * stage.scrollHeight - stage.clientHeight / 2
  }, [zoom])

  const step = useCallback((direction: number) => {
    changeZoom(currentZoom.current + direction * zoomStep)
  }, [changeZoom])

  const reset = useCallback(() => changeZoom(defaultZoom), [changeZoom])

  const fitWidth = useCallback((width: number) => {
    const stage = viewport.current
    if (!stage || width <= 0) return
    const gutter = Number.parseFloat(getComputedStyle(stage).getPropertyValue('--stage-gutter'))
    const fit = (stage.clientWidth - 2 * gutter) / width
    changeZoom(Math.floor(fit * 100) / 100)
    if (anchor.current) anchor.current.x = 0.5
    else stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2
  }, [changeZoom])

  useEffect(() => {
    const stage = viewport.current
    if (!stage) return
    const wheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.deltaY === 0) return
      event.preventDefault()
      changeZoom(currentZoom.current - Math.sign(event.deltaY) * 0.1)
    }
    const keydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      if (event.key === '+' || event.key === '=') step(1)
      else if (event.key === '-') step(-1)
      else if (event.key === '0') reset()
      else return
      event.preventDefault()
    }
    stage.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', keydown)
    return () => {
      stage.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', keydown)
    }
  }, [changeZoom, reset, step])

  return { viewport, zoom, step, reset, fitWidth }
}

export function useDeviceScale() {
  const readScale = () => Math.min(2, window.devicePixelRatio || 1)
  const [scale, setScale] = useState(readScale)
  useEffect(() => {
    const update = () => setScale(readScale())
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    query.addEventListener('change', update)
    window.addEventListener('resize', update)
    return () => {
      query.removeEventListener('change', update)
      window.removeEventListener('resize', update)
    }
  }, [scale])
  return scale
}
