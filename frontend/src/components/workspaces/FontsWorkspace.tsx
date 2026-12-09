import { useTranslation } from '../../hooks/useSettings'
import { useEffect, useRef, useState } from 'react'
import {
  BeginGlyphSynthesis, DeriveRegularFont, DownloadHybridFont, DownloadStudioFont, ExtractFontGlyphs, FontCharacters,
  PreviewHybridFont, ReopenFontFamily, SaveHybridFont, StopGlyphSynthesis, SynthesizeGlyphBatch,
} from '../../../wailsjs/go/app/App'
import { domain } from '../../../wailsjs/go/models'
import { EventsOn } from '../../../wailsjs/runtime/runtime'
import { AIModelPicker, OpenRouterConnection, useOpenRouter } from '../inspector/AssistantPanel'
import { fontStatusLabel, fontStyleLabel, studioFontFace } from '../rail/FontsTab'
import type { StudioFonts } from '../rail/FontsTab'
import { GlyphMatrix, isSynthesizableGlyph } from './GlyphMatrix'

const styles = ['Regular', 'Bold', 'Italic', 'Bold Italic'] as const
const recommendedModel = { id: 'anthropic/claude-sonnet-5.5', name: 'Claude Sonnet 5.5' }

type Props = {
  studio: StudioFonts
  preview?: string
  busy: boolean
  report: (reason: unknown) => void
  open: () => void
  hidden: boolean
  back: () => void
}

export function FontsWorkspace({ studio, preview, busy, report, open, hidden, back }: Props) {
  const t = useTranslation()
  const choice = studio.selection
  const selectedDoc = !choice?.installed && studio.entries.find(entry => entry.family === choice?.family)
  const selectedStudio = choice?.installed && studio.installed.includes(choice.family) ? choice.family : ''
  const entry = selectedDoc || (!selectedStudio ? studio.entries[0] : undefined)
  const stored = selectedStudio || (!entry ? studio.installed[0] : '')
  const family = entry?.family ?? stored ?? ''
  const id = `${preview ?? ''}/${stored ? 'studio' : 'document'}/${family}`
  return <main className="folio-forge" hidden={hidden} aria-label={t("Hybrid Font Forge", "Hybride lettertypebewerking")}>
    <ForgeStyles />
    <header className="forge-header">
      <h2>{t("Hybrid Font Forge", "Hybride lettertypebewerking")}</h2>
      <div className="forge-actions">
        <button className="control" disabled={studio.pending} onClick={() => void studio.upload()}>{t("Upload .TTF/.OTF", ".TTF/.OTF uploaden")}</button>
        <button className="control" disabled={busy} onClick={open}>{t("Open Local PDF", "Lokale PDF openen")}</button>
        <button className="control" onClick={back}>{t("Back to Editor", "Terug naar editor")}</button>
      </div>
    </header>
    <div className="forge-body">
      <aside className="forge-nav" aria-label={t("Font families", "Lettertypefamilies")}>
        <h3>{t("Document fonts", "Documentlettertypen")}</h3>
        {studio.auditing && <p role="status">{t("Auditing document fonts…", "Documentlettertypen controleren…")}</p>}
        {!studio.auditing && !studio.entries.length && <p>{t("No document fonts detected.", "Geen documentlettertypen gevonden.")}</p>}
        {studio.entries.map(item => <button key={item.family} className="control forge-family" aria-pressed={item === entry}
          onClick={() => studio.select({ family: item.family, installed: false })}>
          <strong>{item.family}</strong><small>{fontStatusLabel(item.status, t)}{item.embedded && t(' · Embedded', ' · Ingesloten')}</small>
        </button>)}
        <h3>{t("Installed Studio fonts", "Geïnstalleerde Studio-lettertypen")}</h3>
        {studio.installed.map(name => <button key={name} className="control forge-family" aria-pressed={name === stored}
          onClick={() => studio.select({ family: name, installed: true })}>{name}</button>)}
      </aside>
      {family
        ? <ForgeFamily key={id} {...{ studio, family, preview, stored, report, hidden }} entry={entry} />
        : <section className="forge-content"><p>{t("Open a PDF or upload a font to inspect its glyphs.", "Open een PDF of upload een lettertype om de tekens te bekijken.")}</p></section>}
    </div>
  </main>
}

function ForgeFamily({ studio, family, preview, stored, report, entry, hidden }: {
  studio: StudioFonts
  family: string
  preview?: string
  stored?: string
  report: Props['report']
  entry?: domain.FontAuditEntry; hidden: boolean
}) {
  const t = useTranslation()
  const [extracted, setExtracted] = useState<domain.HybridFontFamily>()
  const [style, setStyle] = useState<(typeof styles)[number]>('Regular')
  const [characters, setCharacters] = useState('')
  const [thickness, setThickness] = useState(0)
  const [size, setSize] = useState(42)
  const [sample, setSample] = useState('MERIDIAN BRAND & DESIGN')
  const [face, setFace] = useState<FontFace>()
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState<readonly [string, string]>()
  const active = useRef(true)
  const locked = useRef(false)
  const installed = studio.library.filter(asset => asset.font.family === family)
  const originalFace = installed.find(asset => asset.font.style === style)
  const [glyphModel, setGlyphModel] = useState(recommendedModel.id)
  const [synthesized, setSynthesized] = useState(false)
  const [progress, setProgress] = useState<{ finished: number; total: number }>()
  const glyphJob = useRef<{ id: string; stopped: boolean } | undefined>(undefined)
  const router = useOpenRouter(!hidden)
  const installedPreview = stored && !synthesized ? originalFace : undefined
  const stop = () => {
    const job = glyphJob.current
    if (!job) return
    job.stopped = true
    if (job.id) void StopGlyphSynthesis(job.id).catch(report)
  }
  useEffect(() => {
    active.current = true
    return () => { active.current = false; stop() }
  }, [report])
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
  const run = async (label: readonly [string, string] | undefined, action: () => Promise<boolean | void>) => {
    if (locked.current) return
    locked.current = true
    setPending(true)
    setNotice(undefined)
    try { if (await action() !== false && active.current) setNotice(label) }
    catch (reason) { if (active.current) report(reason) }
    finally { locked.current = false; if (active.current) setPending(false) }
  }
  const selectedVariant = extracted?.styles.find(variant => variant.style === style)
  const ready = !!extracted?.styles.some(variant => variant.glyphs?.length)
  const lockedUI = pending || studio.pending
  const known = new Set(extracted?.styles.flatMap(variant => variant.glyphs.map(glyph => glyph.character)))
  const missing = [...characters].filter(character => isSynthesizableGlyph(character) && !known.has(character))
  const synthesize = (requested: string[]) => void run(undefined, async () => {
    const model = glyphModel
    if (!extracted || !requested.length || !model) return false
    const job = { id: '', stopped: false }
    glyphJob.current = job
    setProgress({ finished: 0, total: requested.length })
    let updated = extracted
    let generated = 0
    let unsubscribe: (() => void) | undefined
    try {
      job.id = await BeginGlyphSynthesis()
      unsubscribe = EventsOn(`folio:glyph-progress:${job.id}`, (count: unknown) => {
        if (typeof count === 'number' && !job.stopped) setProgress(current => current &&
          { ...current, finished: Math.min(current.total, current.finished + count) })
      })
      for (let i = 0; i < requested.length && !job.stopped; i += 14) {
        const batch = requested.slice(i, i + 14)
        const request = domain.GlyphSynthesisRequest.createFrom({ model, family, style, characters: batch })
        const glyphs = await SynthesizeGlyphBatch(job.id, request, extracted)
        if (job.stopped || !active.current) break
        if (glyphs.length) {
          updated = withAIGlyphs(updated, style, glyphs)
          setExtracted(updated)
          setSynthesized(true)
          generated += glyphs.length
        }
      }
    } catch (reason) {
      if (!job.stopped) {
        void router.refresh()
        throw reason
      }
    } finally {
      unsubscribe?.()
      glyphJob.current = undefined
      if (active.current) setProgress(undefined)
      if (job.id) await StopGlyphSynthesis(job.id)
    }
    if (active.current) setNotice(job.stopped ? [`Stopped. ${generated} glyphs generated.`, `Gestopt. ${generated} tekens gegenereerd.`]
      : [`${generated} of ${requested.length} requested glyphs generated.`, `${generated} van ${requested.length} aangevraagde tekens gegenereerd.`])
    return false
  })
  return <section className="forge-content" aria-label={family}>
    <div className="forge-title"><h3>{family}</h3>
      {entry && <p>{entry.names.join(' · ')} · {t(`${entry.blocks} blocks`, `${entry.blocks} blokken`)}</p>}</div>
    <div className="forge-actions" aria-label={t("Font styles", "Lettertypestijlen")}>
      {styles.map(value => {
        const variant = extracted?.styles.find(item => item.style === value)
        return <button key={value} className="control" disabled={!!progress} aria-pressed={style === value} onClick={() => setStyle(value)}>
          {fontStyleLabel(value, t)}{variant && t(` · ${variant.glyphs.length} glyphs`, ` · ${variant.glyphs.length} tekens`)}
        </button>
      })}
      {!!selectedVariant?.stem && <output>{t('Stem', 'Stamdikte')} {Math.round(selectedVariant.stem)}u</output>}
    </div>
    <div className="forge-actions" aria-label={t("Font actions", "Lettertypeacties")}>
      {!stored && <button className="control" disabled={lockedUI || !preview} onClick={() => void run(['Glyph extraction complete', 'Tekens geëxtraheerd'], async () => {
        if (preview) setExtracted(await ExtractFontGlyphs(preview, family))
      })}>{t("Extract Glyphs", "Tekens extraheren")}</button>}
      <button className="control" disabled={lockedUI || !ready} onClick={() => void run(['Regular outlines derived', 'Contouren voor de normale stijl afgeleid'], async () => {
        if (extracted) {
          setExtracted(await DeriveRegularFont(extracted))
          setStyle('Regular')
        }
      })}>{t("Derive Regular from Bold/Italic", "Normale stijl afleiden uit vet of cursief")}</button>
      <button className="control forge-primary" disabled={lockedUI || !ready} onClick={() => void run(['Saved and activated in the editor', 'Opgeslagen en geactiveerd in de editor'], () =>
        studio.change(async () => { if (extracted) await SaveHybridFont(extracted, thickness, entry?.names ?? []) })
      )}>{t("Save & Activate in Editor", "Opslaan en activeren in de editor")}</button>
      <button className="control" disabled={lockedUI || !ready && !installedPreview} onClick={() => void run(['Font downloaded', 'Lettertype gedownload'], () =>
        stored && thickness === 0 && installedPreview ? DownloadStudioFont(family, installedPreview.font.id)
          : extracted ? DownloadHybridFont(extracted, style, thickness, false) : Promise.resolve(false)
      )}>{stored && thickness === 0 && installedPreview?.font.format === 'ttf' ? t('Download .TTF', '.TTF downloaden') : t('Download .OTF', '.OTF downloaden')}</button>
      <button className="control" disabled={lockedUI || !ready && !stored} onClick={() => void run(['Font family downloaded', 'Lettertypefamilie gedownload'], () =>
        stored && thickness === 0 && !synthesized ? DownloadStudioFont(family, '')
          : extracted ? DownloadHybridFont(extracted, style, thickness, true) : Promise.resolve(false)
      )}>{t("Download Family", "Lettertypefamilie downloaden")}</button>
    </div>
    {ready && (router.status?.source ? <div className="forge-actions" aria-label={t("AI glyph synthesis", "Tekens genereren met AI")}>
      <AIModelPicker label={t("Glyph model", "AI-model voor tekens")} value={glyphModel} recommended={recommendedModel}
        disabled={lockedUI} onChange={setGlyphModel} />
      <button className="control" disabled={lockedUI || !missing.length} onClick={() => synthesize(missing)}>{t("Synthesize Missing with AI", "Ontbrekende letters aanvullen met AI")}</button>
      {progress && <><progress aria-label={t("Glyph synthesis progress", "Voortgang van tekengeneratie")} value={progress.finished} max={progress.total} />
        <button className="control" onClick={stop}>{t("Stop", "Stoppen")}</button></>}
    </div> : <OpenRouterConnection router={router} description={t('Connect OpenRouter to fill missing letters.', 'Koppel OpenRouter om ontbrekende letters aan te vullen.')} />)}
    {pending && !progress && <p role="status">{t("Working…", "Bezig…")}</p>}
    {notice && !pending && <p role="status">{t(...notice)}</p>}
    {!ready && !pending && extracted && <p>{t("No recoverable outlines were found for this font.", "Er zijn geen bruikbare contouren gevonden voor dit lettertype.")}</p>}
    {(ready || installedPreview) && <section className="forge-tester" aria-label={t("Type Tester", "Lettertype testen")}>
      <div className="forge-title"><h3>{t("Type Tester", "Lettertype testen")}</h3></div>
      <div className="forge-actions">
        <label>{t("Font size", "Lettergrootte")} <input type="range" min="14" max="96" value={size} onChange={event => setSize(Number(event.target.value))} /> <output>{size}px</output></label>
        <label>{t("Vector Stroke Thickness", "Lijndikte van contouren")} <input type="range" min="-20" max="40" value={thickness}
          onChange={event => setThickness(Number(event.target.value))} disabled={!ready} /> <output>{thickness}u</output></label>
      </div>
      <textarea aria-label={t("Type Tester text", "Voorbeeldtekst")} value={sample} onChange={event => setSample(event.target.value)}
        style={{ fontSize: size, fontFamily: face?.family, fontWeight: face?.weight, fontStyle: face?.style }} />
    </section>}
    {extracted && <GlyphMatrix {...{ characters, style, face }} family={extracted} regenerating={lockedUI}
      regenerate={ready && router.status?.source ? character => synthesize([character]) : undefined} />}
  </section>
}

function withAIGlyphs(family: domain.HybridFontFamily, style: string, generated: domain.RetrievedGlyph[]) {
  const current = family.styles.find(variant => variant.style === style)
  const replacements = new Set(generated.map(glyph => glyph.character))
  const variant = domain.StyleVariant.createFrom({ style, stem: current?.stem ?? 0,
    glyphs: [...(current?.glyphs ?? []).filter(glyph => !replacements.has(glyph.character)), ...generated] })
  return domain.HybridFontFamily.createFrom({ ...family, styles: [...family.styles.filter(item => item.style !== style), variant] })
}

function ForgeStyles() {
  return <style>{`
    .folio-forge:not([hidden]) { grid-row: 3; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); color: var(--color-ink); }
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
    .forge-tester input, .folio-forge progress { accent-color: var(--color-accent); }
    .forge-tester textarea { width: 100%; min-height: 120px; resize: vertical; padding: 8px;
      color: var(--color-ink); background: var(--color-surface-subtle); border: 1px solid var(--color-border-hairline); border-radius: 6px; }
  `}</style>
}
