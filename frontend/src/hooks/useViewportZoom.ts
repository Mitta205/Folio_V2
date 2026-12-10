import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { resetCanvasInsets } from './canvasDockPosition'

export const minZoom = 0.4
export const maxZoom = 2.5
export const defaultZoom = 1.15
export function useViewportZoom(zoomStep = 0.15) {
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
  }, [changeZoom, zoomStep])

  const reset = useCallback(() => changeZoom(defaultZoom), [changeZoom])

  const centerPage = useCallback((index: number) => {
    const stage = viewport.current
    const paper = stage?.querySelector('.page-stack')?.children[index]?.querySelector('.page-paper')
    if (!stage || !paper) return
    resetCanvasInsets(stage)
    const bounds = stage.getBoundingClientRect()
    const page = paper.getBoundingClientRect()
    stage.scrollTo(
      stage.scrollLeft + page.left - bounds.left + (page.width - stage.clientWidth) / 2,
      stage.scrollTop + page.top - bounds.top + (page.height - stage.clientHeight) / 2,
    )
    stage.focus({ preventScroll: true })
  }, [])

  const fitWidth = useCallback((width: number) => {
    const stage = viewport.current
    if (!stage || width <= 0) return
    const styles = getComputedStyle(stage)
    const gutter = Number.parseFloat(styles.getPropertyValue('--stage-gutter'))
    const topInset = parseFloat(styles.getPropertyValue('--folio-dock-inset-top')) || 0
    const top = stage.scrollTop - topInset
    resetCanvasInsets(stage)
    stage.scrollTop = top
    const fit = (stage.clientWidth - 2 * gutter) / width
    changeZoom(Math.floor(fit * 100) / 100)
    if (anchor.current) anchor.current.x = 0.5
    else stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2
  }, [changeZoom])

  const wheel = useCallback((event: WheelEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.deltaY === 0) return
    event.preventDefault()
    changeZoom(currentZoom.current - Math.sign(event.deltaY) * 0.1)
  }, [changeZoom])

  const attachViewport = useCallback((stage: HTMLElement | null) => {
    viewport.current?.removeEventListener('wheel', wheel)
    viewport.current = stage
    stage?.addEventListener('wheel', wheel, { passive: false })
  }, [wheel])

  return { viewport, attachViewport, zoom, step, reset, fitWidth, changeZoom, centerPage }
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
