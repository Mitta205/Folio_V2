import { useTranslation } from '../../hooks/useSettings'
import { useLayoutEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import type { domain } from '../../services/bridge'
import { useDeviceScale } from '../../hooks/useViewportZoom'
import { PageSheet } from './PageSheet'

type Props = {
  doc: domain.StudioDocument | null
  viewport: RefObject<HTMLElement | null>
  attachViewport?: (element: HTMLElement | null) => void
  zoom: number
  busy: boolean
  onPageChange: (page: number) => void
  pan: boolean
  renderText: (index: number) => ReactNode
}

function visiblePage(pages: HTMLCollection, center: number) {
  let first = 0
  let last = pages.length - 1
  while (first < last) {
    const middle = Math.floor((first + last) / 2)
    if (pages[middle].getBoundingClientRect().bottom < center) first = middle + 1
    else last = middle
  }
  return first + 1
}

export function DocumentStage({ doc, viewport, attachViewport, zoom, busy, onPageChange, pan, renderText }: Props) {
  const t = useTranslation()
  const pages = useRef<HTMLDivElement>(null)
  const dpr = useDeviceScale()
  const documentId = doc?.id
  const panStart = useRef<{ x: number; y: number; left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const stage = viewport.current
    const list = pages.current
    if (!stage || !list || !documentId) return
    stage.scrollTop = 0
    stage.scrollLeft = 0
    const update = () => {
      if (!stage.clientWidth || !stage.clientHeight || !list.children.length) return
      const center = stage.getBoundingClientRect().top + stage.clientHeight / 2
      onPageChange(visiblePage(list.children, center))
    }

    const observer = new ResizeObserver(update)
    observer.observe(stage)
    observer.observe(list)
    stage.addEventListener('scroll', update, { passive: true })
    update()
    return () => {
      observer.disconnect()
      stage.removeEventListener('scroll', update)
    }
  }, [documentId, viewport, onPageChange])

  return (
    <main className="document-stage" ref={attachViewport ?? viewport} tabIndex={0} aria-label={t("PDF viewer", "PDF-weergave")} aria-busy={busy}
      style={pan ? { cursor: 'grab', touchAction: 'none' } : undefined}
      onPointerDown={event => {
        if (!pan || event.button !== 0 || (event.target instanceof Element && event.target.closest('button'))) return
        const stage = event.currentTarget
        panStart.current = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop }
        stage.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        const start = panStart.current
        if (!start) return
        event.currentTarget.scrollTo(start.left + start.x - event.clientX, start.top + start.y - event.clientY)
      }}
      onLostPointerCapture={() => { panStart.current = null }}>
      {doc ? (
        <div className="page-stack" ref={pages}>
          {doc.pages.map((page) => (
            <PageSheet key={`${doc.id}:${page.index}`} documentId={doc.id} page={page}
              viewport={viewport} zoom={zoom} dpr={dpr}>{renderText(page.index)}</PageSheet>
          ))}
        </div>
      ) : (
        <div className="empty-stage" role="status">{busy ? t('Opening PDF…', 'PDF openen…') : t('Open a PDF to get started.', 'Open een PDF om te beginnen.')}</div>
      )}
    </main>
  )
}
