import { useTranslation } from './useSettings'
import { panelIds, useWorkspace, type PanelId } from '../store/workspace'
import { closePanel, panelTitle, resetLayout, showPanel } from '../components/layout/panelLayout'
import type { MenuAction } from '../components/ui/menu'
import type { useDocument } from './useDocument'
import type { useViewportZoom } from './useViewportZoom'
import { domain } from '../services/bridge'

type Props = {
  workspace: ReturnType<typeof useDocument>
  zoom: ReturnType<typeof useViewportZoom>
  preferences: domain.StudioPreferences | null
  settings: () => void
  change: (settings: domain.StudioPreferences) => void
  samples: domain.SampleDescriptor[]
  openSample: (id: string) => void
  organize: () => void
  forge: () => void
  find: () => void
  exportPDF: () => void
  fit: () => void
  ask: () => void
  openAssistant: () => void
  selection: boolean
  missing: number
  page: number
  reset: () => void
}

export function useStudioMenus({ workspace, zoom, preferences, settings, change, samples, openSample, organize, forge, find,
  exportPDF, fit, ask, openAssistant, selection, missing, page, reset }: Props) {
  const t = useTranslation()
  const panels = useWorkspace(state => state.panels)
  const rulers = useWorkspace(state => state.rulers)
  const { busy, document } = workspace
  const hasGuides = useWorkspace(state => !!(document && state.guides[document.id]?.length))
  const unavailable = !document || busy
  const history = document?.history
  const activePage = document?.pageIds[page - 1]
  const visibility = (id: PanelId, open?: boolean) => {
    const api = useWorkspace.getState().api
    if (!api) return
    const existing = api.getPanel(id)
    if (open ?? !existing) showPanel(api, id, panelTitle(id, t))
    else if (existing) closePanel(api, existing)
  }
  const setView = (key: 'dotGrid' | 'paperShadows' | 'dimensions') => {
    if (preferences) change(domain.StudioPreferences.createFrom({ ...preferences, [key]: !preferences[key] }))
  }
  const action = (id: string, label: string, run: () => void, disabled?: boolean, shortcut?: string): MenuAction =>
    ({ id, label, run, disabled, shortcut })
  const menus = [
    { label: t('File', 'Bestand'), actions: [
      action('open', t('Open PDF…', 'PDF openen…'), workspace.open, busy, 'Ctrl+O'),
      action('save', t('Save draft', 'Concept opslaan'), workspace.save, unavailable, 'Ctrl+S'),
      action('export', t('Export PDF…', 'PDF exporteren…'), exportPDF, unavailable),
      action('drafts', t('Drafts', 'Concepten'), () => visibility('files', true)),
      action('merge', t('Merge PDF…', 'PDF samenvoegen…'), workspace.merge, unavailable),
    ] },
    { label: t('Edit', 'Bewerken'), actions: [
      action('undo', t('Undo', 'Ongedaan maken'), workspace.undo, unavailable || !history?.index, 'Ctrl+Z'),
      action('redo', t('Redo', 'Opnieuw'), workspace.redo, unavailable || !history || history.index >= history.entries.length - 1, 'Ctrl+Shift+Z'),
      action('find', t('Find and replace…', 'Zoeken en vervangen…'), find, !document, 'Ctrl+F'),
      action('ask', t('Ask about selection', 'Vraag over selectie'), ask, !selection),
      action('assistant', t('Open Assistant', 'Assistent openen'), openAssistant),
    ] },
    { label: t('Page', 'Pagina'), actions: [
      action('organize', t('Organize pages', 'Pagina’s ordenen'), organize, unavailable),
      action('blank', t('Insert blank page', 'Lege pagina invoegen'), () => workspace.editPages('blank'), unavailable),
      action('page.rotate-left', t('Rotate current page left', 'Huidige pagina linksom draaien'),
        () => { if (activePage) workspace.editPages('rotate-left', [activePage]) }, unavailable || !activePage),
      action('page.rotate-right', t('Rotate current page right', 'Huidige pagina rechtsom draaien'),
        () => { if (activePage) workspace.editPages('rotate-right', [activePage]) }, unavailable || !activePage),
      action('page.duplicate', t('Duplicate current page', 'Huidige pagina dupliceren'),
        () => { if (activePage) workspace.editPages('duplicate', [activePage]) }, unavailable || !activePage),
      action('page.extract', t('Extract current page…', 'Huidige pagina extraheren…'),
        () => { if (activePage) workspace.extract([activePage]) }, unavailable || !activePage),
      action('page.delete', t('Delete current page', 'Huidige pagina verwijderen'),
        () => { if (activePage) workspace.editPages('delete', [activePage]) }, unavailable || !activePage || document?.pageIds.length === 1),
      action('forge', missing ? t(`Font Forge · ${missing} missing`, `Font Forge · ${missing} ontbrekend`) : 'Font Forge', forge, busy),
    ] },
    { label: t('View', 'Beeld'), actions: [
      { ...action('rulers', t('Rulers', 'Linialen'), () => useWorkspace.getState().setRulers(!rulers)), checked: rulers },
      action('clear-rulers', t('Clear Rulers', 'Hulplijnen wissen'), () => {
        if (document) useWorkspace.getState().clearGuides(document.id)
      }, !hasGuides),
      { ...action('grid', t('Dot grid', 'Stippenraster'), () => setView('dotGrid'), !preferences || busy), checked: preferences?.dotGrid ?? true },
      { ...action('shadow', t('Paper shadows', 'Paginaschaduw'), () => setView('paperShadows'), !preferences || busy), checked: preferences?.paperShadows ?? true },
      { ...action('dimensions', t('Page dimensions', 'Pagina-afmetingen'), () => setView('dimensions'), !preferences || busy), checked: preferences?.dimensions ?? true },
      action('fit', t('Fit page width', 'Aan paginabreedte aanpassen'), fit, !document),
      action('zoom-in', t('Zoom in', 'Inzoomen'), () => zoom.step(1), !document, 'Ctrl++'),
      action('zoom-out', t('Zoom out', 'Uitzoomen'), () => zoom.step(-1), !document, 'Ctrl+−'),
      action('zoom-reset', t('Reset zoom', 'Zoom herstellen'), zoom.reset, !document, 'Ctrl+0'),
    ] },
    { label: 'Window', actions: [
      ...panelIds.map(id => ({ ...action('panel.' + id, panelTitle(id, t), () => visibility(id)), checked: panels.includes(id) })),
      action('reset-layout', t('Reset Workspace', 'Werkruimte herstellen'), () => {
        const api = useWorkspace.getState().api
        if (api) { resetLayout(api, t); reset() }
      }),
    ] },
  ]
  const commands = [
    { label: t('Settings', 'Instellingen'), actions: [action('settings', t('Open Settings', 'Instellingen openen'), settings, !preferences)] },
    { label: t('Example PDFs', 'Voorbeeld-pdf’s'), actions: samples.map(sample =>
      action('sample.' + sample.id, sample.title, () => openSample(sample.id), busy)) },
  ]
  return { menus, commands, visibility }
}
