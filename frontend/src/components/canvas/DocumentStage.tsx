import { useTranslation } from '../../hooks/useSettings'
import { useLayoutEffect, useMemo, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import type { domain } from '../../services/bridge'
import { useDeviceScale } from '../../hooks/useViewportZoom'
import { resetCanvasInsets } from '../../hooks/canvasPosition'
import { PagePreviewCache } from '../../hooks/pagePreviewCache'
import { PageSheet } from './PageSheet'

type Props = {
  doc: domain.StudioDocument | null
  documentId?: string
  viewport: RefObject<HTMLElement | null>
  attachViewport?: (element: HTMLElement | null) => void
  zoom: number
  busy: boolean
  onPageChange: (page: number) => void
  renderText: (index: number) => ReactNode
  pageIDs?: string[]
  imageEdits: ReadonlyMap<string, domain.Overlay[]>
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

export function DocumentStage({ doc, documentId, viewport, attachViewport, zoom, busy, onPageChange, renderText, imageEdits, pageIDs }: Props) {
  const t = useTranslation()
  const pages = useRef<HTMLDivElement>(null)
  const dpr = useDeviceScale()
  const previewId = doc?.id
  const cache = useMemo(() => new PagePreviewCache(), [previewId, zoom, dpr])

  useLayoutEffect(() => {
    const stage = viewport.current
    if (!stage) return
    resetCanvasInsets(stage)
    stage.scrollTo(0, 0)
  }, [documentId, viewport])

  useLayoutEffect(() => {
    const stage = viewport.current
    const list = pages.current
    if (!stage || !list || !documentId) return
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
    <main className="document-stage" ref={attachViewport ?? viewport} tabIndex={0} aria-label={t("PDF viewer", "PDF-weergave")} aria-busy={busy}>
      {doc ? (
        <div className="page-stack" ref={pages}>
          {doc.pages.map((page) => (
            <PageSheet key={`${doc.id}:${page.index}`} documentId={doc.id} page={page}
              images={imageEdits.get(pageIDs?.[page.index] ?? '')}
              viewport={viewport} zoom={zoom} dpr={dpr} cache={cache}>{renderText(page.index)}</PageSheet>
          ))}
        </div>
      ) : (
        <div className="empty-stage" role="status">{busy ? t('Opening PDF…', 'PDF openen…') : t('Open a PDF to get started.', 'Open een PDF om te beginnen.')}</div>
      )}
    </main>
  )
}
