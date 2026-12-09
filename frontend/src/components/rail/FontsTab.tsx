import { useCallback, useEffect, useRef, useState } from 'react'
import { FontAudit, FontLibrary, RemoveStudioFont, UploadStudioFont } from '../../../wailsjs/go/app/App'
import { domain } from '../../../wailsjs/go/models'
import { reflowBlock } from '../canvas/TextBlockLayer'

export function studioFontFace(preview: domain.FontPreview, family: string) {
  const { font, data } = preview
  const bytes = Uint8Array.from(atob(data), value => value.charCodeAt(0))
  return new FontFace(family, bytes.buffer, {
    weight: font.style.includes('Bold') ? '700' : '400',
    style: font.style.includes('Italic') ? 'italic' : 'normal',
  })
}

export function loadWebFont(family: string) {
  const href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}&display=swap`
  if ([...document.querySelectorAll<HTMLLinkElement>('link[data-folio-font]')].some(link => link.href === href)) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  link.dataset.folioFont = ''
  document.head.append(link)
}

export function useStudioFonts(preview: string | undefined, report: (reason: unknown) => void) {
  const [library, setLibrary] = useState<domain.FontPreview[]>([])
  const [audit, setAudit] = useState<{ preview: string; entries: domain.FontAuditEntry[] }>()
  const [revision, setRevision] = useState(0)
  const [pending, setPending] = useState(false)
  const [selection, select] = useState<{ family: string; installed: boolean }>()
  const locked = useRef(false)
  const refresh = useCallback(async () => {
    setLibrary(await FontLibrary() ?? [])
    setRevision(current => current + 1)
  }, [])
  useEffect(() => {
    let active = true
    void FontLibrary().then(assets => { if (active) setLibrary(assets ?? []) }).catch(report)
    return () => { active = false }
  }, [report])
  useEffect(() => {
    if (!preview) return
    let active = true
    void FontAudit(preview).then(entries => {
      if (!active) return
      for (const entry of entries ?? []) if (entry.status === 'Web') loadWebFont(entry.family)
      setAudit({ preview, entries: entries ?? [] })
    }).catch(reason => {
      if (active) { setAudit({ preview, entries: [] }); report(reason) }
    })
    return () => { active = false }
  }, [preview, report, revision])
  useEffect(() => {
    const registered: FontFace[] = []
    let active = true
    for (const asset of library) {
      const { family, name, aliases } = asset.font
      for (const alias of new Set([family, name, ...(aliases ?? [])])) {
        const face = studioFontFace(asset, alias)
        void face.load().then(loaded => {
          if (!active) return
          document.fonts.add(loaded)
          registered.push(loaded)
        }).catch(reason => { if (active) report(reason) })
      }
    }
    return () => {
      active = false
      for (const face of registered) document.fonts.delete(face)
    }
  }, [library, report])
  const change = async (action: () => Promise<boolean | void>) => {
    if (locked.current) return false
    locked.current = true
    setPending(true)
    try {
      if (await action() === false) return false
      await refresh()
      return true
    }
    catch (reason) { report(reason); return false }
    finally { locked.current = false; setPending(false) }
  }
  const entries = audit?.preview === preview ? audit?.entries ?? [] : []
  return {
    entries, library, pending, selection, select, auditing: !!preview && audit?.preview !== preview,
    missing: entries.filter(entry => entry.status === 'Missing').length,
    installed: [...new Set(library.map(asset => asset.font.family))],
    recommended: [...new Set(entries.filter(entry => entry.status === 'Missing').flatMap(entry => entry.similar ?? []))],
    upload: (entry?: domain.FontAuditEntry) => change(() => UploadStudioFont(entry ? [entry.family, ...entry.names] : [])),
    remove: (id: string) => change(() => RemoveStudioFont(id)),
    change,
  }
}

export type StudioFonts = ReturnType<typeof useStudioFonts>
export type FontSubstitution = (entry: domain.FontAuditEntry, family: string) => void

const coreFonts = ['Helvetica', 'Times-Roman', 'Courier', 'Arial', 'Georgia', 'Consolas']

export function prepareFontChoice(family: string) {
  if (!coreFonts.includes(family)) loadWebFont(family)
}

export function fontSubstitution(blocks: domain.TextBlock[][], entry: domain.FontAuditEntry, family: string) {
  prepareFontChoice(family)
  const names = new Set([entry.family, ...entry.names])
  return blocks.flat().filter(block => block.text && block.style.font !== family && names.has(block.style.font)).map(block =>
    reflowBlock(domain.TextBlock.createFrom({ ...block, isModified: true, style: { ...block.style, font: family } })))
}

export function FontsTab({ studio, open, substitute }: {
  studio: StudioFonts
  open: (family: string, installed?: boolean) => void
  substitute?: FontSubstitution
}) {
  return <section className="folio-files folio-font-list" aria-label="Document fonts">
    <style>{`
      .folio-font-list article { display: grid; min-width: 0; gap: 5px; padding: 8px; overflow-wrap: anywhere;
        background: var(--color-surface-subtle); border: 1px solid var(--color-border-hairline); border-radius: 6px; }
      .folio-font-list p { margin: 0; color: var(--color-ink-secondary); }
      .folio-font-list small { color: var(--color-ink-secondary); }
      .folio-font-list .font-list-actions { display: flex; flex-wrap: wrap; gap: 4px; }
      .folio-font-list .font-list-actions button { padding-inline: 5px; }
      .folio-font-list .font-missing { color: var(--color-danger); }
    `}</style>
    <p>{studio.auditing ? 'Auditing document fonts…' : `${studio.entries.length} detected · ${studio.missing ? `${studio.missing} install needed` : 'All matched'}`}</p>
    <button className="control" disabled={studio.pending} onClick={() => void studio.upload()}>Upload .TTF / .OTF Font</button>
    {studio.entries.map(entry => <article key={entry.family}>
      <button className="control folio-file-card" onClick={() => open(entry.family)}
        style={{ fontFamily: JSON.stringify(entry.family) }}>{entry.family}</button>
      <small>{entry.names.join(' · ')}</small>
      <small className={entry.status === 'Missing' ? 'font-missing' : undefined}>
        {entry.status}{entry.embedded ? ' · Embedded' : ''} · {entry.blocks} blk
      </small>
      {entry.status === 'Missing' && <div className="font-list-actions">
        {entry.similar.slice(0, 2).map(family => <button key={family} className="control" disabled={!substitute || !entry.blocks}
          onClick={() => substitute?.(entry, family)}>Use {family}</button>)}
      </div>}
      <button className="control" disabled={studio.pending} onClick={() => void studio.upload(entry)}>
        {entry.status === 'Studio' ? 'Replace TTF/OTF' : 'Bind TTF/OTF'}
      </button>
    </article>)}
    <h2>Installed Studio Fonts ({studio.library.length})</h2>
    {studio.library.map(({ font }) => <article key={font.id}>
      <button className="control folio-file-card" onClick={() => open(font.family, true)}>{font.family} · {font.style}</button>
      <button className="control" disabled={studio.pending} onClick={() => void studio.remove(font.id)}>Remove</button>
    </article>)}
  </section>
}
