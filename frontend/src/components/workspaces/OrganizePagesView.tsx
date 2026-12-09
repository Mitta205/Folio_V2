import { useTranslation } from '../../hooks/useSettings'
import { useState } from 'react'
import { PageCard } from '../rail/PagesTab'
import type { PageControls } from '../rail/PagesTab'

type Props = PageControls & {
  merge: () => void
  extract: (ids: string[]) => void
}

export function OrganizePagesView({ merge, extract, ...controls }: Props) {
  const t = useTranslation()
  const [selected, setSelected] = useState<string[]>([])
  const { document, busy, edit } = controls
  const selection = document.pageIds.filter((id) => selected.includes(id))
  const allSelected = selection.length === document.pageIds.length

  const toggle = (id: string) => {
    setSelected(selection.includes(id) ? selection.filter((page) => page !== id) : [...selection, id])
  }

  return (
    <main className="folio-organize" aria-label={t("Organize pages", "Pagina’s ordenen")} aria-busy={busy}>
      <style>{`
        .folio-organize { min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr);
          container-type: inline-size; }
        .folio-organize header { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; padding: 10px 16px;
          background: var(--color-surface-subtle); border-bottom: 1px solid var(--color-border-hairline); }
        .folio-organize h1 { margin: 0 8px 0 0; font: 700 15px var(--font-display); }
        .folio-organize header span { margin-inline-end: auto; color: var(--color-ink-secondary); }
        .folio-organize-grid { display: grid; align-content: start; grid-template-columns: repeat(2, minmax(0, 1fr));
          overflow: auto; gap: 14px; padding: 16px; scrollbar-color: var(--scroll-thumb) transparent; }
        .folio-organize .folio-page-thumbnail { height: clamp(150px, 30vh, 260px); }
        @container (min-width: 760px) { .folio-organize-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
        @container (min-width: 1050px) { .folio-organize-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
        @container (min-width: 1350px) { .folio-organize-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
      `}</style>
      <header>
        <h1>{t("Organize Pages", "Pagina’s ordenen")}</h1>
        <span>{document.pageIds.length} {t("pages", "pagina’s")}{selection.length > 0 && t(` · ${selection.length} selected`, ` · ${selection.length} geselecteerd`)}</span>
        <button className="control" disabled={busy} onClick={() => setSelected(allSelected ? [] : document.pageIds)}>
          {allSelected ? t('Clear selection', 'Selectie wissen') : t('Select all', 'Alles selecteren')}
        </button>
        {selection.length > 0 && !allSelected && (
          <button className="control" disabled={busy} onClick={() => setSelected([])}>{t("Clear selection", "Selectie wissen")}</button>
        )}
        <button className="control" disabled={busy} onClick={() => edit('blank')}>{t("Insert Blank", "Lege pagina invoegen")}</button>
        <button className="control" disabled={busy} onClick={merge}>{t("Merge PDF", "PDF samenvoegen")}</button>
        {selection.length > 0 && <>
          <button className="control" disabled={busy} onClick={() => edit('rotate-right', selection)}>{t("Rotate 90°", "90° draaien")}</button>
          <button className="control open-button" disabled={busy} onClick={() => extract(selection)}>{t('Extract', 'Extraheren')} ({selection.length})</button>
          <button className="control folio-delete" disabled={busy || allSelected}
            title={allSelected ? t('Keep at least one page', 'Behoud minstens één pagina') : undefined} onClick={() => edit('delete', selection)}>{t("Delete", "Verwijderen")}</button>
        </>}
      </header>
      <div className="folio-organize-grid">
        {document.pageIds.map((id, index) => (
          <PageCard {...controls} key={id} index={index} selected={selection.includes(id)} toggle={() => toggle(id)} />
        ))}
      </div>
    </main>
  )
}
