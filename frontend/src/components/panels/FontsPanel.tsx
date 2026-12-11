import { useTranslation } from '../../hooks/useSettings'
import { useCallback, useEffect, useRef, useState } from 'react'
import { FontAudit, FontLibrary, RemoveStudioFont, UploadStudioFont } from '../../services/bridge'
import { domain } from '../../services/bridge'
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
    const registered: FontFace[] = []
    void FontAudit(preview).then(entries => {
      if (!active) return
      for (const entry of entries ?? []) {
        if (entry.status === 'Web') loadWebFont(entry.family)
        if (entry.status !== 'Local') continue
        for (const [alias, match] of Object.entries(entry.localFonts ?? {})) {
          if (!match) continue
          const sources = match.names.map(name => `local(${JSON.stringify(name)})`).join(', ')
          const face = new FontFace(alias, sources, {
            weight: match.style.includes('Bold') ? '700' : '400',
            style: match.style.includes('Italic') ? 'italic' : 'normal',
          })
          document.fonts.add(face)
          registered.push(face)
        }
      }
      setAudit({ preview, entries: entries ?? [] })
    }).catch(reason => {
      if (active) { setAudit({ preview, entries: [] }); report(reason) }
    })
    return () => {
      active = false
      for (const face of registered) document.fonts.delete(face)
    }
  }, [preview, report, revision])
  useEffect(() => {
    const registered: FontFace[] = []
    let active = true
    for (const asset of library) {
      const { family, name, aliases } = asset.font
      for (const alias of new Set([family, name, ...(aliases ?? [])])) {
        void Promise.resolve().then(() => studioFontFace(asset, alias).load()).then(loaded => {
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
type Translate = ReturnType<typeof useTranslation>

export function fontStyleLabel(style: string, t: Translate) {
  switch (style) {
    case 'Regular': return t(style, 'Normaal')
    case 'Bold': return t(style, 'Vet')
    case 'Italic': return t(style, 'Cursief')
    case 'Bold Italic': return t(style, 'Vet cursief')
    default: return style
  }
}

export function fontStatusLabel(status: string, t: Translate) {
  switch (status) {
    case 'Missing': return t(status, 'Ontbreekt')
    case 'Standard 14': return t(status, 'Standaard 14')
    case 'Local': return t(status, 'Lokaal')
    default: return status
  }
}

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

export function FontsPanel({ studio, open, substitute }: {
  studio: StudioFonts
  open: (family: string, installed?: boolean) => void
  substitute?: FontSubstitution
}) {
  const t = useTranslation()
  return <section className="folio-files folio-font-list" aria-label={t("Document fonts", "Documentlettertypen")}>
    <style>{`
      .folio-font-list article { display: grid; min-width: 0; gap: 5px; padding: 8px; overflow-wrap: anywhere;
        background: var(--color-surface-subtle); border: 1px solid var(--color-border-hairline); border-radius: 6px; }
      .folio-font-list p { margin: 0; color: var(--color-ink-secondary); }
      .folio-font-list small { color: var(--color-ink-secondary); }
      .folio-font-list .font-list-actions { display: flex; flex-wrap: wrap; gap: 4px; }
      .folio-font-list .font-list-actions button { padding-inline: 5px; }
      .folio-font-list .font-missing { color: var(--color-danger); }
    `}</style>
    <p>{studio.auditing ? t('Auditing document fonts…', 'Documentlettertypen controleren…') : <>
      {t(`${studio.entries.length} detected`, `${studio.entries.length} gevonden`)} · {studio.missing
        ? t(`${studio.missing} install needed`, `${studio.missing} moeten worden geïnstalleerd`) : t('All matched', 'Allemaal beschikbaar')}
    </>}</p>
    <button className="control" disabled={studio.pending} onClick={() => void studio.upload()}>{t("Upload .TTF / .OTF Font", ".TTF/.OTF-lettertype uploaden")}</button>
    {studio.entries.map(entry => <article key={entry.family}>
      <button className="control folio-file-card" onClick={() => open(entry.family)}
        style={{ fontFamily: JSON.stringify(entry.family) }}>{entry.family}</button>
      <small>{entry.names.join(' · ')}</small>
      <small className={entry.status === 'Missing' ? 'font-missing' : undefined}>
        {fontStatusLabel(entry.status, t)}{entry.embedded && t(' · Embedded', ' · Ingesloten')} · {entry.blocks} {t('blk', 'blokken')}
      </small>
      {entry.status === 'Missing' && <div className="font-list-actions">
        {entry.similar.slice(0, 2).map(family => <button key={family} className="control" disabled={!substitute || !entry.blocks}
          onClick={() => substitute?.(entry, family)}>{t(`Use ${family}`, `${family} gebruiken`)}</button>)}
      </div>}
      <button className="control" disabled={studio.pending} onClick={() => void studio.upload(entry)}>
        {entry.status === 'Studio' ? t('Replace TTF/OTF', 'TTF/OTF vervangen') : t('Bind TTF/OTF', 'TTF/OTF koppelen')}
      </button>
    </article>)}
    <h2>{t('Installed Studio Fonts', 'Geïnstalleerde Studio-lettertypen')} ({studio.library.length})</h2>
    {studio.library.map(({ font }) => <article key={font.id}>
      <button className="control folio-file-card" onClick={() => open(font.family, true)}>{font.family} · {fontStyleLabel(font.style, t)}</button>
      <button className="control" disabled={studio.pending} onClick={() => void studio.remove(font.id)}>{t("Remove", "Verwijderen")}</button>
    </article>)}
  </section>
}
