const sides = ['left', 'top', 'right', 'bottom'] as const
const insetProperty = (side: typeof sides[number]) => `--folio-dock-inset-${side}`

export function resetCanvasInsets(stage: HTMLElement) {
  for (const side of sides) stage.style.removeProperty(insetProperty(side))
}

export function preserveCanvasPosition(root: HTMLElement, changeLayout: () => void) {
  const stage = root.querySelector<HTMLElement>('.document-stage')
  if (!stage?.clientWidth || !stage.querySelector('.page-paper')) {
    changeLayout()
    return
  }
  const before = stage.getBoundingClientRect()
  const { scrollLeft, scrollTop } = stage
  changeLayout()
  const after = stage.getBoundingClientRect()
  for (const side of sides) {
    const property = insetProperty(side)
    const previous = parseFloat(stage.style.getPropertyValue(property)) || 0
    const expansion = (after[side] - before[side]) * (side === 'left' || side === 'top' ? -1 : 1)
    stage.style.setProperty(property, `${Math.max(0, previous + expansion)}px`)
  }
  stage.scrollTo(scrollLeft, scrollTop)
}
