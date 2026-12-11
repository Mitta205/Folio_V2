import { useEffect, useMemo, useState } from 'react'
import { EmbeddedImages, errorMessage, type domain } from '../services/bridge'

export const isEmbeddedImage = (item: domain.Overlay) => item.kind === 'embedded-image'

export function useEmbeddedImages(document: domain.DocumentView | null, report: (reason: unknown) => void) {
  const [images, setImages] = useState<{ preview: string; pages: domain.Overlay[][] }>({ preview: '', pages: [] })
  const id = document?.id, preview = document?.preview.id
  useEffect(() => {
    if (!id || !preview) return
    let active = true
    void EmbeddedImages(id, preview).then(pages => {
      if (active) setImages({ preview, pages: pages ?? [] })
    }).catch((reason: unknown) => {
      if (active && !/(?:context canceled|the edited page has changed|the document is no longer active)$/i.test(errorMessage(reason))) report(reason)
    })
    return () => { active = false }
  }, [id, preview, report])

  return useMemo(() => {
    const edits = new Map<string, domain.Overlay[]>()
    const byID = new Map<string, domain.Overlay>()
    for (const item of document?.overlays ?? []) {
      if (!isEmbeddedImage(item)) continue
      byID.set(item.id, item)
      const page = edits.get(item.pageId)
      if (page) page.push(item)
      else edits.set(item.pageId, [item])
    }
    const originals = images.preview === preview ? images.pages : []
    const visible = new Map<string, domain.Overlay[]>()
    for (const page of originals) {
      const items = (page ?? []).filter(item => !byID.has(item.id))
      if (items.length) visible.set(items[0].pageId, items)
    }
    for (const [pageID, items] of edits) {
      visible.set(pageID, [...visible.get(pageID) ?? [], ...items.filter(item => !item.hidden)])
    }
    return { edits, visible }
  }, [document?.overlays, images, preview])
}
