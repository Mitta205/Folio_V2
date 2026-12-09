import type { ReactNode } from 'react'
import { useState } from 'react'
import { SetOpenRouterModel } from '../../../wailsjs/go/app/App'
import { domain } from '../../../wailsjs/go/models'
import { accents, densities, themes } from '../../hooks/useSettings'
import { errorMessage } from '../../services/bridge'
import { AIModelPicker, OpenRouterConnection, useOpenRouter } from '../inspector/AssistantPanel'

type Props = {
  settings: domain.StudioPreferences
  drafts: number
  busy: boolean
  change: (settings: domain.StudioPreferences) => void
  reset: () => void
  back: () => void
}

function SettingSelect({ label, value, options, change }: {
  label: string
  value: string | number
  options: readonly (readonly [string | number, string])[]
  change: (value: string) => void
}) {
  return <label>{label}<select value={value} onChange={(event) => change(event.target.value)}>
    {options.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
  </select></label>
}

function SettingCheck({ label, checked, change }: { label: string; checked: boolean; change: (checked: boolean) => void }) {
  return <label>{label}<input type="checkbox" checked={checked} onChange={(event) => change(event.target.checked)} /></label>
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset><legend>{title}</legend>{children}</fieldset>
}

function OpenRouterSettings() {
  const router = useOpenRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const chooseModel = async (model: string) => {
    setSaving(true); setError('')
    try { await SetOpenRouterModel(model); await router.refresh() }
    catch (reason) { setError(errorMessage(reason)) }
    finally { setSaving(false) }
  }
  return <Card title="OpenRouter API Connection">
    <OpenRouterConnection router={router} showStatus />
    {router.status && <AIModelPicker label="Default AI model" value={router.status.defaultModel}
      disabled={saving} onChange={model => void chooseModel(model)} />}
    {error && <span role="alert">{error}</span>}
  </Card>
}

export function SettingsWorkspace({ settings, drafts, busy, change, reset, back }: Props) {
  const set = <K extends keyof Omit<domain.StudioPreferences, 'convertValues'>>(key: K, value: domain.StudioPreferences[K]) => {
    change(domain.StudioPreferences.createFrom({ ...settings, [key]: value }))
  }
  const appearance = (key: keyof domain.StudioSettings, value: string) => {
    set('appearance', { ...settings.appearance, [key]: value })
  }

  return (
    <main className="folio-settings" aria-label="Studio settings" aria-busy={busy}>
      <style>{`
        .folio-settings { min-height: 0; overflow: auto; scrollbar-color: var(--scroll-thumb) transparent; }
        .folio-settings-content { max-width: 768px; margin: auto; padding: 22px 18px; display: grid; gap: 16px; }
        .folio-settings header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .folio-settings h1 { margin: 0; font: 700 22px var(--font-display); }
        .folio-settings fieldset { display: grid; gap: 8px; min-width: 0; margin: 0; padding: 12px 16px 14px;
          border: 1px solid var(--color-border-hairline); border-radius: 9px; background: var(--color-surface); }
        .folio-settings fieldset:disabled { opacity: .7; }
        .folio-settings legend { padding-inline: 5px; font: 700 14px var(--font-display); }
        .folio-settings label, .folio-settings .folio-setting-row { display: flex; align-items: center;
          justify-content: space-between; gap: 10px; min-height: 28px; color: var(--color-ink-secondary); }
        .folio-settings select { min-width: min(160px, 40vw); padding-inline: 8px; background: var(--color-surface-subtle); }
        .folio-settings input { accent-color: var(--color-accent); }
        .folio-settings .reviewer-name { width: min(160px, 40vw); padding: 4px 8px; color: var(--color-ink);
          background: var(--color-surface-subtle); border: 1px solid var(--color-border-hairline); border-radius: 5px; }
      `}</style>
      <div className="folio-settings-content">
        <header><h1>Settings</h1><button className="control" onClick={back}>Back to Editor</button></header>
        <fieldset disabled={busy} style={{ border: 0, padding: 0, background: 'transparent', gap: 16 }}>
          <Card title="Appearance & Look">
            <SettingSelect label="Theme" value={settings.appearance.theme} options={themes.map(([id, name]) => [id, name])}
              change={(value) => appearance('theme', value)} />
            <SettingSelect label="Accent color" value={settings.appearance.accent} options={accents.map(([id, name]) => [id, name])}
              change={(value) => appearance('accent', value)} />
            <SettingSelect label="Interface density" value={settings.appearance.density} options={densities.map(([id, name]) => [id, name])}
              change={(value) => appearance('density', value)} />
            <SettingCheck label="Canvas Dot Grid" checked={settings.dotGrid} change={(value) => set('dotGrid', value)} />
            <SettingCheck label="Page Paper Shadows" checked={settings.paperShadows} change={(value) => set('paperShadows', value)} />
            <SettingCheck label="Page Dimension Captions" checked={settings.dimensions} change={(value) => set('dimensions', value)} />
          </Card>
          <Card title="Editor, Zoom & History">
            <SettingSelect label="Default Startup Zoom" value={settings.startupZoom}
              options={[[75, '75%'], [100, '100%'], [115, '115%'], [125, '125%'], [150, '150%'], ['fit', 'Fit Page Width']]}
              change={(value) => set('startupZoom', value)} />
            <SettingSelect label="Zoom Button Step" value={settings.zoomStep} options={[[10, '10%'], [15, '15%'], [25, '25%']]}
              change={(value) => set('zoomStep', Number(value))} />
            <SettingSelect label="Max Undo History Steps" value={settings.historyLimit} options={[[25, '25'], [50, '50'], [80, '80'], [100, '100']]}
              change={(value) => set('historyLimit', Number(value))} />
            <SettingSelect label="Auto-Save Interval" value={settings.autosaveMs} options={[[600, '0.6s'], [2000, '2s'], [5000, '5s']]}
              change={(value) => set('autosaveMs', Number(value))} />
            <SettingCheck label="Show On-Screen History Panel" checked={settings.showHistory} change={(value) => set('showHistory', value)} />
            <label>Default Reviewer Name<input className="reviewer-name" key={settings.reviewerName} maxLength={60}
              defaultValue={settings.reviewerName} onKeyDown={event => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }} onBlur={event => {
                const name = event.currentTarget.value.trim() || 'Reviewer'
                event.currentTarget.value = name
                if (name !== settings.reviewerName) set('reviewerName', name)
              }} /></label>
          </Card>
          <OpenRouterSettings />
          <Card title="Storage & Defaults">
            <div className="folio-setting-row">
              <span>{drafts} saved {drafts === 1 ? 'draft' : 'drafts'}</span>
              <button className="control" onClick={reset}>Reset Defaults</button>
            </div>
          </Card>
        </fieldset>
      </div>
    </main>
  )
}
