import { useEffect, useRef, useState } from 'react'
import { DropdownMenu, Tabs } from 'radix-ui'
import { ChevronDown, Download } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslation } from '../../hooks/useSettings'
import {
  BeginGlyphSynthesis, DeriveRegularFont, DownloadHybridFont, DownloadStudioFont, ExtractFontGlyphs, FontCharacters,
  PreviewHybridFont, ReopenFontFamily, SaveHybridFont, StopGlyphSynthesis, SynthesizeGlyphBatch, domain, Events,
} from '../../services/bridge'
import { AIModelPicker, OpenRouterConnection, useOpenRouter } from '../inspector/OpenRouterControls'
import { fontStyleLabel, studioFontFace, type StudioFonts } from '../panels/FontsPanel'
import { GlyphMatrix, isSynthesizableGlyph } from './GlyphMatrix'
import { Button } from '../ui/button'
import { StudioSlider } from '../ui/slider'

const styles = ['Regular', 'Bold', 'Italic', 'Bold Italic'] as const
const recommendedModel = { id: 'anthropic/claude-sonnet-5.5', name: 'Claude Sonnet 5.5' }

export function ForgeFamily({ studio, family, preview, stored, report, entry, hidden }: {
  studio: StudioFonts
  family: string
  preview?: string
  stored?: string
  report: (reason: unknown) => void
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
    try {
      if (await action() !== false && active.current && label) {
        setNotice(label)
        toast.success(t(...label))
      }
    }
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
      unsubscribe = Events.On(`folio:glyph-progress:${job.id}`, ({ data: count }) => {
        if (typeof count === 'number' && !job.stopped) setProgress(current => current &&
          { ...current, finished: Math.min(current.total, current.finished + count) })
      })
      for (let i = 0; i < requested.length && !job.stopped; i += 14) {
        const batch = requested.slice(i, i + 14)
        const request = domain.GlyphSynthesisRequest.createFrom({ model, family, style, characters: batch })
        const glyphs = await SynthesizeGlyphBatch(job.id, request, extracted) ?? []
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
    if (active.current) {
      const label: readonly [string, string] = job.stopped
        ? [`Stopped. ${generated} glyphs generated.`, `Gestopt. ${generated} tekens gegenereerd.`]
        : [`${generated} of ${requested.length} requested glyphs generated.`, `${generated} van ${requested.length} aangevraagde tekens gegenereerd.`]
      setNotice(label)
      if (job.stopped) toast.message(t(...label))
      else if (generated === requested.length) toast.success(t(...label))
      else toast.warning(t(...label))
    }
    return false
  })
  return <section className="forge-content" aria-label={family}>
    <div className="forge-title"><h3>{family}</h3>
      {entry && <p>{entry.names.join(' · ')} · {t(`${entry.blocks} blocks`, `${entry.blocks} blokken`)}</p>}</div>
    <Tabs.Root value={style} onValueChange={value => {
      const selectedStyle = styles.find(candidate => candidate === value)
      if (selectedStyle) setStyle(selectedStyle)
    }}>
      <Tabs.List className="folio-local-tabs forge-style-tabs" aria-label={t('Font styles', 'Lettertypestijlen')}>
      {styles.map(value => {
        const variant = extracted?.styles.find(item => item.style === value)
        return <Tabs.Trigger key={value} value={value} disabled={!!progress}>
          {fontStyleLabel(value, t)}{variant && ` · ${variant.glyphs?.length ?? 0}`}
        </Tabs.Trigger>
      })}
      </Tabs.List>
      <Tabs.Content value={style} className="forge-style-content">
        {!!selectedVariant?.stem && <output>{t('Stem', 'Stamdikte')} {Math.round(selectedVariant.stem)}u</output>}
    <div className="forge-actions" aria-label={t("Font actions", "Lettertypeacties")}>
      {!stored && <Button variant="primary" size="compact" disabled={lockedUI || !preview}
        onClick={() => void run(['Glyph extraction complete', 'Tekens geëxtraheerd'], async () => {
        if (preview) setExtracted(await ExtractFontGlyphs(preview, family))
      })}>{t('Extract Glyphs', 'Tekens extraheren')}</Button>}
      <Button size="compact" disabled={lockedUI || !ready} onClick={() => void run(['Saved and activated in the editor', 'Opgeslagen en geactiveerd in de editor'], () =>
        studio.change(async () => { if (extracted) await SaveHybridFont(extracted, thickness, entry?.names ?? []) })
      )}>{t('Save & Activate', 'Opslaan en activeren')}</Button>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild><Button size="compact" disabled={lockedUI}>
          <Download />{t('Font actions', 'Lettertypeacties')}<ChevronDown />
        </Button></DropdownMenu.Trigger>
        <DropdownMenu.Portal><DropdownMenu.Content className="folio-menu" align="end" sideOffset={4}>
          <DropdownMenu.Item className="folio-menu-item" disabled={!ready} onSelect={() => void run(['Regular outlines derived', 'Contouren voor de normale stijl afgeleid'], async () => {
            if (extracted) {
              setExtracted(await DeriveRegularFont(extracted))
              setStyle('Regular')
            }
          })}>{t('Derive Regular from Bold/Italic', 'Normale stijl afleiden uit vet of cursief')}</DropdownMenu.Item>
          <DropdownMenu.Item className="folio-menu-item" disabled={!ready && !installedPreview} onSelect={() => void run(['Font downloaded', 'Lettertype gedownload'], () =>
            stored && thickness === 0 && installedPreview ? DownloadStudioFont(family, installedPreview.font.id)
              : extracted ? DownloadHybridFont(extracted, style, thickness, false) : Promise.resolve(false)
          )}>{t('Download this style', 'Deze stijl downloaden')}</DropdownMenu.Item>
          <DropdownMenu.Item className="folio-menu-item" disabled={!ready && !stored} onSelect={() => void run(['Font family downloaded', 'Lettertypefamilie gedownload'], () =>
            stored && thickness === 0 && !synthesized ? DownloadStudioFont(family, '')
              : extracted ? DownloadHybridFont(extracted, style, thickness, true) : Promise.resolve(false)
          )}>{t('Download family', 'Lettertypefamilie downloaden')}</DropdownMenu.Item>
        </DropdownMenu.Content></DropdownMenu.Portal>
      </DropdownMenu.Root>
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
        <div className="folio-range-field"><span>{t('Font size', 'Lettergrootte')}</span><output>{size}px</output>
          <StudioSlider label={t('Font size', 'Lettergrootte')} min={14} max={96} step={1} value={size} onChange={setSize} /></div>
        <div className="folio-range-field"><span>{t('Vector Stroke Thickness', 'Lijndikte van contouren')}</span><output>{thickness}u</output>
          <StudioSlider label={t('Vector Stroke Thickness', 'Lijndikte van contouren')} min={-20} max={40} step={1} value={thickness} onChange={setThickness} disabled={!ready} /></div>
      </div>
      <textarea aria-label={t("Type Tester text", "Voorbeeldtekst")} value={sample} onChange={event => setSample(event.target.value)}
        style={{ fontSize: size, fontFamily: face?.family, fontWeight: face?.weight, fontStyle: face?.style }} />
    </section>}
    {extracted && <GlyphMatrix {...{ characters, style, face }} family={extracted} regenerating={lockedUI}
      regenerate={ready && router.status?.source ? character => synthesize([character]) : undefined} />}
      </Tabs.Content>
    </Tabs.Root>
  </section>
}

function withAIGlyphs(family: domain.HybridFontFamily, style: string, generated: domain.RetrievedGlyph[]) {
  const current = family.styles.find(variant => variant.style === style)
  const replacements = new Set(generated.map(glyph => glyph.character))
  const variant = domain.StyleVariant.createFrom({ style, stem: current?.stem ?? 0,
    glyphs: [...(current?.glyphs ?? []).filter(glyph => !replacements.has(glyph.character)), ...generated] })
  return domain.HybridFontFamily.createFrom({ ...family, styles: [...family.styles.filter(item => item.style !== style), variant] })
}
