import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { DockviewApi } from 'dockview-react'
import type { EditTool } from '../components/canvas/TextBlockLayer'
import type { OverlayTool } from '../components/inspector/OverlayFormatPanel'

export const panelIds = ['pages', 'assistant', 'notes', 'files', 'fonts', 'history', 'objects'] as const
export type PanelId = typeof panelIds[number]
export type ToolMode = 'edit' | 'annotate' | 'insert'
export type CenterView = 'document' | 'organize' | 'forge'
export type RulerGuide = { id: string; pageId: string; axis: 'horizontal' | 'vertical'; position: number }

type WorkspaceState = {
  api: DockviewApi | null
  panels: string[]
  mode: ToolMode
  tool: EditTool
  overlayTool: OverlayTool
  view: CenterView
  rulers: boolean
  guides: Record<string, RulerGuide[]>
  setDock: (api: DockviewApi | null, panels: string[]) => void
  setMode: (mode: ToolMode) => void
  setTool: (tool: EditTool) => void
  setOverlayTool: (tool: OverlayTool) => void
  setView: (view: CenterView) => void
  setRulers: (rulers: boolean) => void
  saveGuide: (documentId: string, guide: RulerGuide) => void
  clearGuides: (documentId: string) => void
}

export const useWorkspace = create<WorkspaceState>()(persist(
  (set) => ({
    api: null, panels: [], mode: 'edit', tool: 'edit', overlayTool: 'select', view: 'document', rulers: false, guides: {},
    setDock: (api, panels) => set({ api, panels }),
    setMode: mode => set({ mode }),
    setTool: tool => set({ tool }),
    setOverlayTool: overlayTool => set({ overlayTool }),
    setView: view => set({ view }),
    setRulers: rulers => set({ rulers }),
    saveGuide: (documentId, guide) => set(({ guides }) => ({
      guides: { ...guides, [documentId]: [...(guides[documentId] ?? []).filter(item => item.id !== guide.id), guide] },
    })),
    clearGuides: documentId => set(({ guides }) => ({ guides: { ...guides, [documentId]: [] } })),
  }),
  { name: 'folio.view', partialize: ({ rulers }) => ({ rulers }) },
))
