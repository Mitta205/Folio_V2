import { useEffect } from 'react'

type Actions = {
  undo: () => void
  redo: () => void
  step: (direction: number) => void
  reset: () => void
  zoomEnabled: boolean
  find: () => boolean
  escape: () => boolean
  clearText: () => boolean
  moveText: (x: number, y: number) => boolean
}

export function useKeyboardShortcuts(actions: Actions) {
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey) return
      const input = event.target instanceof Element
        && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
      const key = event.key.toLowerCase()
      if (key === 'escape') {
        if (actions.escape()) event.preventDefault()
        return
      }
      if (!(event.ctrlKey || event.metaKey)) {
        if (input) return
        if ((key === 'delete' || key === 'backspace') && !event.repeat && actions.clearText()) event.preventDefault()
        const distance = event.shiftKey ? 10 : 1
        const x = key === 'arrowleft' ? -distance : key === 'arrowright' ? distance : 0
        const y = key === 'arrowup' ? -distance : key === 'arrowdown' ? distance : 0
        if ((x || y) && actions.moveText(x, y)) event.preventDefault()
        return
      }
      if (key === 'f' && actions.find()) {
        event.preventDefault()
        return
      }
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
