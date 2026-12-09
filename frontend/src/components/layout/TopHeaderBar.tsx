import { useTranslation } from '../../hooks/useSettings'
import { useRef, useState } from 'react'

export type Mode = 'edit' | 'annotate' | 'insert' | 'organize' | 'fonts' | 'settings'

type Props = {
  title?: string
  mode: Mode
  busy: boolean
  missingFonts: number
  saveStatus?: string
  onModeChange: (mode: Mode) => void
  onRename: (title: string) => void
  retrySave?: () => void
  onExport: () => void
}

export function TopHeaderBar({ title, mode, busy, missingFonts, saveStatus, onModeChange, onRename, retrySave, onExport }: Props) {
  const t = useTranslation()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const cancelled = useRef(false)

  return (
    <header className="top-header">
      <style>{`
        .folio-title-group { min-width: 0; display: flex; align-items: center; gap: 8px; margin-inline-end: auto; }
        .folio-title-group .document-title { text-align: start; color: var(--color-ink); background: transparent;
          border-block: 0; border-inline-end: 0; border-inline-start: 1px solid var(--color-border-hairline); }
        .folio-title-group input.document-title { width: min(320px, 30vw); padding-block: 4px; background: var(--color-surface-subtle); }
        .folio-save-status { color: var(--color-ink-secondary); font-size: 11px; white-space: nowrap; }
        .folio-mode-nav { display: flex; flex: none; gap: 4px; }
        .folio-mode-nav button[aria-pressed="true"] { border-color: var(--color-accent);
          color: var(--color-accent-ink); background: var(--color-accent-tint); }
        .folio-mode-nav .font-count { color: var(--color-danger); font-family: var(--font-mono); }
        .folio-export { background: var(--color-accent); color: var(--color-on-accent); white-space: nowrap; }
        .folio-export:hover:not(:disabled) { background: var(--color-accent-hover); }
        @media (max-width: 760px) {
          .top-header { gap: 8px; padding-inline: 8px; }
          .top-header .brand span { display: none; }
          .folio-title-group { gap: 4px; }
          .folio-mode-nav { flex: 0 1 auto; min-width: 0; overflow-x: auto;
            scrollbar-width: thin; scrollbar-color: var(--scroll-thumb) transparent; }
          .folio-mode-nav .control { flex: none; padding-inline: 5px; }
        }
      `}</style>
      <div className="brand">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M7 3.5h7.5L19 8v12.5H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z" />
          <path d="M14 3.5V8h5M9 12h6m-6 4h4" />
        </svg>
        <span>Folio</span>
      </div>
      <div className="folio-title-group">
        {editing && title ? <input className="document-title" aria-label={t("Document title", "Documenttitel")} autoFocus value={name}
          onFocus={(event) => event.currentTarget.select()} onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            setEditing(false)
            const value = name.trim()
            if (!cancelled.current && value && value !== title) onRename(value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') cancelled.current = true
            else if (event.key !== 'Enter') return
            event.preventDefault()
            event.currentTarget.blur()
          }} />
          : title ? <button className="document-title" disabled={busy} title={t(`Rename ${title}`, `${title} hernoemen`)}
            onClick={() => { cancelled.current = false; setName(title); setEditing(true) }}>{title}</button>
            : <h1 className="document-title">{t("Precision PDF Studio", "Studio voor PDF-bewerking")}</h1>}
        {retrySave
          ? <button className="control folio-save-status" title={t("Retry saving draft", "Concept opnieuw proberen op te slaan")} disabled={busy} onClick={retrySave}>{saveStatus}</button>
          : <span className="folio-save-status" role="status">{saveStatus}</span>}
      </div>
      <nav className="folio-mode-nav" aria-label={t("Studio modes", "Werkmodi")}>
        <button className="control" aria-pressed={mode === 'edit'} onClick={() => onModeChange('edit')}>{t("Edit", "Bewerken")}</button>
        <button className="control" aria-pressed={mode === 'annotate'} disabled={!title} onClick={() => onModeChange('annotate')}>{t("Annotate", "Annoteren")}</button>
        <button className="control" aria-pressed={mode === 'insert'} disabled={!title} onClick={() => onModeChange('insert')}>{t("Sign & Insert", "Ondertekenen en invoegen")}</button>
        <button className="control" aria-pressed={mode === 'organize'} disabled={!title} onClick={() => onModeChange('organize')}>{t("Organize", "Ordenen")}</button>
        <button className="control" aria-pressed={mode === 'fonts'} onClick={() => onModeChange('fonts')}>
          {t("Fonts", "Lettertypen")}{missingFonts > 0 && <span className="font-count"
            title={t(`${missingFonts} missing fonts`, `${missingFonts} ontbrekende lettertypen`)}>{missingFonts}</span>}
        </button>
        <button className="control" aria-pressed={mode === 'settings'} onClick={() => onModeChange('settings')}>{t("Settings", "Instellingen")}</button>
      </nav>
      <button className="control folio-export" disabled={busy || !title} onClick={onExport}>{t("Export PDF", "PDF exporteren")}</button>
    </header>
  )
}
