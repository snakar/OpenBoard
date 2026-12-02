import type { BoardNode, Point, Rect, ViewportState } from '../types/board'

export const MIN_ZOOM = 0.15
export const MAX_ZOOM = 3.0
export const DEFAULT_GRID_SIZE = 24

export function screenToWorld(
  screenX: number,
  screenY: number,
  viewport: ViewportState,
  canvasRect: DOMRect,
): Point {
  return {
    x: (screenX - canvasRect.left - viewport.x) / viewport.zoom,
    y: (screenY - canvasRect.top - viewport.y) / viewport.zoom,
  }
}

export function worldToScreen(worldX: number, worldY: number, viewport: ViewportState): Point {
  return {
    x: worldX * viewport.zoom + viewport.x,
    y: worldY * viewport.zoom + viewport.y,
  }
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

export function snapValue(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 0) return value
  return Math.round(value / gridSize) * gridSize
}

export function normalizeRect(a: Point, b: Point): Rect {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  }
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

export function getNodesBoundingBox(nodes: BoardNode[]): Rect | null {
  if (nodes.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const n of nodes) {
    if (n.x < minX) minX = n.x
    if (n.y < minY) minY = n.y
    if (n.x + n.width > maxX) maxX = n.x + n.width
    if (n.y + n.height > maxY) maxY = n.y + n.height
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  }
}

export function computeFitViewport(
  nodes: BoardNode[],
  containerWidth: number,
  containerHeight: number,
  padding = 96,
): ViewportState {
  const bounds = getNodesBoundingBox(nodes)
  if (!bounds || containerWidth <= 0 || containerHeight <= 0) {
    return { x: containerWidth / 2, y: containerHeight / 2, zoom: 1 }
  }

  const availW = Math.max(120, containerWidth - padding * 2)
  const availH = Math.max(120, containerHeight - padding * 2)
  const scaleX = availW / Math.max(1, bounds.width)
  const scaleY = availH / Math.max(1, bounds.height)
  const zoom = clampZoom(Math.min(1.15, Math.min(scaleX, scaleY)))

  const centerX = bounds.x + bounds.width / 2
  const centerY = bounds.y + bounds.height / 2

  return {
    x: containerWidth / 2 - centerX * zoom,
    y: containerHeight / 2 - centerY * zoom,
    zoom,
  }
}

export type AnchorSide = 'top' | 'right' | 'bottom' | 'left'

export interface EdgeGeometry {
  start: Point
  end: Point
  c1: Point
  c2: Point
  mid: Point
  path: string
  startSide: AnchorSide
  endSide: AnchorSide
}

function getSideAnchor(node: Rect, side: AnchorSide): Point {
  switch (side) {
    case 'top':
      return { x: node.x + node.width / 2, y: node.y }
    case 'right':
      return { x: node.x + node.width, y: node.y + node.height / 2 }
    case 'bottom':
      return { x: node.x + node.width / 2, y: node.y + node.height }
    case 'left':
      return { x: node.x, y: node.y + node.height / 2 }
  }
}

function getNormal(side: AnchorSide): Point {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 }
    case 'right':
      return { x: 1, y: 0 }
    case 'bottom':
      return { x: 0, y: 1 }
    case 'left':
      return { x: -1, y: 0 }
  }
}

/**
 * Picks natural anchor sides on source and target rects and computes a smooth
 * cubic Bezier or straight SVG path along with its exact visual midpoint.
 */
export function computeConnectorGeometry(
  source: Rect,
  target: Rect,
  style: 'bezier' | 'straight',
): EdgeGeometry {
  const sCx = source.x + source.width / 2
  const sCy = source.y + source.height / 2
  const tCx = target.x + target.width / 2
  const tCy = target.y + target.height / 2

  const dx = tCx - sCx
  const dy = tCy - sCy

  let startSide: AnchorSide
  let endSide: AnchorSide

  const horizGap =
    dx >= 0
      ? target.x - (source.x + source.width)
      : source.x - (target.x + target.width)
  const vertGap =
    dy >= 0
      ? target.y - (source.y + source.height)
      : source.y - (target.y + target.height)

  if (horizGap >= vertGap || Math.abs(dx) * 0.85 >= Math.abs(dy)) {
    startSide = dx >= 0 ? 'right' : 'left'
    endSide = dx >= 0 ? 'left' : 'right'
  } else {
    startSide = dy >= 0 ? 'bottom' : 'top'
    endSide = dy >= 0 ? 'top' : 'bottom'
  }

  const start = getSideAnchor(source, startSide)
  const end = getSideAnchor(target, endSide)

  if (style === 'straight') {
    const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
    return {
      start,
      end,
      c1: start,
      c2: end,
      mid,
      path: `M ${start.x} ${start.y} L ${end.x} ${end.y}`,
      startSide,
      endSide,
    }
  }

  const dist = Math.hypot(end.x - start.x, end.y - start.y)
  const offset = Math.max(44, Math.min(180, dist * 0.36))
  const n1 = getNormal(startSide)
  const n2 = getNormal(endSide)

  const c1 = { x: start.x + n1.x * offset, y: start.y + n1.y * offset }
  const c2 = { x: end.x + n2.x * offset, y: end.y + n2.y * offset }

  // Cubic Bezier midpoint at t = 0.5
  const mid = {
    x: 0.125 * start.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * end.x,
    y: 0.125 * start.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * end.y,
  }

  return {
    start,
    end,
    c1,
    c2,
    mid,
    path: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`,
    startSide,
    endSide,
  }
}

/** Smooth horizontal mindmap branch curve connecting parent edge to child edge */
export function computeMindmapCurve(parent: Rect, child: Rect): string {
  const pCx = parent.x + parent.width / 2
  const cCx = child.x + child.width / 2
  const goesRight = cCx >= pCx

  const startX = goesRight ? parent.x + parent.width : parent.x
  const startY = parent.y + parent.height / 2
  const endX = goesRight ? child.x : child.x + child.width
  const endY = child.y + child.height / 2

  const span = Math.max(36, Math.abs(endX - startX) * 0.52)
  const dir = goesRight ? 1 : -1

  const c1x = startX + dir * span
  const c2x = endX - dir * span

  return `M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`
}
