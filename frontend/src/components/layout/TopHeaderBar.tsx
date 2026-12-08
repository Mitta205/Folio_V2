import { useEffect, useRef } from 'react'
import type { domain } from '../../../wailsjs/go/models'
import { accents, densities, themes } from '../../hooks/useSettings'

type Props = {
  title?: string
  settings: domain.StudioSettings
  onSettingsChange: (settings: domain.StudioSettings) => void
}

export function TopHeaderBar({ title, settings, onSettingsChange }: Props) {
  const settingsMenu = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      const menu = settingsMenu.current
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false
    }
    window.addEventListener('pointerdown', dismiss)
    return () => window.removeEventListener('pointerdown', dismiss)
  }, [])

  return (
    <header className="top-header">
      <div className="brand">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M7 3.5h7.5L19 8v12.5H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z" />
          <path d="M14 3.5V8h5M9 12h6m-6 4h4" />
        </svg>
        <span>Folio</span>
      </div>
      <h1 className="document-title" title={title}>{title ?? 'Precision PDF Studio'}</h1>
      <details className="settings-menu" ref={settingsMenu} onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary')?.focus()
        }
      }}>
        <summary className="control settings-trigger">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
            <path className="slider-knob" d="M8 5v4m8 1v4m-5 1v4" />
          </svg>
          Settings
        </summary>
        <div className="settings-pane">
          <h2>Appearance</h2>
          <label>
            Theme
            <select value={settings.theme} onChange={(event) => onSettingsChange({ ...settings, theme: event.target.value })}>
              {themes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label>
            Accent
            <select value={settings.accent} onChange={(event) => onSettingsChange({ ...settings, accent: event.target.value })}>
              {accents.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label>
            Density
            <select value={settings.density} onChange={(event) => onSettingsChange({ ...settings, density: event.target.value })}>
              {densities.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        </div>
      </details>
    </header>
  )
}
