import { useTranslation } from '../../hooks/useSettings'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { toast } from 'sonner'
import { SetOpenRouterModel } from '../../services/bridge'
import { domain } from '../../services/bridge'
import { accents, densities, themes } from '../../hooks/useSettings'
import { errorMessage } from '../../services/bridge'
import { AIModelPicker, OpenRouterConnection, useOpenRouter } from '../inspector/OpenRouterControls'
import { useAppearance } from '../../store/appearance'

type Props = {
  settings: domain.StudioPreferences
  drafts: number
  busy: boolean
  change: (settings: domain.StudioPreferences) => void
  reset: () => void
}

function SettingSelect({ label, value, options, change }: {
  label: string
  value: string | number
  options: readonly (readonly [string | number, string])[]
  change: (value: string) => void
}) {
  return <label>{label}<select aria-label={label} value={value} onChange={(event) => change(event.target.value)}>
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
  const t = useTranslation()
  const router = useOpenRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const chooseModel = async (model: string) => {
    setSaving(true); setError('')
    try { await SetOpenRouterModel(model); await router.refresh() }
    catch (reason) {
      const message = errorMessage(reason)
      setError(message)
      toast.error(t('Could not save the default AI model.', 'Het standaard AI-model kon niet worden opgeslagen.'), { description: message })
    }
    finally { setSaving(false) }
  }
  return <Card title={t("OpenRouter API Connection", "OpenRouter API-verbinding")}>
    <OpenRouterConnection router={router} showStatus />
    {router.status && <AIModelPicker label={t("Default AI model", "Standaard AI-model")} value={router.status.defaultModel}
      disabled={saving} onChange={model => void chooseModel(model)} />}
    {error && <span role="alert">{error}</span>}
  </Card>
}

export function SettingsWorkspace({ settings, drafts, busy, change, reset }: Props) {
  const t = useTranslation()
  const { followSystem, setFollowSystem } = useAppearance()
  const set = <K extends keyof Omit<domain.StudioPreferences, 'convertValues'>>(key: K, value: domain.StudioPreferences[K]) => {
    change(domain.StudioPreferences.createFrom({ ...settings, [key]: value }))
  }
  const appearance = (key: keyof domain.StudioSettings, value: string) => {
    set('appearance', { ...settings.appearance, [key]: value })
  }

  return (
    <main className="folio-settings" aria-label={t("Studio settings", "Studio-instellingen")} aria-busy={busy}>
      <style>{`
        .folio-settings { min-height: 0; overflow: auto; scrollbar-color: var(--scroll-thumb) transparent; }
        .folio-settings-content { max-width: 768px; margin: auto; padding: 22px 18px; display: grid; gap: 16px; }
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
        <fieldset disabled={busy} style={{ border: 0, padding: 0, background: 'transparent', gap: 16 }}>
          <Card title={t("Appearance & Look", "Uiterlijk")}>
            <SettingSelect label={t('Language', 'Taal')} value={settings.language} options={[[ 'en', 'English'], ['nl', 'Nederlands']]}
              change={value => set('language', value)} />
            <SettingSelect label={t("Theme", "Thema")} value={followSystem ? 'system' : settings.appearance.theme}
              options={[...themes.map(([id, en, nl]) => [id, t(en, nl)] as const), ['system', t('System', 'Systeem')]]}
              change={value => {
                setFollowSystem(value === 'system')
                if (value !== 'system') appearance('theme', value)
              }} />
            <SettingSelect label={t("Accent color", "Accentkleur")} value={settings.appearance.accent} options={accents.map(([id, en, nl]) => [id, t(en, nl)])}
              change={(value) => appearance('accent', value)} />
            <SettingSelect label={t("Interface density", "Interfacedichtheid")} value={settings.appearance.density} options={densities.map(([id, en, nl]) => [id, t(en, nl)])}
              change={(value) => appearance('density', value)} />
            <SettingCheck label={t("Canvas Dot Grid", "Stippenraster op het canvas")} checked={settings.dotGrid} change={(value) => set('dotGrid', value)} />
            <SettingCheck label={t("Page Paper Shadows", "Paginaschaduw")} checked={settings.paperShadows} change={(value) => set('paperShadows', value)} />
            <SettingCheck label={t("Page Dimension Captions", "Pagina-afmetingen tonen")} checked={settings.dimensions} change={(value) => set('dimensions', value)} />
          </Card>
          <Card title={t("Editor, Zoom & History", "Editor, zoom en geschiedenis")}>
            <SettingSelect label={t("Default Startup Zoom", "Zoom bij opstarten")} value={settings.startupZoom}
              options={[[75, '75%'], [100, '100%'], [115, '115%'], [125, '125%'], [150, '150%'], ['fit', t('Fit Page Width', 'Aan paginabreedte aanpassen')]]}
              change={(value) => set('startupZoom', value)} />
            <SettingSelect label={t("Zoom Button Step", "Zoomstap")} value={settings.zoomStep} options={[[10, '10%'], [15, '15%'], [25, '25%']]}
              change={(value) => set('zoomStep', Number(value))} />
            <SettingSelect label={t("Max Undo History Steps", "Maximaal aantal stappen")} value={settings.historyLimit} options={[[25, '25'], [50, '50'], [80, '80'], [100, '100']]}
              change={(value) => set('historyLimit', Number(value))} />
            <SettingSelect label={t("Auto-Save Interval", "Interval voor automatisch opslaan")} value={settings.autosaveMs} options={[[600, '0.6s'], [2000, '2s'], [5000, '5s']]}
              change={(value) => set('autosaveMs', Number(value))} />
            <SettingCheck label={t("Show On-Screen History Panel", "Geschiedenispaneel tonen")} checked={settings.showHistory} change={(value) => set('showHistory', value)} />
            <label>{t("Default Reviewer Name", "Standaardnaam beoordelaar")}<input className="reviewer-name" key={settings.reviewerName} maxLength={60}
              defaultValue={settings.reviewerName} onKeyDown={event => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }} onBlur={event => {
                const name = event.currentTarget.value.trim() || 'Reviewer'
                event.currentTarget.value = name
                if (name !== settings.reviewerName) set('reviewerName', name)
              }} /></label>
          </Card>
          <OpenRouterSettings />
          <Card title={t("Storage & Defaults", "Opslag en standaardinstellingen")}>
            <div className="folio-setting-row">
              <span>{drafts === 1 ? t('1 saved draft', '1 opgeslagen concept') : t(`${drafts} saved drafts`, `${drafts} opgeslagen concepten`)}</span>
              <button className="control" onClick={() => { setFollowSystem(false); reset() }}>{t("Reset Defaults", "Standaardinstellingen herstellen")}</button>
            </div>
          </Card>
        </fieldset>
      </div>
    </main>
  )
}
