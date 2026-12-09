import { createContext, useContext, useLayoutEffect, useState } from 'react'
import type { domain } from '../../wailsjs/go/models'

type Settings = domain.StudioSettings

export const LanguageContext = createContext('en')

export function useTranslation() {
  return useContext(LanguageContext) === 'nl' ? dutch : english
}

const english = (en: string, _nl: string) => en
const dutch = (_en: string, nl: string) => nl

export const themes = [
  ['light', 'Light Studio', 'Lichte studio'],
  ['warm', 'Warm Paper', 'Warm papier'],
  ['dark', 'Dark Slate', 'Donker leisteen'],
]

export const accents = [
  ['blue', 'Studio Blue', 'Studioblauw'],
  ['emerald', 'Emerald', 'Smaragdgroen'],
  ['indigo', 'Indigo', 'Indigo'],
  ['graphite', 'Graphite', 'Grafiet'],
  ['crimson', 'Crimson', 'Karmozijnrood'],
  ['amber', 'Amber', 'Amber'],
]

export const densities = [
  ['comfortable', 'Comfortable', 'Ruim'],
  ['compact', 'Compact', 'Compact'],
]

export function useSettings(language: string) {
  const [settings, setSettings] = useState<Settings>({ theme: 'light', accent: 'blue', density: 'comfortable' })

  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = language
    root.dataset.theme = settings.theme
    root.dataset.accent = settings.accent
    root.dataset.density = settings.density
  }, [settings, language])

  return { settings, setSettings }
}
