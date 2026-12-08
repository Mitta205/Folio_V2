import { useEffect } from 'react'

type Actions = {
  undo: () => void
  redo: () => void
  step: (direction: number) => void
  reset: () => void
  zoomEnabled: boolean
}

export function useKeyboardShortcuts(actions: Actions) {
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return
      const input = event.target instanceof Element
        && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
      const key = event.key.toLowerCase()
      if (key === 'z' || key === 'y') {
        if (input) return
        event.preventDefault()
        if (event.repeat) return
        if (key === 'y' || event.shiftKey) actions.redo()
        else actions.undo()
        return
      }
      if (key === '+' || key === '=' || key === '-' || key === '0' && !input) {
        event.preventDefault()
        if (!actions.zoomEnabled) return
        if (key === '0') actions.reset()
        else actions.step(key === '-' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [actions])
}
