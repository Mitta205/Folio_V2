import { useEffect, useRef, useState } from 'react'
import {
  DeriveRegularFont, DownloadHybridFont, DownloadStudioFont, ExtractFontGlyphs, FontCharacters,
  PreviewHybridFont, ReopenFontFamily, SaveHybridFont,
} from '../../../wailsjs/go/app/App'
import type { domain } from '../../../wailsjs/go/models'
import { studioFontFace } from '../rail/FontsTab'
import type { StudioFonts } from '../rail/FontsTab'
import { GlyphMatrix } from './GlyphMatrix'

const styles = ['Regular', 'Bold', 'Italic', 'Bold Italic'] as const

type Props = {
  studio: StudioFonts
  preview?: string
  busy: boolean
  report: (reason: unknown) => void
  open: () => void
  demo: () => void
  back: () => void
}

export function FontsWorkspace({ studio, preview, busy, report, open, demo, back }: Props) {
  const choice = studio.selection
  const selectedDoc = !choice?.installed && studio.entries.find(entry => entry.family === choice?.family)
  const selectedStudio = choice?.installed && studio.installed.includes(choice.family) ? choice.family : ''
  const entry = selectedDoc || (!selectedStudio ? studio.entries[0] : undefined)
  const stored = selectedStudio || (!entry ? studio.installed[0] : '')
  const family = entry?.family ?? stored ?? ''
  const id = `${preview ?? ''}/${stored ? 'studio' : 'document'}/${family}`
  return <main className="folio-forge" aria-label="Hybrid Font Forge">
    <ForgeStyles />
    <header className="forge-header">
      <h2>Hybrid Font Forge</h2>
      <div className="forge-actions">
        <button className="control" disabled={studio.pending} onClick={() => void studio.upload()}>Upload .TTF/.OTF</button>
        <button className="control" disabled={busy} onClick={demo}>Load Custom-Font Demo PDF</button>
        <button className="control" disabled={busy} onClick={open}>Open Local PDF</button>
        <button className="control" onClick={back}>Back to Editor</button>
      </div>
    </header>
    <div className="forge-body">
      <aside className="forge-nav" aria-label="Font families">
        <h3>Document fonts</h3>
        {studio.auditing && <p role="status">Auditing document fonts…</p>}
        {!studio.auditing && !studio.entries.length && <p>No document fonts detected.</p>}
        {studio.entries.map(item => <button key={item.family} className="control forge-family" aria-pressed={item === entry}
          onClick={() => studio.select({ family: item.family, installed: false })}>
          <strong>{item.family}</strong><small>{item.status}{item.embedded ? ' · Embedded' : ''}</small>
        </button>)}
        <h3>Installed Studio fonts</h3>
        {studio.installed.map(name => <button key={name} className="control forge-family" aria-pressed={name === stored}
          onClick={() => studio.select({ family: name, installed: true })}>{name}</button>)}
      </aside>
      {family
        ? <ForgeFamily key={id} {...{ studio, family, preview, stored, report }} entry={entry} />
        : <section className="forge-content"><p>Open a PDF or upload a font to inspect its glyphs.</p></section>}
    </div>
  </main>
}

function ForgeFamily({ studio, family, preview, stored, report, entry }: {
  studio: StudioFonts
  family: string
  preview?: string
  stored?: string
  report: Props['report']
  entry?: domain.FontAuditEntry
}) {
  const [extracted, setExtracted] = useState<domain.HybridFontFamily>()
  const [style, setStyle] = useState<(typeof styles)[number]>('Regular')
  const [characters, setCharacters] = useState('')
  const [thickness, setThickness] = useState(0)
  const [size, setSize] = useState(42)
  const [sample, setSample] = useState('MERIDIAN BRAND & DESIGN')
  const [face, setFace] = useState<FontFace>()
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const active = useRef(true)
  const locked = useRef(false)
  const installed = studio.library.filter(asset => asset.font.family === family)
  const originalFace = installed.find(asset => asset.font.style === style)
  const installedPreview = stored ? originalFace : undefined
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  useEffect(() => {
    let current = true
    void FontCharacters().then(value => { if (current) setCharacters(value) }).catch(report)
    if (stored) void ReopenFontFamily(stored).then(value => { if (current) setExtracted(value) }).catch(report)
    return () => { current = false }
  }, [report, stored])
  useEffect(() => {
    const storedFace = installedPreview && thickness === 0 ? installedPreview : undefined
    const compilable = extracted?.styles.some(variant => variant.glyphs?.length) ? extracted : undefined
    if (!storedFace && !compilable) return
    let current = true
    let registered: FontFace | undefined
    const timeout = window.setTimeout(() => {
      const load = storedFace ? Promise.resolve(storedFace) : compilable && PreviewHybridFont(compilable, style, thickness)
      if (!load) return
      void load.then(asset => studioFontFace(asset, 'FolioForgeTypeTester').load()).then(loaded => {
        if (!current) return
        registered = loaded
        document.fonts.add(loaded)
        setFace(loaded)
      }).catch(reason => { if (current) report(reason) })
    }, 140)
    return () => {
      current = false
      window.clearTimeout(timeout)
      if (registered) document.fonts.delete(registered)
    }
  }, [extracted, installedPreview, report, style, thickness])
  const run = async (label: string, action: () => Promise<boolean | void>) => {
    if (locked.current) return
    locked.current = true
    setPending(true)
    setNotice('')
    try { if (await action() !== false && active.current) setNotice(label) }
    catch (reason) { if (active.current) report(reason) }
    finally { locked.current = false; if (active.current) setPending(false) }
  }
  const selectedVariant = extracted?.styles.find(variant => variant.style === style)
  const ready = !!extracted?.styles.some(variant => variant.glyphs?.length)
  const lockedUI = pending || studio.pending
  return <section className="forge-content" aria-label={family}>
    <div className="forge-title"><h3>{family}</h3>
      {entry && <p>{entry.names.join(' · ')} · {entry.blocks} blocks</p>}</div>
    <div className="forge-actions" aria-label="Font styles">
      {styles.map(value => {
        const variant = extracted?.styles.find(item => item.style === value)
        return <button key={value} className="control" aria-pressed={style === value} onClick={() => setStyle(value)}>
          {value}{variant ? ` · ${variant.glyphs.length} glyphs` : ''}
        </button>
      })}
      {!!selectedVariant?.stem && <output>Stem {Math.round(selectedVariant.stem)}u</output>}
    </div>
    <div className="forge-actions" aria-label="Font actions">
      {!stored && <button className="control" disabled={lockedUI || !preview} onClick={() => void run('Glyph extraction complete', async () => {
        if (preview) setExtracted(await ExtractFontGlyphs(preview, family))
      })}>Extract Glyphs</button>}
      <button className="control" disabled={lockedUI || !ready} onClick={() => void run('Regular outlines derived', async () => {
        if (extracted) {
          setExtracted(await DeriveRegularFont(extracted))
          setStyle('Regular')
        }
      })}>Derive Regular from Bold/Italic</button>
      <button className="control forge-primary" disabled={lockedUI || !ready} onClick={() => void run('Saved and activated in the editor', () =>
        studio.change(async () => { if (extracted) await SaveHybridFont(extracted, thickness, entry?.names ?? []) })
      )}>Save &amp; Activate in Editor</button>
      <button className="control" disabled={lockedUI || !ready && !installedPreview} onClick={() => void run('Font downloaded', () =>
        stored && thickness === 0 && installedPreview ? DownloadStudioFont(family, installedPreview.font.id)
          : extracted ? DownloadHybridFont(extracted, style, thickness, false) : Promise.resolve(false)
      )}>{stored && thickness === 0 && installedPreview?.font.format === 'ttf' ? 'Download .TTF' : 'Download .OTF'}</button>
      <button className="control" disabled={lockedUI || !ready && !stored} onClick={() => void run('Font family downloaded', () =>
        stored && thickness === 0 ? DownloadStudioFont(family, '')
          : extracted ? DownloadHybridFont(extracted, style, thickness, true) : Promise.resolve(false)
      )}>Download Family</button>
    </div>
    {pending && <p role="status">Working…</p>}
    {notice && !pending && <p role="status">{notice}</p>}
    {!ready && !pending && extracted && <p>No recoverable outlines were found for this font.</p>}
    {(ready || installedPreview) && <section className="forge-tester" aria-label="Type Tester">
      <div className="forge-title"><h3>Type Tester</h3></div>
      <div className="forge-actions">
        <label>Font size <input type="range" min="14" max="96" value={size} onChange={event => setSize(Number(event.target.value))} /> <output>{size}px</output></label>
        <label>Vector Stroke Thickness <input type="range" min="-20" max="40" value={thickness}
          onChange={event => setThickness(Number(event.target.value))} disabled={!ready} /> <output>{thickness}u</output></label>
      </div>
      <textarea aria-label="Type Tester text" value={sample} onChange={event => setSample(event.target.value)}
        style={{ fontSize: size, fontFamily: face?.family, fontWeight: face?.weight, fontStyle: face?.style }} />
    </section>}
    {extracted && <GlyphMatrix {...{ characters, style, face }} family={extracted} />}
  </section>
}

function ForgeStyles() {
  return <style>{`
    .folio-forge { grid-row: 3; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); color: var(--color-ink); }
    .forge-header, .forge-actions, .forge-title { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
    .forge-header { justify-content: space-between; padding: 12px 20px; background: var(--color-surface);
      border-block-end: 1px solid var(--color-border-hairline); }
    .forge-header h2, .folio-forge h3 { margin: 0; font-family: var(--font-display); }
    .forge-body { display: grid; grid-template-columns: minmax(155px, 240px) minmax(0, 1fr); min-height: 0; }
    .forge-nav { overflow: auto; padding: 14px; display: grid; align-content: start; gap: 7px;
      background: var(--color-surface); border-inline-end: 1px solid var(--color-border-hairline); }
    .forge-nav h3 { margin-block: 8px 2px; font-size: 12px; }
    .forge-family { display: grid; justify-items: start; justify-content: stretch; min-width: 0; padding-block: 7px; text-align: start; white-space: normal; }
    .forge-family small, .forge-title p, .folio-forge p, .forge-actions output { color: var(--color-ink-secondary); margin: 0; }
    .forge-content { min-width: 0; overflow: auto; display: grid; align-content: start; gap: 14px; padding: 20px; }
    .forge-title { align-items: baseline; }
    .folio-forge .control[aria-pressed="true"] { background: var(--color-accent-tint);
      border-color: var(--color-accent); color: var(--color-accent-ink); }
    .folio-forge .forge-primary { background: var(--color-accent); color: var(--color-on-accent); }
    .forge-tester { display: grid; gap: 8px; max-width: 100%; padding: 14px; background: var(--color-surface);
      border: 1px solid var(--color-border-hairline); border-radius: 8px; }
    .forge-tester label { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
    .forge-tester input { accent-color: var(--color-accent); }
    .forge-tester textarea { width: 100%; min-height: 120px; resize: vertical; padding: 8px;
      color: var(--color-ink); background: var(--color-surface-subtle); border: 1px solid var(--color-border-hairline); border-radius: 6px; }
  `}</style>
}
