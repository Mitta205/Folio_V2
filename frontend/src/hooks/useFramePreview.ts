import { useEffect, useRef, useState } from 'react'

export function useFramePreview<T>() {
  const [value, setValue] = useState<T>()
  const frame = useRef<number | undefined>(undefined)
  const latest = useRef<T | undefined>(undefined)
  const set = (next?: T) => {
    cancelAnimationFrame(frame.current ?? 0)
    frame.current = undefined
    setValue(next)
  }
  const schedule = (next: T) => {
    latest.current = next
    if (frame.current !== undefined) return
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined
      setValue(latest.current)
    })
  }
  useEffect(() => () => cancelAnimationFrame(frame.current ?? 0), [])
  return { value, set, schedule }
}
