import { useState } from 'react'
import { domain } from '../../../wailsjs/go/models'
import { ColorWheelPicker } from './ColorWheelPicker'
import { prepareFontChoice } from '../rail/FontsTab'

export type ColorTarget = 'ink' | 'background'
type Props = {
  block: domain.TextBlock
  originalFonts: string[]
  installedFonts: string[]
  recommendedFonts: string[]
  recent: string[]
  onPreview: (block: domain.TextBlock) => void
  onChange: (block: domain.TextBlock, action?: 'style' | 'rotate') => void
  onColor: (target: ColorTarget, color: string) => void
  onPick: (target: ColorTarget) => void
}

const styleButtons = [['bold', 'B', 'Bold'], ['italic', 'I', 'Italic'],
  ['underline', 'U', 'Underline'], ['strike', 'S', 'Strikethrough']] as const
const alignments = ['left', 'center', 'right', 'justify']
const limit = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function withTextColor(block: domain.TextBlock, target: ColorTarget, color: string) {
  return domain.TextBlock.createFrom(target === 'ink'
    ? { ...block, style: { ...block.style, ink: color }, isModified: true }
    : { ...block, backgroundMode: 'custom', backgroundCustom: color, isModified: true })
}

export function TextFormatPanel({ block, originalFonts, installedFonts, recommendedFonts, recent, onPreview, onChange, onColor, onPick }: Props) {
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
    <label>Font
      <select value={style.font} onChange={event => {
        const name = event.target.value
        if (recommended.includes(name)) prepareFontChoice(name)
        onChange(updateStyle({ font: name }))
      }}>
        {originals.length > 0 && <optgroup label="Document Original">{originals.map(font)}</optgroup>}
        {recommended.length > 0 && <optgroup label="Recommended Similar">{recommended.map(font)}</optgroup>}
        {installedFonts.length > 0 && <optgroup label="Installed Studio / Hybrid Fonts">{installedFonts.map(font)}</optgroup>}
        <optgroup label="Standard PDF Fonts">
          {standard.filter(name => ![...originals, ...installedFonts].includes(name)).map(font)}
        </optgroup>
        {![...originals, ...installedFonts, ...recommended, ...standard].includes(style.font) && font(style.font)}
      </select>
    </label>
    <div className="folio-format-size">
      <label htmlFor="folio-text-size">Size (pt)</label>
      <button className="control icon-button" aria-label="Decrease font size" onClick={() => setSize(style.fontSize - 1)}>−</button>
      <input id="folio-text-size" key={style.fontSize} type="number" step="0.5" min="6" max="144"
        defaultValue={Number(style.fontSize.toFixed(2))}
        onBlur={event => {
          if (event.target.value === event.target.defaultValue) return
          if (!Number.isFinite(event.target.valueAsNumber)) event.target.value = event.target.defaultValue
          else setSize(event.target.valueAsNumber)
        }} onKeyDown={event => { if (event.key === 'Enter') event.target instanceof HTMLInputElement && event.target.blur() }} />
      <button className="control icon-button" aria-label="Increase font size" onClick={() => setSize(style.fontSize + 1)}>+</button>
    </div>
    <div className="folio-format-buttons" role="group" aria-label="Text style">
      {styleButtons.map(([name, letter, label]) => <button key={name} className="control" aria-label={label} title={label}
        aria-pressed={style[name]} onClick={() => onChange(updateStyle({ [name]: !style[name] }))}>{letter}</button>)}
    </div>
    <FormatRange label="Optical Stroke Thickness" min={0} max={1.5} step={0.05} value={style.opticalStroke} unit=" pt"
      preview={value => onPreview(updateStyle({ opticalStroke: value }))} commit={value => onChange(updateStyle({ opticalStroke: value }))} />
    {colorPicker('ink', style.ink, 'Ink color')}
    <div className="folio-format-buttons" role="group" aria-label="Alignment">
      {alignments.map(name => <button key={name} className="control" aria-pressed={style.alignment === name}
        onClick={() => onChange(updateStyle({ alignment: name }))}>{name[0].toUpperCase() + name.slice(1)}</button>)}
    </div>
    <FormatRange label="Line height" min={1} max={2.2} step={0.05} value={style.lineHeight} unit="×"
      preview={value => onPreview(updateStyle({ lineHeight: value }))} commit={value => onChange(updateStyle({ lineHeight: value }))} />
    <FormatRange label="Letter spacing" min={-1} max={6} step={0.1} value={style.letterSpacing} unit=" pt"
      preview={value => onPreview(updateStyle({ letterSpacing: value }))} commit={value => onChange(updateStyle({ letterSpacing: value }))} />
    <label>Background Match
      <select value={block.backgroundMode} onChange={event => onChange(domain.TextBlock.createFrom({
        ...block, backgroundMode: event.target.value, backgroundCustom: fill, isModified: true,
      }))}>
        <option value="auto">Auto</option><option value="none">None</option><option value="custom">Custom</option>
      </select>
    </label>
    {block.backgroundMode === 'custom' && colorPicker('background', fill, 'Fill color')}
    <div className="folio-format-buttons" role="group" aria-label="Text rotation">
      <button className="control" aria-label="Rotate text left 90°" onClick={() => rotate(-90)}>↶ 90°</button>
      <span>{block.angle}°</span>
      <button className="control" aria-label="Rotate text right 90°" onClick={() => rotate(90)}>90° ↷</button>
    </div>
    <dl className="folio-text-geometry">
      {Object.entries({ X: rect.x, Y: rect.y, W: rect.w, H: rect.h }).map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{Number(value.toFixed(2))} pt</dd></div>)}
    </dl>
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
  const finish = () => {
    if (draft === undefined) return
    setDraft(undefined)
    commit(draft)
  }
  return <label>{label} <output>{Number((draft ?? value).toFixed(2))}{unit}</output>
    <input type="range" min={min} max={max} step={step} value={draft ?? value}
      onChange={event => { setDraft(event.target.valueAsNumber); preview(event.target.valueAsNumber) }}
      onPointerUp={finish} onKeyUp={finish} onBlur={finish} />
  </label>
}
