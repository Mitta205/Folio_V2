import { useTranslation } from '../../hooks/useSettings'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { toast } from 'sonner'
import type { PagePreviewCache } from '../../hooks/pagePreviewCache'
import type { domain } from '../../services/bridge'
import { CancelRender, RenderPage, errorMessage, nextRenderToken } from '../../services/bridge'

type Props = {
  documentId: string
  page: domain.PageDescriptor
  viewport: RefObject<HTMLElement | null>
  zoom: number
  dpr: number
  cache: PagePreviewCache
  images?: domain.Overlay[]
  children?: ReactNode
}

async function preparePreview(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()

  const buffer = document.createElement('canvas')
  buffer.width = image.naturalWidth
  buffer.height = image.naturalHeight
  const context = buffer.getContext('2d')
  if (!context) throw new Error('Could not prepare the page preview.')
  context.drawImage(image, 0, 0)
  return buffer
}

const dimension = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })

export function PageSheet({ documentId, page, viewport, zoom, dpr, cache, images, children }: Props) {
  const t = useTranslation()
  const figure = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const token = useRef(0)
  const requested = useRef(false)
  const [near, setNear] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const pageNumber = page.index + 1
  const revision = JSON.stringify(images ?? [])
  const latestImages = useRef(images)
  useLayoutEffect(() => { latestImages.current = images }, [images])

  useEffect(() => {
    const element = figure.current
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root: viewport.current, rootMargin: '250px 0px',
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [viewport])

  useLayoutEffect(() => {
    const visibleCanvas = canvas.current
    if (!visibleCanvas) return
    if (!near) {
      requested.current = false
      visibleCanvas.width = 1
      visibleCanvas.height = 1
      setReady(false)
      setError('')
      return
    }

    const imageEdits = latestImages.current ?? []
    const cacheKey = `${page.index}:${revision}`
    const cached = cache.get(cacheKey)
    const current = nextRenderToken()
    token.current = current
    let pending = false
    const fail = (message: string) => {
      setError(message)
      toast.error(t(`Could not render page ${pageNumber}.`, `Pagina ${pageNumber} kon niet worden geladen.`), {
        description: message, id: `page-preview-${documentId}-${page.index}`,
      })
    }
    const render = async () => {
      requested.current = true
      setError('')
      try {
        pending = cached === undefined
        const url = cached ?? await RenderPage(documentId, page.index, current, zoom, dpr, imageEdits)
        pending = false
        if (current !== token.current) return
        if (!url) {
          fail(t('Page rendering was interrupted.', 'Het laden van de pagina is onderbroken.'))
          return
        }
        const buffer = await preparePreview(url)
        if (current !== token.current) return
        const context = visibleCanvas.getContext('2d')
        if (!context) throw new Error('Could not display the page preview.')

        visibleCanvas.width = buffer.width
        visibleCanvas.height = buffer.height
        context.drawImage(buffer, 0, 0)
        cache.set(cacheKey, url)
        setReady(true)
      } catch (reason) {
        if (current === token.current) fail(errorMessage(reason))
      } finally {
        pending = false
      }
    }

    const timer = !cached && requested.current ? window.setTimeout(() => void render(), 75) : undefined
    if (timer === undefined) void render()
    return () => {
      token.current = 0
      window.clearTimeout(timer)
      if (pending) {
        void CancelRender(documentId, page.index, current).catch((reason: unknown) => {
          toast.error(t('Could not cancel page rendering.', 'Het laden van de pagina kon niet worden geannuleerd.'), {
            description: errorMessage(reason), id: 'cancel-page-render',
          })
        })
      }
    }
  }, [cache, near, documentId, page.index, pageNumber, zoom, dpr, retry, revision, t])

  return (
    <figure className="page-sheet" ref={figure}>
      <div className="page-paper" style={{ width: page.widthPt * zoom, height: page.heightPt * zoom }}>
        <canvas ref={canvas} role="img" aria-label={t(`PDF page ${pageNumber}`, `PDF-pagina ${pageNumber}`)} />
        {children}
        {near && !ready && !error && <span className="page-placeholder">{t("Rendering page", "Pagina laden")} {pageNumber}…</span>}
        {error && (
          <div className={`preview-error ${ready ? 'preview-error-inline' : ''}`} role="alert">
            <span>{error}</span>
            <button className="control" onClick={() => setRetry(retry + 1)}>{t("Retry preview", "Voorbeeld opnieuw laden")}</button>
          </div>
        )}
      </div>
      <figcaption className="page-caption">
        {t("Page", "Pagina")} {pageNumber} · {dimension.format(page.widthPt)} × {dimension.format(page.heightPt)} pt
      </figcaption>
    </figure>
  )
}
