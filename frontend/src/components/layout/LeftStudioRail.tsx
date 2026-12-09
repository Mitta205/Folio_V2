import { useTranslation } from '../../hooks/useSettings'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { FilesTab } from '../rail/FilesTab'
import type { FileControls } from '../rail/FilesTab'
import { PagesTab } from '../rail/PagesTab'
import type { PageControls } from '../rail/PagesTab'
import { NotesTab } from '../rail/NotesTab'
import type { NumberedNote } from '../rail/NotesTab'

type Props = {
  files: FileControls
  pages: (PageControls & { current: number }) | null
  notes: NumberedNote[]
  fonts: ReactNode
  openNote: (note: NumberedNote) => void
}

export function LeftStudioRail({ files, pages, notes, fonts, openNote }: Props) {
  const t = useTranslation()
  const [tab, setTab] = useState<'pages' | 'files' | 'notes' | 'fonts'>('pages')
  const active = pages ? tab : 'files'

  return (
    <aside className="folio-rail" aria-label={t("Studio sidebar", "Studio-zijbalk")}>
      <style>{`
        .folio-rail { width: min(248px, 42vw); height: 100%; min-height: 0; display: flex; flex-direction: column;
          background: var(--color-surface); border-inline-end: 1px solid var(--color-border-hairline); }
        .folio-rail nav { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3px; padding: 10px 8px;
          border-bottom: 1px solid var(--color-border-hairline); }
        .folio-rail nav button { padding-inline: 2px; }
        .folio-rail button[aria-pressed="true"], .folio-file-card[aria-current="true"] {
          background: var(--color-accent-tint); color: var(--color-accent-ink); opacity: 1; }
        .folio-rail-pages, .folio-files { overflow: auto; min-height: 0; scrollbar-color: var(--scroll-thumb) transparent; }
        .folio-rail-pages { display: grid; align-content: start; gap: 10px; padding: 12px max(10px, calc((100% - 176px) / 2)); }
        .folio-rail-pages .folio-page-thumbnail { height: var(--rail-thumbnail-height, 172px); }
        :root[data-density="compact"] .folio-rail { --rail-thumbnail-height: 142px; }
        .folio-rail footer { padding: 10px 12px; margin-top: auto; border-top: 1px solid var(--color-border-hairline); }
        .folio-rail footer button { width: 100%; }
        .folio-files { display: grid; align-content: start; gap: 7px; padding: 12px; }
        .folio-files h2 { margin: 10px 0 2px; font-size: 12px; color: var(--color-ink-secondary); }
        .folio-files .folio-file-card { min-width: 0; display: grid; justify-items: start; justify-content: stretch;
          gap: 2px; padding: 7px 9px; text-align: start; white-space: normal; overflow-wrap: anywhere; }
        .folio-file-card span { font-size: 11px; font-weight: 400; color: var(--color-ink-secondary); }
        .folio-draft-card { display: flex; align-items: start; gap: 4px; }
        .folio-draft-card .folio-file-card { flex: 1; }
      `}</style>
      <nav aria-label={t("Sidebar views", "Zijbalkweergaven")}>
        <button className="control" aria-pressed={active === 'pages'} disabled={!pages} onClick={() => setTab('pages')}>{t("Pages", "Pagina’s")}</button>
        <button className="control" aria-pressed={active === 'notes'} disabled={!pages} onClick={() => setTab('notes')}>{t("Notes", "Notities")}</button>
        <button className="control" aria-pressed={active === 'fonts'} disabled={!pages} onClick={() => setTab('fonts')}>{t("Fonts", "Lettertypen")}</button>
        <button className="control" aria-pressed={active === 'files'} onClick={() => setTab('files')}>{t("Files", "Bestanden")}</button>
      </nav>
      {active === 'pages' && pages ? <PagesTab {...pages} />
        : active === 'notes' ? <NotesTab notes={notes} open={openNote} /> : active === 'fonts' ? fonts : <FilesTab {...files} />}
    </aside>
  )
}
