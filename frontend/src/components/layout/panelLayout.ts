import type { DockviewApi, IDockviewPanel, SerializedDockview } from 'dockview-react'
import { toast } from 'sonner'
import { errorMessage } from '../../services/bridge'
import { panelIds, type PanelId } from '../../store/workspace'
import { preserveCanvasPosition } from '../../hooks/canvasPosition'

export const documentPanel = 'document'
export const assistantMinimumHeight = 260
const layoutKey = 'folio.dock.v2'
type Translate = (en: string, nl: string) => string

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

const panelMinimumHeight = (id: string) => id === 'assistant' ? assistantMinimumHeight : 65

export function showPanel(api: DockviewApi, id: PanelId, title: string) {
  const existing = api.getPanel(id)
  if (existing) {
    if (isPanelMinimized(existing)) setPanelMinimized(api, existing, false)
    else existing.api.setActive()
    return
  }
  const width = Math.min(id === 'assistant' ? 330 : 270, api.width - 24)
  const height = Math.max(panelMinimumHeight(id), Math.min(390, api.height - 24))
  const offset = (api.panels.filter(panel => panel.api.location.type === 'floating').length % 5) * 22
  changePanelLayout(api, () => {
    api.addPanel({ id, title, component: 'folio', renderer: 'always', minimumWidth: id === 'assistant' ? 170 : 112,
      minimumHeight: panelMinimumHeight(id),
      floating: { width, height, x: (api.width - width) / 2 + offset, y: (api.height - height) / 2 + offset } })
  })
}

export function resetLayout(api: DockviewApi, t: Translate) {
  api.clear()
  const width = api.width || window.innerWidth
  const center = api.addPanel({
    id: documentPanel, title: panelTitle(documentPanel, t), component: 'folio', minimumWidth: 220,
  })
  const panels = [
    { id: 'pages', initialWidth: Math.min(206, Math.round(width * 0.18)), position: { referencePanel: documentPanel, direction: 'left' } },
    { id: 'history', initialHeight: Math.min(235, Math.round((api.height || window.innerHeight) * 0.35)), position: { referencePanel: 'pages', direction: 'below' } },
    { id: 'assistant', initialWidth: Math.min(330, Math.round(width * 0.30)), position: { referencePanel: documentPanel, direction: 'right' } },
  ] as const
  for (const options of panels) {
    api.addPanel({ ...options, title: panelTitle(options.id, t), component: 'folio', renderer: 'always',
      minimumWidth: options.id === 'assistant' ? 170 : 112, minimumHeight: panelMinimumHeight(options.id) })
  }
  center.group.header.hidden = true
  center.api.setActive()
}

export function restoreLayout(api: DockviewApi, t: Translate) {
  try {
    const stored = localStorage.getItem(layoutKey)
    if (stored) {
      const state: SerializedDockview = JSON.parse(stored)
      const known = new Set<string>([documentPanel, ...panelIds])
      if (state.panels[documentPanel] && Object.values(state.panels).every(panel => known.has(panel.id))) {
        const assistant = state.panels.assistant
        if (assistant) assistant.minimumHeight = assistantMinimumHeight
        for (const floating of state.floatingGroups ?? []) {
          if (floating.data?.views.includes('assistant')) {
            floating.position.height = Math.max(floating.position.height, assistantMinimumHeight)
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
    localStorage.setItem(layoutKey, JSON.stringify(api.toJSON()))
  } catch (reason) {
    toast.error(t('Could not save the panel layout.', 'De paneelindeling kon niet worden opgeslagen.'), {
      description: errorMessage(reason), id: 'panel-layout-save',
    })
  }
}
