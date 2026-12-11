import type { DockviewApi, DockviewPanelApi, IDockviewPanel, SerializedDockview } from 'dockview-react'
import { toast } from 'sonner'
import { errorMessage } from '../../services/bridge'
import { panelIds, type PanelId } from '../../store/workspace'
import { preserveCanvasPosition } from '../../hooks/canvasPosition'

export const documentPanel = 'document'
const layoutKey = 'folio.dock.v2'
type Translate = (en: string, nl: string) => string

const panelSizes: Record<PanelId | typeof documentPanel, [number, number]> = {
  document: [220, 180], pages: [186, 168], history: [186, 132], assistant: [240, 260],
  files: [216, 170], fonts: [248, 180], notes: [216, 164], objects: [216, 144],
}

export function panelMinimum(id: string) {
  const [minimumWidth, minimumHeight] = panelSizes[id as keyof typeof panelSizes] ?? panelSizes.document
  return { minimumWidth, minimumHeight }
}

export function detachPanel(api: DockviewApi, panel: DockviewPanelApi, left: number, top: number) {
  const { minimumWidth, minimumHeight } = panelMinimum(panel.id)
  const position = { left, top, width: Math.max(minimumWidth, panel.width), height: Math.max(minimumHeight, panel.height) }
  return api.addPopoutGroup(panel.group, {
    position, popoutUrl: '', onDidOpen: ({ window: popup }) => {
      // Wails' virtual asset host is scoped to the main WebView. An empty popup
      // inherits the opener's origin and Dockview can move the React DOM into it.
      try {
        popup.addEventListener('resize', () => {
          const dx = Math.min(minimumWidth, popup.screen.availWidth) - popup.innerWidth
          const dy = Math.min(minimumHeight, popup.screen.availHeight) - popup.innerHeight
          if (dx > 0 || dy > 0) popup.resizeBy(Math.max(0, dx), Math.max(0, dy))
        })
        if (popup.document.readyState !== 'complete') return
        queueMicrotask(() => { if (!popup.closed) popup.dispatchEvent(new Event('load')) })
      } catch {
        // Dockview detects inaccessible popups and restores the group in the editor.
      }
    },
  })
}

export function panelTitle(id: string, t: Translate) {
  switch (id) {
    case 'document': return t('Document', 'Document')
    case 'pages': return t('Pages', 'Pagina’s')
    case 'assistant': return t('AI Assistant', 'AI-assistent')
    case 'notes': return t('Notes', 'Notities')
    case 'files': return t('Files', 'Bestanden')
    case 'fonts': return t('Fonts', 'Lettertypen')
    case 'history': return t('History', 'Geschiedenis')
    case 'objects': return t('Document Objects', 'Documentobjecten')
    default: return id
  }
}

export function isPanelMinimized(panel: IDockviewPanel) {
  return panel.params?.minimized === true
}

function changePanelLayout(api: DockviewApi, change: () => void) {
  const documentGroup = api.getPanel(documentPanel)?.group
  if (documentGroup) preserveCanvasPosition(documentGroup.element, change)
  else change()
}

export function closePanel(api: DockviewApi, panel: IDockviewPanel) {
  changePanelLayout(api, () => panel.api.close())
}

export function setPanelMinimized(api: DockviewApi, panel: IDockviewPanel, minimized: boolean) {
  changePanelLayout(api, () => {
    panel.api.updateParameters({ ...panel.params, minimized })
    panel.group.element.inert = minimized
    panel.group.element.toggleAttribute('data-folio-minimized', minimized)
    panel.group.api.setVisible(!minimized)
    if (!minimized) panel.api.setActive()
  })
}

export function showPanel(api: DockviewApi, id: PanelId, title: string) {
  const existing = api.getPanel(id)
  if (existing) {
    if (isPanelMinimized(existing)) setPanelMinimized(api, existing, false)
    else existing.api.setActive()
    return
  }
  const minimum = panelMinimum(id)
  const width = Math.max(minimum.minimumWidth, Math.min(id === 'assistant' ? 330 : 270, api.width - 24))
  const height = Math.max(minimum.minimumHeight, Math.min(390, api.height - 24))
  const offset = (api.panels.filter(panel => panel.api.location.type === 'floating').length % 5) * 22
  changePanelLayout(api, () => {
    api.addPanel({ id, title, component: 'folio', renderer: 'always', ...minimum,
      floating: { width, height, x: (api.width - width) / 2 + offset, y: (api.height - height) / 2 + offset } })
  })
}

export function resetLayout(api: DockviewApi, t: Translate) {
  api.clear()
  const width = api.width || window.innerWidth
  const center = api.addPanel({
    id: documentPanel, title: panelTitle(documentPanel, t), component: 'folio', ...panelMinimum(documentPanel),
  })
  const panels = [
    { id: 'pages', initialWidth: Math.min(206, Math.round(width * 0.18)), position: { referencePanel: documentPanel, direction: 'left' } },
    { id: 'history', initialHeight: Math.min(235, Math.round((api.height || window.innerHeight) * 0.35)), position: { referencePanel: 'pages', direction: 'below' } },
    { id: 'assistant', initialWidth: Math.min(330, Math.round(width * 0.30)), position: { referencePanel: documentPanel, direction: 'right' } },
  ] as const
  for (const options of panels) {
    api.addPanel({ ...options, title: panelTitle(options.id, t), component: 'folio', renderer: 'always', ...panelMinimum(options.id) })
  }
  center.group.header.hidden = true
  center.api.setActive()
}

export function restoreLayout(api: DockviewApi, t: Translate) {
  try {
    const stored = localStorage.getItem(layoutKey)
    if (stored) {
      const state: SerializedDockview = JSON.parse(stored)
      restorePopoutsInEditor(state)
      const known = new Set<string>([documentPanel, ...panelIds])
      if (state.panels[documentPanel] && Object.values(state.panels).every(panel => known.has(panel.id))) {
        for (const panel of Object.values(state.panels)) Object.assign(panel, panelMinimum(panel.id))
        for (const floating of state.floatingGroups ?? []) {
          for (const id of floating.data?.views ?? []) {
            const minimum = panelMinimum(id)
            floating.position.width = Math.max(floating.position.width, minimum.minimumWidth)
            floating.position.height = Math.max(floating.position.height, minimum.minimumHeight)
          }
        }
        api.fromJSON(state)
        const center = api.getPanel(documentPanel)
        if (center && api.groups.every(group => group.size === 1)) {
          center.group.header.hidden = true
          for (const panel of api.panels) {
            panel.api.setTitle(panelTitle(panel.id, t))
            if (isPanelMinimized(panel)) setPanelMinimized(api, panel, true)
          }
          return
        }
      }
    }
  } catch (reason) {
    toast.error(t('Could not restore the panel layout.', 'De paneelindeling kon niet worden hersteld.'), {
      description: errorMessage(reason), id: 'panel-layout-restore',
    })
  }
  resetLayout(api, t)
}

export function saveLayout(api: DockviewApi, t: Translate) {
  if (!api.getPanel(documentPanel)) return
  try {
    const state = api.toJSON()
    restorePopoutsInEditor(state)
    localStorage.setItem(layoutKey, JSON.stringify(state))
  } catch (reason) {
    toast.error(t('Could not save the panel layout.', 'De paneelindeling kon niet worden opgeslagen.'), {
      description: errorMessage(reason), id: 'panel-layout-save',
    })
  }
}

function restorePopoutsInEditor(state: SerializedDockview) {
  if (!state.popoutGroups?.length) return
  const floating = state.floatingGroups ??= []
  for (const [index, popout] of (state.popoutGroups ?? []).entries()) {
    const width = Math.min(popout.position?.width ?? 300, state.grid.width)
    const height = Math.min(popout.position?.height ?? 340, state.grid.height)
    const offset = index * 22
    floating.push({ data: popout.data, grid: popout.grid, position: {
      left: Math.max(0, (state.grid.width - width) / 2 + offset),
      top: Math.max(0, (state.grid.height - height) / 2 + offset), width, height,
    } })
  }
  delete state.popoutGroups
}
