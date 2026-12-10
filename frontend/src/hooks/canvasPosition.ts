const sides = ['left', 'top', 'right', 'bottom'] as const
const insetProperty = (side: typeof sides[number]) => `--folio-canvas-inset-${side}`

export function canvasInset(stage: HTMLElement, side: typeof sides[number]) {
  return parseFloat(stage.style.getPropertyValue(insetProperty(side))) || 0
}

export function resetCanvasInsets(stage: HTMLElement) {
  for (const side of sides) stage.style.removeProperty(insetProperty(side))
}

export function preserveCanvasPosition(root: HTMLElement, changeLayout: () => void) {
  const stage = root.querySelector<HTMLElement>('.document-stage')
  const paper = stage?.querySelector('.page-paper')
  if (!stage?.clientWidth || !paper) {
    changeLayout()
    return
  }
  const before = paper.getBoundingClientRect()
  changeLayout()
  const after = paper.getBoundingClientRect()
  if (stage.clientWidth && stage.clientHeight && (after.left !== before.left || after.top !== before.top)) {
    scrollCanvas(stage, stage.scrollLeft + after.left - before.left, stage.scrollTop + after.top - before.top)
  }
}

export function scrollCanvas(stage: HTMLElement, left: number, top: number) {
  const stack = stage.firstElementChild
  if (!(stack instanceof HTMLElement) || !stack.classList.contains('page-stack')) return
  const x = Math.max(0, left)
  const y = Math.max(0, top)
  stage.scrollTo(x, y)
  // An axis may lose a scrollbar gutter when it first becomes scrollable.
  const right = trailingGrowth(x - stage.scrollLeft, stage.clientWidth, stage.offsetWidth, stack.offsetWidth)
  const bottom = trailingGrowth(y - stage.scrollTop, stage.clientHeight, stage.offsetHeight, stack.offsetHeight)
  const growth = [Math.max(0, -left), Math.max(0, -top), right, bottom]
  for (const [index, side] of sides.entries()) {
    if (growth[index] > 0) stage.style.setProperty(insetProperty(side), `${canvasInset(stage, side) + growth[index]}px`)
  }
  if (growth.some(value => value > 0)) stage.scrollTo(x, y)
}

function trailingGrowth(remainder: number, viewport: number, outer: number, content: number) {
  return remainder > 0.5 ? remainder + Math.max(0, viewport - content) + (outer - viewport) : 0
}
