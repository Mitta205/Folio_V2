import { useTranslation } from '../../hooks/useSettings'
import { useState } from 'react'
import { domain } from '../../services/bridge'
import { ColorWheelPicker } from './ColorWheelPicker'
import { prepareFontChoice } from '../panels/FontsPanel'
import { Accordion, Popover } from 'radix-ui'
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, ChevronDown, SlidersHorizontal } from 'lucide-react'
import { IconButton } from '../ui/button'
import { StudioSlider } from '../ui/slider'

export type ColorTarget = 'ink' | 'background'
type Props = {
  block: domain.TextBlock
  originalFonts: string[]
  installedFonts: string[]
  recommendedFonts: string[]
  recent: string[]
  busy: boolean
  onPreview: (block: domain.TextBlock) => void
  onChange: (block: domain.TextBlock, action?: 'style' | 'rotate') => void
  onColor: (target: ColorTarget, color: string) => void
  onPick: (target: ColorTarget) => void
}

const styleButtons = [['bold', 'B', 'V', 'Bold', 'Vet'], ['italic', 'I', 'C', 'Italic', 'Cursief'],
  ['underline', 'U', 'O', 'Underline', 'Onderstrepen'], ['strike', 'S', 'D', 'Strikethrough', 'Doorhalen']] as const
const alignments = [
  ['left', 'Left', 'Links', AlignLeft], ['center', 'Center', 'Centreren', AlignCenter],
  ['right', 'Right', 'Rechts', AlignRight], ['justify', 'Justify', 'Uitvullen', AlignJustify],
] as const
const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function withTextColor(block: domain.TextBlock, target: ColorTarget, color: string) {
  return domain.TextBlock.createFrom(target === 'ink'
    ? { ...block, style: { ...block.style, ink: color }, isModified: true }
    : { ...block, backgroundMode: 'custom', backgroundCustom: color, isModified: true })
}

export function TextFormatPanel({ block, originalFonts, installedFonts, recommendedFonts, recent, busy, onPreview, onChange, onColor, onPick }: Props) {
  const t = useTranslation()
  const { style, rect } = block
  const updateStyle = (fields: Partial<domain.TextStyle>) => domain.TextBlock.createFrom({
    ...block, style: { ...style, ...fields }, isModified: true,
  })
  const setSize = (value: number) => { if (Number.isFinite(value)) onChange(updateStyle({ fontSize: limit(value, 6, 144) })) }
  const rotate = (degrees: number) => {
    onChange(domain.TextBlock.createFrom({
      ...block, angle: (block.angle + degrees + 360) % 360, rect: { ...rect, w: rect.h, h: rect.w }, isModified: true,
    }), 'rotate')
  }
  const fill = block.backgroundCustom || block.background || '#FFFFFF'
  const colorPicker = (target: ColorTarget, value: string, label: string) => <ColorWheelPicker label={label}
    value={value} recent={recent} onPick={() => onPick(target)}
    onPreview={color => onPreview(withTextColor(block, target, color))} onChange={color => onColor(target, color)} />
  const font = (name: string) => <option key={name}>{name}</option>
  const standard = ['Helvetica', 'Times-Roman', 'Courier']
  const originals = originalFonts.filter(name => !installedFonts.includes(name))
  const recommended = recommendedFonts.filter(name => ![...originals, ...installedFonts, ...standard].includes(name))

  return <div className="folio-format-fields">
    <label className="folio-font-picker">
      <select aria-label={t("Font", "Lettertype")} value={style.font} onChange={event => {
        const name = event.target.value
        if (recommended.includes(name)) prepareFontChoice(name)
        onChange(updateStyle({ font: name }))
      }}>
        {originals.length > 0 && <optgroup label={t("Document Original", "Originele documentlettertypen")}>{originals.map(font)}</optgroup>}
        {recommended.length > 0 && <optgroup label={t("Recommended Similar", "Aanbevolen vergelijkbare lettertypen")}>{recommended.map(font)}</optgroup>}
        {installedFonts.length > 0 && <optgroup label={t("Installed Studio / Hybrid Fonts", "Geïnstalleerde Studio- en hybride lettertypen")}>{installedFonts.map(font)}</optgroup>}
        <optgroup label={t("Standard PDF Fonts", "Standaard PDF-lettertypen")}>
          {standard.filter(name => ![...originals, ...installedFonts].includes(name)).map(font)}
        </optgroup>
        {![...originals, ...installedFonts, ...recommended, ...standard].includes(style.font) && font(style.font)}
      </select>
    </label>
    <div className="folio-format-size">
      <button className="control icon-button" aria-label={t("Decrease font size", "Lettergrootte verkleinen")} onClick={() => setSize(style.fontSize - 1)}>−</button>
      <input aria-label={t("Size (pt)", "Grootte (pt)")} key={style.fontSize} type="number" step="0.5" min="6" max="144"
        defaultValue={Number(style.fontSize.toFixed(2))}
        onBlur={event => {
          if (event.target.value === event.target.defaultValue) return
          if (!Number.isFinite(event.target.valueAsNumber)) event.target.value = event.target.defaultValue
          else setSize(event.target.valueAsNumber)
        }} onKeyDown={event => { if (event.key === 'Enter') event.target instanceof HTMLInputElement && event.target.blur() }} />
      <button className="control icon-button" aria-label={t("Increase font size", "Lettergrootte vergroten")} onClick={() => setSize(style.fontSize + 1)}>+</button>
    </div>
    <div className="folio-format-buttons" role="group" aria-label={t("Text style", "Tekststijl")}>
      {styleButtons.map(([name, enKey, nlKey, en, nl]) => <button key={name} className="control" data-text-style={name} aria-label={t(en, nl)} title={t(en, nl)}
        aria-pressed={style[name]} onClick={() => onChange(updateStyle({ [name]: !style[name] }))}>{t(enKey, nlKey)}</button>)}
    </div>
    {colorPicker('ink', style.ink, t('Ink color', 'Inktkleur'))}
    <div className="folio-format-buttons" role="group" aria-label={t("Alignment", "Uitlijning")}>
      {alignments.map(([name, en, nl, Icon]) => <IconButton key={name} label={t(en, nl)} aria-pressed={style.alignment === name}
        onClick={() => onChange(updateStyle({ alignment: name }))}><Icon /></IconButton>)}
    </div>
    <Popover.Root>
      <Popover.Trigger asChild><IconButton label={t('More text settings', 'Meer tekstinstellingen')}><SlidersHorizontal /></IconButton></Popover.Trigger>
      <Popover.Portal><Popover.Content className="folio-popover folio-tool-popover" data-text-format sideOffset={7} align="end">
        <fieldset className="folio-format" disabled={busy}>
          <Accordion.Root type="multiple" className="folio-properties-details">
            <Accordion.Item value="typography">
              <Accordion.Header><Accordion.Trigger>{t('Typography', 'Typografie')}<ChevronDown size={14} /></Accordion.Trigger></Accordion.Header>
              <Accordion.Content className="folio-property-section">
                <FormatRange label={t("Optical Stroke Thickness", "Optische lijndikte")} min={0} max={1.5} step={0.05} value={style.opticalStroke} unit=" pt"
                  preview={value => onPreview(updateStyle({ opticalStroke: value }))} commit={value => onChange(updateStyle({ opticalStroke: value }))} />
                <FormatRange label={t("Line height", "Regelafstand")} min={1} max={2.2} step={0.05} value={style.lineHeight} unit="×"
                  preview={value => onPreview(updateStyle({ lineHeight: value }))} commit={value => onChange(updateStyle({ lineHeight: value }))} />
                <FormatRange label={t("Letter spacing", "Tekenafstand")} min={-1} max={6} step={0.1} value={style.letterSpacing} unit=" pt"
                  preview={value => onPreview(updateStyle({ letterSpacing: value }))} commit={value => onChange(updateStyle({ letterSpacing: value }))} />
              </Accordion.Content>
            </Accordion.Item>
            <Accordion.Item value="background">
              <Accordion.Header><Accordion.Trigger>{t('Background mask', 'Achtergrondmasker')}<ChevronDown size={14} /></Accordion.Trigger></Accordion.Header>
              <Accordion.Content className="folio-property-section">
                <label>{t("Background Match", "Achtergrond aanpassen")}
                  <select value={block.backgroundMode} onChange={event => onChange(domain.TextBlock.createFrom({
                    ...block, backgroundMode: event.target.value, backgroundCustom: fill, isModified: true,
                  }))}>
                    <option value="auto">{t("Auto", "Automatisch")}</option><option value="none">{t("None", "Geen")}</option><option value="custom">{t("Custom", "Aangepast")}</option>
                  </select>
                </label>
                {block.backgroundMode === 'custom' && colorPicker('background', fill, t('Fill color', 'Vulkleur'))}
              </Accordion.Content>
            </Accordion.Item>
            <Accordion.Item value="geometry">
              <Accordion.Header><Accordion.Trigger>{t('Size and position', 'Grootte en positie')}<ChevronDown size={14} /></Accordion.Trigger></Accordion.Header>
              <Accordion.Content className="folio-property-section">
                <div className="folio-format-buttons" role="group" aria-label={t("Text rotation", "Tekstrotatie")}>
                  <button className="control" aria-label={t("Rotate text left 90°", "Tekst 90° linksom draaien")} onClick={() => rotate(-90)}>↶ 90°</button>
                  <span>{block.angle}°</span>
                  <button className="control" aria-label={t("Rotate text right 90°", "Tekst 90° rechtsom draaien")} onClick={() => rotate(90)}>90° ↷</button>
                </div>
                <dl className="folio-text-geometry">
                  {Object.entries({ X: rect.x, Y: rect.y, W: rect.w, H: rect.h }).map(([label, value]) =>
                    <div key={label}><dt>{label}</dt><dd>{Number(value.toFixed(2))} pt</dd></div>)}
                </dl>
              </Accordion.Content>
            </Accordion.Item>
          </Accordion.Root>
        </fieldset>
      </Popover.Content></Popover.Portal>
    </Popover.Root>
  </div>
}

type RangeProps = {
  label: string
  min: number
  max: number
  step: number
  value: number
  unit: string
  preview: (value: number) => void
  commit: (value: number) => void
}

function FormatRange({ label, min, max, step, value, unit, preview, commit }: RangeProps) {
  const [draft, setDraft] = useState<number>()
  return <div className="folio-range-field"><span>{label}</span> <output>{Number((draft ?? value).toFixed(2))}{unit}</output>
    <StudioSlider label={label} min={min} max={max} step={step} value={draft ?? value}
      onChange={next => { setDraft(next); preview(next) }} onCommit={next => { setDraft(undefined); commit(next) }} />
  </div>
}
