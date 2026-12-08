import { useLayoutEffect, useState } from 'react'
import type { domain } from '../../wailsjs/go/models'

type Settings = domain.StudioSettings

export const themes = [
  ['light', 'Light Studio'],
  ['warm', 'Warm Paper'],
  ['dark', 'Dark Slate'],
]

export const accents = [
  ['blue', 'Studio Blue'],
  ['emerald', 'Emerald'],
  ['indigo', 'Indigo'],
  ['graphite', 'Graphite'],
  ['crimson', 'Crimson'],
  ['amber', 'Amber'],
]

export const densities = [
  ['comfortable', 'Comfortable'],
  ['compact', 'Compact'],
]

export function useSettings() {
  const [settings, setSettings] = useState<Settings>({ theme: 'light', accent: 'blue', density: 'comfortable' })

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = settings.theme
    root.dataset.accent = settings.accent
    root.dataset.density = settings.density
  }, [settings])

  return { settings, setSettings }
}
