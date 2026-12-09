import type { DockviewApi, SerializedDockview } from 'dockview-react'
import { panelIds, type PanelId } from '../../store/workspace'

export const documentPanel = 'document'
const layoutKey = 'folio.dock.v1'
export const compactWorkspace = '(max-width: 760px)'
const keyFor = (compact: boolean) => compact ? layoutKey + '.compact' : layoutKey

type Translate = (en: string, nl: string) => string

export function panelTitle(id: string, t: Translate) {
  switch (id) {
    case 'document': return t('Document', 'Document')
    case 'pages': return t('Pages', 'Pagina’s')
    case 'properties': return t('Properties', 'Eigenschappen')
    case 'assistant': return t('Assistant', 'Assistent')
    case 'notes': return t('Notes', 'Notities')
    case 'files': return t('Files', 'Bestanden')
    case 'fonts': return t('Fonts', 'Lettertypen')
    case 'history': return t('History', 'Geschiedenis')
    case 'objects': return t('Document Objects', 'Documentobjecten')
    default: return id
  }
}

export function showPanel(api: DockviewApi, id: PanelId, title: string) {
  const existing = api.getPanel(id)
  if (existing) { existing.api.setActive(); return }
  const onRight = id === 'assistant' || id === 'properties'
  if (window.matchMedia(compactWorkspace).matches) {
    const width = Math.min(350, api.width - 22)
    api.addPanel({ id, title, component: 'folio', renderer: 'always',
      floating: { width, height: Math.min(460, api.height - 24), x: onRight ? api.width - width - 10 : 10, y: 10 } })
    return
  }
  const peerId = onRight ? id === 'assistant' ? 'properties' : 'assistant'
    : ['pages', 'files', 'notes', 'fonts', 'objects', 'history'].find(panel => api.getPanel(panel))
  const peer = peerId && api.getPanel(peerId)
  api.addPanel({
    id, title, component: 'folio', renderer: 'always',
    minimumWidth: onRight ? 240 : 140, initialWidth: onRight ? 340 : 188,
    position: peer ? { referencePanel: peer, direction: 'within' }
      : { referencePanel: documentPanel, direction: onRight ? 'right' : 'left' },
  })
}

export function resetLayout(api: DockviewApi, t: Translate, showHistory = false, compact = window.matchMedia(compactWorkspace).matches) {
  api.clear()
  const center = api.addPanel({
    id: documentPanel, title: panelTitle(documentPanel, t), component: 'folio', minimumWidth: 250,
  })
  center.group.header.hidden = true
  center.group.locked = 'no-drop-target'
  if (compact) return
  showPanel(api, 'pages', panelTitle('pages', t))
  if (showHistory) showPanel(api, 'history', panelTitle('history', t))
  api.getPanel('pages')?.api.setActive()
  showPanel(api, 'properties', panelTitle('properties', t))
  showPanel(api, 'assistant', panelTitle('assistant', t))
}

export function restoreLayout(api: DockviewApi, t: Translate, showHistory: boolean, compact: boolean) {
  try {
    const stored = localStorage.getItem(keyFor(compact))
    if (stored) {
      const state: SerializedDockview = JSON.parse(stored)
      const known = new Set<string>([documentPanel, ...panelIds])
      if (state.panels[documentPanel] && Object.values(state.panels).every(panel => known.has(panel.id))) {
        api.fromJSON(state)
        const center = api.getPanel(documentPanel)
        if (center) {
          center.group.header.hidden = true
          center.group.locked = 'no-drop-target'
          for (const panel of api.panels) panel.api.setTitle(panelTitle(panel.id, t))
          return
        }
      }
    }
  } catch {
    // A previous or unreadable layout can be replaced by the standard layout.
  }
  resetLayout(api, t, showHistory, compact)
}

export function saveLayout(api: DockviewApi, compact: boolean) {
  if (!api.getPanel(documentPanel)) return
  try {
    localStorage.setItem(keyFor(compact), JSON.stringify(api.toJSON()))
  } catch {
    // Docking still works when local storage is unavailable.
  }
}
