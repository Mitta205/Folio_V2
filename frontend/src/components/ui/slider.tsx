import { Slider } from 'radix-ui'

type Props = {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  onCommit?: (value: number) => void
  disabled?: boolean
}

export function StudioSlider({ label, value, min, max, step, onChange, onCommit, disabled }: Props) {
  return <Slider.Root className="folio-slider" min={min} max={max} step={step} value={[value]} disabled={disabled}
    onValueChange={([next]) => onChange(next)} onValueCommit={([next]) => onCommit?.(next)}>
    <Slider.Track className="folio-slider-track"><Slider.Range className="folio-slider-range" /></Slider.Track>
    <Slider.Thumb className="folio-slider-thumb" aria-label={label} />
  </Slider.Root>
}
