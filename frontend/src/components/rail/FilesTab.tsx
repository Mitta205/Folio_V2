import type { domain, storage } from '../../../wailsjs/go/models'

export type FileControls = {
  busy: boolean
  activeID?: string
  samples: domain.SampleDescriptor[]
  drafts: storage.DraftInfo[]
  open: () => void
  merge: () => void
  openSample: (id: string) => void
  openDraft: (id: string) => void
  deleteDraft: (id: string) => void
}

export function FilesTab(props: FileControls) {
  return (
    <div className="folio-files">
      <button className="control open-button" disabled={props.busy} onClick={props.open}>Open Local PDF</button>
      <button className="control" disabled={props.busy || !props.activeID} onClick={props.merge}>Merge PDF into Current</button>
      <h2>Sample PDFs</h2>
      {props.samples.map((sample) => (
        <button className="control folio-file-card" key={sample.id} disabled={props.busy} onClick={() => props.openSample(sample.id)}>
          <strong>{sample.title}</strong><span>{sample.category} · {sample.pageCount} pages</span>
        </button>
      ))}
      <h2>Auto-Saved Drafts ({props.drafts.length})</h2>
      {props.drafts.map((draft) => (
        <div className="folio-draft-card" key={draft.id}>
          <button className="control folio-file-card" disabled={props.busy || draft.id === props.activeID}
            aria-current={draft.id === props.activeID ? 'true' : undefined} onClick={() => props.openDraft(draft.id)}>
            <strong>{draft.title}</strong><span>{draft.pageCount} pages · {draft.editCount} edits</span>
          </button>
          {draft.id !== props.activeID && <button className="control icon-button folio-delete"
            title="Delete draft" aria-label={`Delete draft ${draft.title}`} disabled={props.busy}
            onClick={() => props.deleteDraft(draft.id)}>×</button>}
        </div>
      ))}
    </div>
  )
}
