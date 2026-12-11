import type { domain } from '../../services/bridge'

export const scaleRect = (rect: domain.RectPt, zoom: number) => ({
  left: rect.x * zoom, top: rect.y * zoom, width: rect.w * zoom, height: rect.h * zoom,
})

export function TextBoxDecoration({ block, base, zoom, editing }: {
  block: domain.TextBlock; base?: domain.TextBlock; zoom: number; editing: boolean
}) {
  if (!block.isModified) return null
  const { rect } = block
  const background = block.background || 'var(--color-paper)'
  const relocated = !base || rect.x !== base.rect.x || rect.y !== base.rect.y || block.angle !== base.angle ||
    (block.angle % 180 ? rect.h > base.rect.h + 0.1 : rect.w > base.rect.w + 0.1)
  const fill = block.backgroundMode === 'custom' ? block.backgroundCustom
    : block.backgroundMode === 'auto' && relocated ? background : undefined
  const borderWidth = Math.min(block.borderWidth ?? 0, rect.w, rect.h) * zoom
  return <>
    {block.originalLineRects?.map((line, index) => <span key={index} style={{
      ...scaleRect({ x: line.x - 1.5, y: line.y - 1.5, w: line.w + 3, h: line.h + 3 }, zoom), background,
    }} />)}
    {(block.text || editing) && (fill || borderWidth > 0) && <span style={{
      ...scaleRect(rect, zoom), background: fill, boxSizing: 'border-box',
      border: borderWidth > 0 ? `${borderWidth}px solid ${block.borderColor}` : undefined,
    }} />}
  </>
}
