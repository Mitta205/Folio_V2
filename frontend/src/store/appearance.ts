import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { domain } from '../services/bridge'

type AppearanceState = {
  appearance: domain.StudioSettings
  followSystem: boolean
  setAppearance: (value: domain.StudioSettings) => void
  setFollowSystem: (value: boolean) => void
}

export const useAppearance = create<AppearanceState>()(persist(
  (set) => ({
    appearance: { theme: 'light', accent: 'blue', density: 'comfortable' },
    followSystem: false,
    setAppearance: appearance => set({ appearance }),
    setFollowSystem: followSystem => set({ followSystem }),
  }),
  { name: 'folio.appearance', partialize: ({ followSystem }) => ({ followSystem }) },
))
