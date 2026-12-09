import { useTranslation } from '../../hooks/useSettings'
import { useEffect, useRef, useState } from 'react'
import { RenderThumbnail } from '../../../wailsjs/go/app/App'
import type { domain } from '../../../wailsjs/go/models'
import type { PageOperation } from '../../hooks/useDocument'

export type PageControls = {
  document: domain.DocumentView
  busy: boolean
  edit: (operation: PageOperation, ids?: string[]) => void
  show: (index: number) => void
}

type CardProps = PageControls & {
  index: number
  current?: boolean
  selected?: boolean
  toggle?: () => void
}

const pageDragType = 'application/x-folio-page'

function PageThumbnail({ preview, index }: { preview: string; index: number }) {
  const t = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [result, setResult] = useState<{ key: string; url: string }>()
  const key = `${preview}:${index}`

  useEffect(() => {
    const element = ref.current
    if (!element) return
    let active = true
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      void RenderThumbnail(preview, index).then(
        (url) => { if (active && url) setResult({ key, url }) },
        () => { if (active) setResult({ key, url: '' }) },
      )
    }, { rootMargin: '160px' })
    observer.observe(element)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [index, key, preview])

  return (
    <div className="folio-page-thumbnail" ref={ref}>
      {result?.key === key && (result.url
        ? <img src={result.url} alt="" draggable={false} />
        : <span>{t("Preview unavailable", "Voorbeeld niet beschikbaar")}</span>)}
    </div>
  )
}

export function PageCard({ document, busy, edit, show, index, current, selected, toggle }: CardProps) {
  const t = useTranslation()
  const id = document.pageIds[index]
  const [dropTarget, setDropTarget] = useState(false)
  const pageNumber = index + 1
  const label = t(`Page ${pageNumber}`, `Pagina ${pageNumber}`)
  const action = (operation: PageOperation) => edit(operation, [id])

  return (
    <article className="folio-page-card" data-active={current || selected || dropTarget}
      draggable={!busy}
      onDragStart={(event) => {
        event.dataTransfer.setData(pageDragType, id)
        event.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(event) => {
        if (busy || !event.dataTransfer.types.includes(pageDragType)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        setDropTarget(true)
      }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropTarget(false)
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes(pageDragType)) return
        event.preventDefault()
        setDropTarget(false)
        const from = event.dataTransfer.getData(pageDragType)
        if (!busy && from && from !== id) edit('reorder', [from, id])
      }}>
      {toggle
        ? <label className="folio-page-check">
            <input type="checkbox" checked={selected} onChange={toggle} disabled={busy} /> {label}
          </label>
        : null}
      <button className="folio-thumbnail-button" aria-label={toggle ? t(`Select page ${pageNumber}`, `Pagina ${pageNumber} selecteren`)
        : t(`View page ${pageNumber}`, `Pagina ${pageNumber} bekijken`)}
        aria-pressed={toggle ? selected : undefined}
        aria-current={current ? 'page' : undefined} disabled={busy}
        onClick={toggle ?? (() => show(index))}
        onDoubleClick={toggle ? () => show(index) : undefined}>
        <PageThumbnail preview={document.preview.id} index={index} />
      </button>
      <div className="folio-page-actions">
        {!toggle && <span>{label}</span>}
        {toggle && <button className="control icon-button" title={t("Rotate 90° counterclockwise", "90° linksom draaien")}
          aria-label={t(`Rotate page ${pageNumber} counterclockwise`, `Pagina ${pageNumber} linksom draaien`)} disabled={busy}
          onClick={() => action('rotate-left')}>↶</button>}
        <button className="control icon-button" title={t("Rotate 90° clockwise", "90° rechtsom draaien")}
          aria-label={t(`Rotate page ${pageNumber} clockwise`, `Pagina ${pageNumber} rechtsom draaien`)} disabled={busy}
          onClick={() => action('rotate-right')}>↷</button>
        <button className="control icon-button" title={t("Duplicate page", "Pagina dupliceren")}
          aria-label={t(`Duplicate page ${pageNumber}`, `Pagina ${pageNumber} dupliceren`)} disabled={busy}
          onClick={() => action('duplicate')}>⧉</button>
        <button className="control icon-button folio-delete" title={document.pageIds.length === 1
          ? t('Keep at least one page', 'Behoud minstens één pagina') : t('Delete page', 'Pagina verwijderen')}
          aria-label={t(`Delete page ${pageNumber}`, `Pagina ${pageNumber} verwijderen`)} disabled={busy || document.pageIds.length === 1}
          onClick={() => action('delete')}>×</button>
        {toggle && <button className="control" disabled={busy} onClick={() => show(index)}>{t("Edit page", "Pagina bewerken")}</button>}
      </div>
    </article>
  )
}

export function PagesTab({ current, ...controls }: PageControls & { current: number }) {
  const t = useTranslation()
  return <>
    <div className="folio-rail-pages">
      {controls.document.pageIds.map((id, index) => (
        <PageCard {...controls} current={index === current} index={index} key={id} />
      ))}
    </div>
    <footer><button className="control" disabled={controls.busy} onClick={() => controls.edit('blank')}>{t("Add Blank Page", "Lege pagina toevoegen")}</button></footer>
  </>
}

export function PageCardStyles() {
  return <style>{`
    .folio-page-card { min-width: 0; display: grid; gap: 8px; padding: 9px; border: 1px solid var(--color-border-hairline);
      border-radius: 8px; background: var(--color-surface); cursor: grab; }
    .folio-page-card[data-active="true"] { border-color: var(--color-accent); background: var(--color-accent-tint); }
    .folio-page-check { display: flex; align-items: center; gap: 6px; font-weight: 600; }
    .folio-page-check input { accent-color: var(--color-accent); }
    .folio-thumbnail-button { display: block; width: 100%; padding: 0; border: 0; border-radius: 4px; background: var(--color-surface-subtle); }
    .folio-page-thumbnail { height: 160px; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr);
      place-items: center; padding: 6px; color: var(--color-ink-muted); }
    .folio-page-thumbnail img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; background: var(--color-paper);
      box-shadow: var(--shadow-paper); pointer-events: none; }
    .folio-page-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px; }
    .folio-page-actions span { color: var(--color-ink-secondary); margin-inline-end: auto; font-size: 11px; }
    .folio-delete:hover:enabled { color: var(--color-danger); }
  `}</style>
}
