import { useTranslation } from '../../hooks/useSettings'
import type { domain, storage } from '../../services/bridge'

export type FileControls = {
  busy: boolean
  activeID?: string
  drafts: storage.DraftInfo[]
  open: () => void
  merge: () => void
  openDraft: (id: string) => void
  deleteDraft: (id: string) => void
  samples: domain.SampleDescriptor[]
  openSample: (id: string) => void
}

export function FilesPanel(props: FileControls) {
  const t = useTranslation()
  return (
    <div className="folio-files">
      <button className="control open-button" disabled={props.busy} onClick={props.open}>{t("Open Local PDF", "Lokale PDF openen")}</button>
      <button className="control" disabled={props.busy || !props.activeID} onClick={props.merge}>{t("Merge PDF into Current", "PDF toevoegen aan huidig document")}</button>
      <h2>{t('Auto-Saved Drafts', 'Automatisch opgeslagen concepten')} ({props.drafts.length})</h2>
      {props.drafts.map((draft) => (
        <div className="folio-draft-card" key={draft.id}>
          <button className="control folio-file-card" disabled={props.busy || draft.id === props.activeID}
            aria-current={draft.id === props.activeID ? 'true' : undefined} onClick={() => props.openDraft(draft.id)}>
            <strong>{draft.title}</strong><span>{t(`${draft.pageCount} pages · ${draft.editCount} edits`, `${draft.pageCount} pagina’s · ${draft.editCount} bewerkingen`)}</span>
          </button>
          {draft.id !== props.activeID && <button className="control icon-button folio-delete"
            title={t("Delete draft", "Concept verwijderen")} aria-label={t(`Delete draft ${draft.title}`, `Concept ${draft.title} verwijderen`)} disabled={props.busy}
            onClick={() => props.deleteDraft(draft.id)}>×</button>}
        </div>
      ))}
      {!!props.samples.length && <h2>{t('Examples', 'Voorbeelden')}</h2>}
      {props.samples.map(sample => <button key={sample.id} className="control folio-file-card" disabled={props.busy}
        onClick={() => props.openSample(sample.id)}><strong>{sample.title}</strong>
        <span>{sample.pageCount} {t('pages', 'pagina’s')}</span></button>)}
    </div>
  )
}
