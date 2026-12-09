import { useEffect, useMemo, useState } from 'react'
import { errorMessage, TextPage } from '../services/bridge'
import type { domain } from '../services/bridge'
import { textKey } from '../components/canvas/FindReplaceBar'

export function useTextPages(document: domain.DocumentView | null, report: (reason: unknown) => void, busy: boolean) {
  const [reading, setReading] = useState<{ id: string; pages: domain.TextBlock[][]; failed: boolean }>({ id: '', pages: [], failed: false })
  const id = document?.id, preview = document?.preview.id, count = document?.pageIds.length ?? 0
  useEffect(() => {
    if (!id || !preview || busy) return
    let active = true
    void (async () => {
      const pages: domain.TextBlock[][] = []
      let failed = false
      for (let i = 0; i < count && active; i++) {
        try {
          pages.push(await TextPage(id, preview, i) ?? [])
        } catch (reason) {
          if (!active || /(?:context canceled|the edited page has changed)$/i.test(errorMessage(reason))) return
          pages.push([])
          failed = true
          report(reason)
        }
        if (active) setReading({ id: preview, pages: [...pages], failed })
      }
    })()
    return () => { active = false }
  }, [busy, count, id, preview, report])
  const original = reading.id === preview ? reading.pages : undefined
  const pages = useMemo(() => {
    const edits = new Map((document?.textEdits ?? []).map(block => [textKey(block), block]))
    return (document?.pageIds ?? []).map((pageID, i) => [
      ...(original?.[i] ?? []).map(block => edits.get(textKey(block)) ?? block),
      ...(document?.textEdits ?? []).filter(block => block.pageId === pageID &&
        (!block.isOriginal || !(original?.[i] ?? []).some(base => base.id === block.id))),
    ])
  }, [document?.pageIds, document?.textEdits, original])
  const failed = reading.id === preview && reading.failed
  return { pages, original, complete: original?.length === count && !failed, failed }
}
