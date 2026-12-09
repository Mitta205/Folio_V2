import { createContext, useContext, useLayoutEffect } from 'react'
import { useAppearance } from '../store/appearance'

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
  const settings = useAppearance(state => state.appearance)
  const setSettings = useAppearance(state => state.setAppearance)
  const followSystem = useAppearance(state => state.followSystem)

  useLayoutEffect(() => {
    const root = document.documentElement
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    const updateTheme = () => { root.dataset.theme = followSystem ? system.matches ? 'dark' : 'light' : settings.theme }
    root.lang = language
    root.dataset.accent = settings.accent
    root.dataset.density = settings.density
    updateTheme()
    if (followSystem) system.addEventListener('change', updateTheme)
    return () => system.removeEventListener('change', updateTheme)
  }, [settings, language, followSystem])

  return { settings, setSettings }
}
