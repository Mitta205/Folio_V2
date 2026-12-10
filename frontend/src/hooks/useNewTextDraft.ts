import { useCallback, useEffect, useRef, useState } from 'react'
import type { domain } from '../services/bridge'

function isDraftControl(target: EventTarget | null) {
  return target instanceof Element && !!target.closest('[data-new-text-editor], [data-text-format]')
}

export function useNewTextDraft(documentId: string | undefined, picking: boolean, onCommit: (block: domain.TextBlock) => void) {
  const [block, setBlock] = useState<domain.TextBlock>()
  const current = useRef<domain.TextBlock>(undefined)
  const change = useCallback((next?: domain.TextBlock) => {
    current.current = next
    setBlock(next)
  }, [])
  const finish = useCallback(() => {
    const pending = current.current
    if (!pending) return
    change(undefined)
    onCommit(pending)
  }, [change, onCommit])

  useEffect(() => change(undefined), [change, documentId])
  const active = !!block
  useEffect(() => {
    if (!active || picking) return
    let pressedOutside = false
    const pointerDown = (event: PointerEvent) => { pressedOutside = event.button === 0 && !isDraftControl(event.target) }
    const click = (event: MouseEvent) => {
      if (pressedOutside && !isDraftControl(event.target)) finish()
      pressedOutside = false
    }
    const focus = (event: FocusEvent) => { if (!isDraftControl(event.target)) finish() }
    // The click that completes placement has no matching pointerdown during this draft.
    document.addEventListener('pointerdown', pointerDown, true)
    document.addEventListener('click', click, true)
    document.addEventListener('focusin', focus)
    return () => {
      document.removeEventListener('pointerdown', pointerDown, true)
      document.removeEventListener('click', click, true)
      document.removeEventListener('focusin', focus)
    }
  }, [active, finish, picking])

  return { block, change, finish }
}
