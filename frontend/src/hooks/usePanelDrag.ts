import { useRef, useState, type PointerEvent } from 'react'
import type { Box, DockviewApi, DockviewGroupPanel, DockviewPanelApi } from 'dockview-react'
import { detachPanel, documentPanel, isPanelMinimized, panelMinimum } from '../components/layout/panelLayout'
import { preserveCanvasPosition } from './canvasPosition'

type Side = 'left' | 'right' | 'top' | 'bottom'
type Drop = { box: Box; side?: Side; group?: DockviewGroupPanel }
type Drag = { panel: DockviewPanelApi; x: number; y: number; grip: number; active: boolean }
const sides: Side[] = ['left', 'right', 'top', 'bottom']

function nearestSide(x: number, y: number, box: Box, distance: number): Side | undefined {
  const gaps = [x - box.left, box.left + box.width - x, y - box.top, box.top + box.height - y]
  const closest = Math.min(...gaps)
  if (closest >= 0 && closest <= distance) return sides[gaps.indexOf(closest)]
}

function sideBox(box: Box, side: Side, size: number): Box {
  const horizontal = side === 'left' || side === 'right'
  const width = horizontal ? Math.min(box.width, size) : box.width
  const height = horizontal ? box.height : Math.min(box.height, size)
  return { width, height, left: box.left + (side === 'right' ? box.width - width : 0),
    top: box.top + (side === 'bottom' ? box.height - height : 0) }
}

function snap(value: number, maximum: number, guides: number[]) {
  const nearest = guides.reduce((best, guide) => Math.abs(guide - value) < Math.abs(best - value) ? guide : best)
  return Math.max(0, Math.min(maximum, Math.abs(nearest - value) < 14 ? nearest : value))
}

function dropTarget(event: PointerEvent, root: DOMRect, drag: Drag, container: DockviewApi): Drop | undefined {
  const { clientX, clientY } = event
  if (clientX < 0 || clientY < 0 || clientX >= window.innerWidth || clientY >= window.innerHeight) return
  const x = clientX - root.left, y = clientY - root.top
  const bounds = { width: root.width, height: root.height, left: 0, top: 0 }
  const edge = nearestSide(Math.max(0, Math.min(root.width, x)), Math.max(0, Math.min(root.height, y)), bounds, 20)
  if (edge) {
    const horizontal = edge === 'left' || edge === 'right'
    const size = horizontal ? Math.min(drag.panel.width, root.width * 0.35) : Math.min(drag.panel.height, root.height * 0.35)
    return { side: edge, box: sideBox(bounds, edge, size) }
  }

  const peers = container.panels.filter(panel => panel.id !== drag.panel.id && panel.id !== documentPanel && !isPanelMinimized(panel))
  for (const peer of peers) {
    if (peer.api.location.type !== 'grid') continue
    const box = peer.group.api.boundingBox
    if (!box || x < box.left || x > box.left + box.width || y < box.top || y > box.top + box.height) continue
    const side = nearestSide(x, y, box, 24)
    if (side) return { side, group: peer.group, box: sideBox(box, side, (side === 'left' || side === 'right' ? box.width : box.height) / 2) }
  }

  const floating = drag.panel.location.type === 'floating'
  const { minimumWidth, minimumHeight } = panelMinimum(drag.panel.id)
  const width = Math.min(Math.max(minimumWidth, floating ? drag.panel.width : Math.min(drag.panel.width, 340)), root.width)
  const height = Math.min(Math.max(minimumHeight, floating ? drag.panel.height : Math.min(drag.panel.height, 400)), root.height)
  const leftGuides = [0, root.width - width], topGuides = [0, root.height - height]
  for (const peer of peers) {
    const box = peer.group.api.boundingBox
    if (!box || peer.api.location.type !== 'floating') continue
    leftGuides.push(box.left - width, box.left, box.left + box.width - width, box.left + box.width)
    topGuides.push(box.top - height, box.top, box.top + box.height - height, box.top + box.height)
  }
  return { box: { width, height, left: snap(x - Math.min(drag.grip, width - 18), root.width - width, leftGuides),
    top: snap(y - 15, root.height - height, topGuides) } }
}

function floatPanel(panel: DockviewPanelApi, container: DockviewApi, box: Box) {
  const documentGroup = container.getPanel(documentPanel)?.group
  const viewport = documentGroup?.element.getBoundingClientRect()
  const peers = panel.location.type === 'grid' && viewport ? container.groups
    .filter(group => group !== panel.group && group !== documentGroup && group.api.location.type === 'grid' && group.api.isVisible)
    .map(group => ({ group, before: group.element.getBoundingClientRect() })) : []

  container.addFloatingGroup(panel.group, { x: box.left, y: box.top, width: box.width, height: box.height })
  if (!viewport) return
  // Dockview redistributes the empty space across the remaining groups. Give
  // back any part of the old viewport that another docked group expanded into.
  for (const { group, before } of peers) {
    const after = group.element.getBoundingClientRect()
    const beside = before.bottom > viewport.top && before.top < viewport.bottom
    const across = before.right > viewport.left && before.left < viewport.right
    const width = beside && after.width > before.width &&
      ((before.right <= viewport.left && after.right > viewport.left) ||
       (before.left >= viewport.right && after.left < viewport.right)) ? before.width : undefined
    const height = across && after.height > before.height &&
      ((before.bottom <= viewport.top && after.bottom > viewport.top) ||
       (before.top >= viewport.bottom && after.top < viewport.bottom)) ? before.height : undefined
    if (width !== undefined || height !== undefined) group.api.setSize({ width, height })
  }
}

export function usePanelDrag(root: { current: HTMLDivElement | null }) {
  const drag = useRef<Drag | null>(null)
  const [preview, setPreview] = useState<Drop>()
  const cancel = () => { drag.current = null; setPreview(undefined) }

  const bind = (panel: DockviewPanelApi, container: DockviewApi) => ({
    onPointerDown: (event: PointerEvent<HTMLSpanElement>) => {
      if (event.button !== 0 || !event.isPrimary || panel.location.type === 'popout') return
      event.currentTarget.setPointerCapture(event.pointerId)
      panel.setActive()
      drag.current = { panel, x: event.clientX, y: event.clientY,
        grip: event.clientX - event.currentTarget.getBoundingClientRect().left, active: false }
    },
    onPointerMove: (event: PointerEvent<HTMLSpanElement>) => {
      const current = drag.current
      if (!current || !root.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      if (!current.active && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 5) return
      current.active = true
      setPreview(dropTarget(event, root.current.getBoundingClientRect(), current, container))
    },
    onPointerUp: (event: PointerEvent<HTMLSpanElement>) => {
      const current = drag.current
      cancel()
      if (!current?.active || !root.current) return
      const drop = dropTarget(event, root.current.getBoundingClientRect(), current, container)
      if (!drop) {
        void detachPanel(container, panel, event.screenX - current.grip, event.screenY - 15)
        return
      }
      const { side, group, box } = drop
      preserveCanvasPosition(root.current, () => {
        if (group && side) panel.moveTo({ group, position: side })
        else if (side) {
          panel.group.api.moveTo({ position: side })
          panel.group.api.setSize(side === 'left' || side === 'right' ? { width: box.width } : { height: box.height })
        } else {
          floatPanel(panel, container, box)
        }
      })
    },
    onLostPointerCapture: cancel,
    onPointerCancel: cancel,
  })
  return { bind, preview }
}
