import { useTranslation } from '../../hooks/useSettings'
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Popover } from 'radix-ui'
import { Pipette } from 'lucide-react'
import { IconButton } from '../ui/button'

type Props = {
  label: string
  value: string
  recent: string[]
  onPreview: (color: string) => void
  onChange: (color: string) => void
  onPick: () => void
}

type HSV = { hue: number; saturation: number; brightness: number }
const ring = 'conic-gradient(from 90deg, hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%), hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%))'
const rgb = (hex: string) => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16))
const hex = (channels: number[]) => '#' + channels.map(value =>
  Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0')).join('').toUpperCase()
const clamp = (n: number) => Math.max(0, Math.min(1, n))

function toHSV(color: string): HSV {
  const [r, g, b] = rgb(color).map(channel => channel / 255)
  const brightness = Math.max(r, g, b)
  const delta = brightness - Math.min(r, g, b)
  const hue = !delta ? 0 : brightness === r ? (g - b) / delta
    : brightness === g ? 2 + (b - r) / delta : 4 + (r - g) / delta
  return { hue: (hue * 60 + 360) % 360, saturation: brightness ? delta / brightness : 0, brightness }
}

function fromHSV({ hue, saturation, brightness }: HSV) {
  return hex([5, 3, 1].map(n => {
    const k = (n + hue / 60) % 6
    return 255 * brightness * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1)))
  }))
}

export function ColorWheelPicker({ label, value, recent, onPreview, onChange, onPick }: Props) {
  const t = useTranslation()
  const [open, setOpen] = useState(false)
  const [live, setLive] = useState<HSV | null>(null)
  const [hexInput, setHexInput] = useState<string>()
  const system = useRef<HTMLInputElement>(null)
  const active = live ?? toHSV(value)
  const color = live ? fromHSV(live) : value
  const angle = active.hue / 180 * Math.PI
  const preview = (next: HSV) => { setLive(next); onPreview(fromHSV(next)) }
  const commit = (next: HSV) => { onChange(fromHSV(next)); setLive(null) }
  const wheelValue = (event: PointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width * 2 - 1
    const y = (event.clientY - rect.top) / rect.height * 2 - 1
    return { brightness: active.brightness || 1,
      hue: (Math.atan2(y, x) * 180 / Math.PI + 360) % 360, saturation: clamp(Math.hypot(x, y)) }
  }
  const commitHex = () => {
    if (hexInput && /^#?[0-9a-f]{6}$/i.test(hexInput)) onChange(`#${hexInput.replace('#', '').toUpperCase()}`)
    setHexInput(undefined)
  }
  useEffect(() => {
    const picker = system.current
    if (!picker) return
    const finish = () => { setLive(null); onChange(picker.value.toUpperCase()) }
    picker.addEventListener('change', finish)
    return () => picker.removeEventListener('change', finish)
  }, [open, onChange])

  return <Popover.Root open={open} onOpenChange={setOpen}>
    <div className="folio-color-head">
      <Popover.Trigger asChild><button className="control" type="button">
        <span className="folio-swatch" style={{ backgroundColor: color }} />{label}
      </button></Popover.Trigger>
      <IconButton label={t('Pick color from page', 'Kleur op de pagina prikken') + ` (${label})`}
        title={t('Eyedropper', 'Pipet')} onClick={onPick}><Pipette /></IconButton>
    </div>
    <Popover.Portal><Popover.Content className="folio-popover folio-color-body" data-text-format sideOffset={5} align="end">
      <button className="folio-hsv-wheel" type="button" aria-label={t("Hue and saturation color wheel", "Kleurenwiel voor tint en verzadiging")}
        style={{ backgroundImage: `radial-gradient(circle closest-side, hsl(0 0% 100%), transparent), ${ring}` }}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId)
          preview(wheelValue(event))
        }}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) preview(wheelValue(event))
        }}
        onPointerUp={event => commit(wheelValue(event))}
        onPointerCancel={() => { setLive(null); onPreview(value) }}
        onKeyDown={event => {
          const direction = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: 1, ArrowDown: -1 }[event.key]
          if (!direction) return
          event.preventDefault()
          commit(event.key === 'ArrowLeft' || event.key === 'ArrowRight'
            ? { ...active, hue: (active.hue + direction * 5 + 360) % 360 }
            : { ...active, saturation: clamp(active.saturation + direction / 20) })
        }}>
        <span className="folio-wheel-dot" style={{
          left: `${50 + 50 * active.saturation * Math.cos(angle)}%`,
          top: `${50 + 50 * active.saturation * Math.sin(angle)}%`, backgroundColor: color,
        }} />
      </button>
      <label>{t("Brightness", "Helderheid")}
        <input type="range" min="0" max="1" step="0.01" value={active.brightness}
          onChange={event => preview({ ...active, brightness: event.target.valueAsNumber })}
          onPointerUp={() => { if (live) commit(live) }}
          onKeyUp={() => { if (live) commit(live) }}
          onBlur={() => { if (live) commit(live) }} />
      </label>
      <label>HEX <input className="folio-hex-input" value={hexInput ?? color} maxLength={7}
        onChange={event => setHexInput(event.target.value)} onBlur={commitHex}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /></label>
      <div className="folio-rgb">
        {rgb(color).map((channel, i) => <label key={i}>{'RGB'[i]}
          <input key={channel} type="number" min="0" max="255" defaultValue={channel} aria-label={[t('Red', 'Rood'), t('Green', 'Groen'), t('Blue', 'Blauw')][i]}
            onBlur={event => {
              const next = event.target.valueAsNumber
              if (!Number.isFinite(next)) { event.target.value = String(channel); return }
              onChange(hex(rgb(color).map((value, j) => i === j ? next : value)))
            }}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
        </label>)}
      </div>
      <label>{t("System picker", "Kleurkiezer van het systeem")} <input ref={system} type="color" value={color}
        onInput={event => preview(toHSV(event.currentTarget.value))} readOnly /></label>
      {recent.length > 0 && <div className="folio-color-recent" aria-label={t("Recent colors", "Recente kleuren")}>
        {recent.map(item => <button key={item} type="button" className="folio-swatch" title={item}
          aria-label={t(`Use recent color ${item}`, `Recente kleur ${item} gebruiken`)} style={{ backgroundColor: item }} onClick={() => onChange(item)} />)}
      </div>}
    </Popover.Content></Popover.Portal>
  </Popover.Root>
}
