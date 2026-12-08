import type {
  BoardDocument,
  BoardEdge,
  BoardNode,
  CardNode,
  FileNode,
  GroupId,
  ImageNode,
  MindmapNode,
  NodeId,
  PdfNode,
  Point,
  Rect,
  ThemeMode,
} from '../types/board'
import { computeConnectorGeometry, getNodesBoundingBox } from '../canvas/geometry'
import { getHiddenMindmapNodeIds, getMindmapChildren } from '../mindmap/layout'
import { getCardColorStyles, getEdgeColor } from './colors'
import { formatFileSize, getFilePresentation } from './fileMeta'
import { getAssetObjectUrl } from '../store/persistence'

export type ExportBackgroundMode = 'theme' | 'light' | 'dark' | 'transparent'

export function safeFilename(title: string, fallback = 'openboard'): string {
  const cleaned = (title || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9äöüß_-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || fallback
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Exports Mindmap hierarchies on the board into a clean, hierarchical Markdown outline.
 * If specific Mindmap nodes are selected, exports their root tree(s); otherwise exports all Mindmaps.
 */
export function exportMindmapToMarkdown(
  doc: BoardDocument,
  selectedNodeIds: NodeId[] = [],
): { markdown: string; rootCount: number; nodeCount: number } {
  const allMindmaps = Object.values(doc.nodes).filter(
    (n): n is MindmapNode => n.type === 'mindmap',
  )
  if (allMindmaps.length === 0) {
    return { markdown: '', rootCount: 0, nodeCount: 0 }
  }

  const selectedRootIds = new Set<NodeId>()
  for (const id of selectedNodeIds) {
    const node = doc.nodes[id]
    if (node?.type === 'mindmap') {
      selectedRootIds.add(node.rootId)
    }
  }

  const roots = allMindmaps
    .filter((n) => n.parentId === null)
    .filter((n) => selectedRootIds.size === 0 || selectedRootIds.has(n.id))
    .sort((a, b) => a.y - b.y || a.x - b.x)

  const sections: string[] = []
  let nodeCount = 0

  const appendNotes = (lines: string[], notes: string | undefined, indent: string) => {
    const trimmed = notes?.trim()
    if (!trimmed) return
    for (const rawLine of trimmed.split('\n')) {
      const line = rawLine.trimEnd()
      if (!line.trim()) continue
      lines.push(`${indent}${line}`)
    }
  }

  const walkChildren = (parentId: NodeId, depth: number, lines: string[]) => {
    const children = getMindmapChildren(doc.nodes, parentId)
    // For root nodes with bilateral branches, keep right then left or preserve explicit order
    const ordered =
      depth === 0
        ? [
            ...children.filter((c) => c.side === 'right'),
            ...children.filter((c) => c.side === 'left'),
          ]
        : children

    const indent = '  '.repeat(depth)
    for (const child of ordered) {
      nodeCount += 1
      const title = child.text.trim() || 'Unbenannter Knoten'
      lines.push(`${indent}- ${title}`)
      appendNotes(lines, child.notes, `${indent}  `)
      walkChildren(child.id, depth + 1, lines)
    }
  }

  for (const root of roots) {
    nodeCount += 1
    const lines: string[] = [`# ${root.text.trim() || 'Mindmap'}`]
    if (root.notes?.trim()) {
      lines.push('')
      appendNotes(lines, root.notes, '')
    }
    const children = getMindmapChildren(doc.nodes, root.id)
    if (children.length > 0) {
      lines.push('')
      walkChildren(root.id, 0, lines)
    }
    sections.push(lines.join('\n'))
  }

  return {
    markdown: sections.join('\n\n---\n\n'),
    rootCount: roots.length,
    nodeCount,
  }
}

/* -------------------------------------------------------------------------- */
/* High-Resolution Canvas 2D Board Renderer (PNG & Printable PDF)             */
/* -------------------------------------------------------------------------- */

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function cleanMarkdownLine(raw: string): {
  text: string
  bold?: boolean
  heading?: boolean
  indent: number
} {
  const trimmed = raw.trimEnd()
  const leadingSpaces = trimmed.length - trimmed.trimStart().length
  const indent = Math.min(3, Math.floor(leadingSpaces / 2)) * 12
  let s = trimmed.trimStart()

  if (/^#{1,3}\s+/.test(s)) {
    return {
      text: s.replace(/^#{1,3}\s+/, '').replace(/[*_`~]/g, ''),
      bold: true,
      heading: true,
      indent: 0,
    }
  }

  s = s
    .replace(/^[-*+]\s+\[x\]\s+/i, '☑ ')
    .replace(/^[-*+]\s+\[\s\]\s+/, '☐ ')
    .replace(/^[-*+]\s+/, '• ')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')

  return { text: s, indent }
}

function drawWrappedLines(
  ctx: CanvasRenderingContext2D,
  rawMarkdown: string,
  x: number,
  y: number,
  maxWidth: number,
  maxHeight: number,
  baseColor: string,
  mutedColor: string,
  fontSize = 12.5,
): void {
  const lineHeight = fontSize * 1.48
  let cursorY = y
  const bottomLimit = y + maxHeight
  const rawLines = rawMarkdown.split('\n')

  for (const raw of rawLines) {
    if (cursorY + lineHeight > bottomLimit) break
    if (!raw.trim()) {
      cursorY += lineHeight * 0.45
      continue
    }
    const { text, bold, heading, indent } = cleanMarkdownLine(raw)
    ctx.font = `${bold ? '600' : '400'} ${heading ? fontSize + 1 : fontSize}px Inter, system-ui, -apple-system, sans-serif`
    ctx.fillStyle = text.startsWith('☑ ') ? mutedColor : baseColor

    const availW = Math.max(40, maxWidth - indent)
    const words = text.split(/\s+/)
    let line = ''

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (ctx.measureText(candidate).width <= availW || !line) {
        line = candidate
      } else {
        if (cursorY + lineHeight > bottomLimit) break
        ctx.fillText(line, x + indent, cursorY)
        cursorY += lineHeight
        line = word
      }
    }
    if (line && cursorY + lineHeight <= bottomLimit) {
      ctx.fillText(line, x + indent, cursorY)
      cursorY += lineHeight
    }
  }
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  from: Point,
  to: Point,
  color: string,
  size = 9,
): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x)
  ctx.save()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(to.x, to.y)
  ctx.lineTo(
    to.x - size * Math.cos(angle - Math.PI / 6),
    to.y - size * Math.sin(angle - Math.PI / 6),
  )
  ctx.lineTo(
    to.x - size * Math.cos(angle + Math.PI / 6),
    to.y - size * Math.sin(angle + Math.PI / 6),
  )
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function loadHtmlImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function drawMindmapBranch(
  ctx: CanvasRenderingContext2D,
  parent: MindmapNode,
  child: MindmapNode,
  theme: ThemeMode,
): void {
  const pCx = parent.x + parent.width / 2
  const cCx = child.x + child.width / 2
  const goesRight = cCx >= pCx
  const startX = goesRight ? parent.x + parent.width : parent.x
  const startY = parent.y + parent.height / 2
  const endX = goesRight ? child.x : child.x + child.width
  const endY = child.y + child.height / 2
  const span = Math.max(36, Math.abs(endX - startX) * 0.52)
  const dir = goesRight ? 1 : -1

  ctx.save()
  ctx.strokeStyle = getCardColorStyles(child.color, theme).accent
  ctx.globalAlpha = theme === 'dark' ? 0.8 : 0.75
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(startX, startY)
  ctx.bezierCurveTo(startX + dir * span, startY, endX - dir * span, endY, endX, endY)
  ctx.stroke()
  ctx.restore()
}

function drawEdge(
  ctx: CanvasRenderingContext2D,
  edge: BoardEdge,
  source: BoardNode,
  target: BoardNode,
  theme: ThemeMode,
): void {
  const geom = computeConnectorGeometry(source, target, edge.style)
  const stroke = getEdgeColor(edge.color, theme)

  ctx.save()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  if (edge.dashed) ctx.setLineDash([6, 5])
  ctx.beginPath()
  ctx.moveTo(geom.start.x, geom.start.y)
  if (edge.style === 'straight') {
    ctx.lineTo(geom.end.x, geom.end.y)
  } else {
    ctx.bezierCurveTo(geom.c1.x, geom.c1.y, geom.c2.x, geom.c2.y, geom.end.x, geom.end.y)
  }
  ctx.stroke()
  ctx.setLineDash([])

  if (edge.arrowEnd) {
    drawArrowhead(ctx, edge.style === 'straight' ? geom.start : geom.c2, geom.end, stroke)
  }
  if (edge.arrowStart) {
    drawArrowhead(ctx, edge.style === 'straight' ? geom.end : geom.c1, geom.start, stroke)
  }

  if (edge.label.trim()) {
    ctx.font = '500 11px Inter, system-ui, -apple-system, sans-serif'
    const textW = ctx.measureText(edge.label).width
    const pillW = textW + 18
    const pillH = 22
    const px = geom.mid.x - pillW / 2
    const py = geom.mid.y - pillH / 2
    roundedRectPath(ctx, px, py, pillW, pillH, 11)
    ctx.fillStyle = theme === 'dark' ? '#181c23' : '#ffffff'
    ctx.fill()
    ctx.strokeStyle = theme === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.16)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.fillStyle = stroke
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(edge.label, geom.mid.x, geom.mid.y + 0.5)
  }
  ctx.restore()
}

function drawCardNode(ctx: CanvasRenderingContext2D, node: CardNode, theme: ThemeMode): void {
  const palette = getCardColorStyles(node.color, theme)
  const textColor = theme === 'dark' ? '#f1f5f9' : '#0f172a'
  const mutedColor = theme === 'dark' ? '#94a3b8' : '#64748b'

  ctx.save()
  ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.4)' : 'rgba(15,23,42,0.08)'
  ctx.shadowBlur = 12
  ctx.shadowOffsetY = 3
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.fillStyle = palette.bg
  ctx.fill()
  ctx.shadowColor = 'transparent'

  // Clip interior
  ctx.save()
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.clip()

  const headerH = 36
  ctx.fillStyle = palette.headerBg
  ctx.fillRect(node.x, node.y, node.width, headerH)

  // Header accent dot
  ctx.beginPath()
  ctx.arc(node.x + 16, node.y + headerH / 2, 4, 0, Math.PI * 2)
  ctx.fillStyle = palette.accent
  ctx.fill()

  // Title
  ctx.font = '600 13px Inter, system-ui, -apple-system, sans-serif'
  ctx.fillStyle = textColor
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(node.title || 'Unbenannte Karte', node.x + 28, node.y + headerH / 2, node.width - 42)

  // Header divider
  ctx.strokeStyle = palette.border
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(node.x, node.y + headerH)
  ctx.lineTo(node.x + node.width, node.y + headerH)
  ctx.stroke()

  // Body content
  if (node.content?.trim()) {
    ctx.textBaseline = 'top'
    drawWrappedLines(
      ctx,
      node.content,
      node.x + 14,
      node.y + headerH + 12,
      node.width - 28,
      node.height - headerH - 22,
      textColor,
      mutedColor,
      12.5,
    )
  }
  ctx.restore()

  // Outer border
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.strokeStyle = palette.border
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()
}

function drawMindmapNode(
  ctx: CanvasRenderingContext2D,
  node: MindmapNode,
  theme: ThemeMode,
): void {
  const palette = getCardColorStyles(node.color, theme)
  const isRoot = node.parentId === null
  const hasNotes = Boolean(node.notes?.trim())
  const textColor = theme === 'dark' ? '#f1f5f9' : '#0f172a'
  const mutedColor = theme === 'dark' ? '#94a3b8' : '#64748b'

  ctx.save()
  ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.42)' : 'rgba(15,23,42,0.09)'
  ctx.shadowBlur = isRoot ? 14 : 8
  ctx.shadowOffsetY = 2

  const radius = isRoot ? 14 : 11
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, radius)
  ctx.fillStyle = isRoot && !hasNotes ? palette.mindmapRootBg : palette.mindmapBg
  ctx.fill()
  ctx.shadowColor = 'transparent'

  ctx.save()
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, radius)
  ctx.clip()

  if (hasNotes) {
    const headerH = 38
    ctx.fillStyle = isRoot ? palette.mindmapRootBg : palette.headerBg
    ctx.fillRect(node.x, node.y, node.width, headerH)

    if (!isRoot) {
      ctx.fillStyle = palette.accent
      const barX = node.side === 'left' ? node.x + node.width - 4 : node.x
      ctx.fillRect(barX, node.y, 4, node.height)
    }

    ctx.font = `${isRoot ? '700 14px' : '600 13px'} Inter, system-ui, -apple-system, sans-serif`
    ctx.fillStyle = isRoot ? palette.mindmapRootText : textColor
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(node.text || 'Knoten', node.x + 14, node.y + headerH / 2, node.width - 28)

    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(node.x, node.y + headerH)
    ctx.lineTo(node.x + node.width, node.y + headerH)
    ctx.stroke()

    ctx.textBaseline = 'top'
    drawWrappedLines(
      ctx,
      node.notes ?? '',
      node.x + 14,
      node.y + headerH + 10,
      node.width - 28,
      node.height - headerH - 18,
      textColor,
      mutedColor,
      12,
    )
  } else {
    if (!isRoot) {
      ctx.fillStyle = palette.accent
      const barX = node.side === 'left' ? node.x + node.width - 4 : node.x
      ctx.fillRect(barX, node.y, 4, node.height)
    }

    ctx.font = `${isRoot ? '700 14.5px' : '500 13px'} Inter, system-ui, -apple-system, sans-serif`
    ctx.fillStyle = isRoot ? palette.mindmapRootText : textColor
    ctx.textAlign = isRoot ? 'center' : node.side === 'left' ? 'right' : 'left'
    ctx.textBaseline = 'middle'
    const textX = isRoot
      ? node.x + node.width / 2
      : node.side === 'left'
        ? node.x + node.width - 14
        : node.x + 14
    ctx.fillText(node.text || 'Knoten', textX, node.y + node.height / 2, node.width - 26)
  }
  ctx.restore()

  roundedRectPath(ctx, node.x, node.y, node.width, node.height, radius)
  ctx.strokeStyle = isRoot ? palette.mindmapRootBg : palette.border
  ctx.lineWidth = isRoot ? 1.5 : 1.4
  ctx.stroke()
  ctx.restore()
}

function drawImageNode(
  ctx: CanvasRenderingContext2D,
  node: ImageNode,
  img: HTMLImageElement | null,
  theme: ThemeMode,
): void {
  ctx.save()
  ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.4)' : 'rgba(15,23,42,0.08)'
  ctx.shadowBlur = 10
  ctx.shadowOffsetY = 2
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.fillStyle = theme === 'dark' ? '#1e232c' : '#ffffff'
  ctx.fill()
  ctx.shadowColor = 'transparent'

  ctx.save()
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.clip()
  if (img) {
    ctx.drawImage(img, node.x, node.y, node.width, node.height)
  } else {
    ctx.fillStyle = theme === 'dark' ? '#94a3b8' : '#64748b'
    ctx.font = '500 12px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(node.alt || 'Bild', node.x + node.width / 2, node.y + node.height / 2)
  }
  ctx.restore()

  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.strokeStyle = theme === 'dark' ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)'
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.restore()
}

function drawPdfNode(ctx: CanvasRenderingContext2D, node: PdfNode, theme: ThemeMode): void {
  ctx.save()
  ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.4)' : 'rgba(15,23,42,0.09)'
  ctx.shadowBlur = 12
  ctx.shadowOffsetY = 3
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.fillStyle = theme === 'dark' ? '#1c212b' : '#ffffff'
  ctx.fill()
  ctx.shadowColor = 'transparent'

  ctx.save()
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.clip()

  const headerH = 38
  ctx.fillStyle = theme === 'dark' ? '#232936' : '#f8fafc'
  ctx.fillRect(node.x, node.y, node.width, headerH)

  // Red PDF badge
  roundedRectPath(ctx, node.x + 12, node.y + 9, 34, 20, 5)
  ctx.fillStyle = '#dc2626'
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 10px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('PDF', node.x + 29, node.y + 19.5)

  ctx.fillStyle = theme === 'dark' ? '#f1f5f9' : '#0f172a'
  ctx.font = '600 12.5px Inter, system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(node.title || 'Dokument.pdf', node.x + 54, node.y + headerH / 2, node.width - 68)

  // Document placeholder body
  ctx.fillStyle = theme === 'dark' ? '#94a3b8' : '#64748b'
  ctx.font = '500 12px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(
    `${node.pageCount || 1} ${(node.pageCount || 1) === 1 ? 'Seite' : 'Seiten'}`,
    node.x + node.width / 2,
    node.y + headerH + (node.height - headerH) / 2,
  )
  ctx.restore()

  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.strokeStyle = theme === 'dark' ? '#323a4a' : '#d6dde8'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()
}

function drawFileNode(ctx: CanvasRenderingContext2D, node: FileNode, theme: ThemeMode) {
  ctx.save()
  ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.4)' : 'rgba(15,23,42,0.08)'
  ctx.shadowBlur = 10
  ctx.shadowOffsetY = 3

  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.fillStyle = theme === 'dark' ? '#161b26' : '#ffffff'
  ctx.fill()
  ctx.shadowColor = 'transparent'

  const pres = getFilePresentation(node.fileName, node.mimeType)

  ctx.save()
  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.clip()

  const iconSize = 42
  const iconX = node.x + 14
  const iconY = node.y + (node.height - iconSize) / 2
  roundedRectPath(ctx, iconX, iconY, iconSize, iconSize, 10)
  ctx.fillStyle = `${pres.accentHex}22`
  ctx.fill()

  ctx.fillStyle = pres.accentHex
  ctx.font = '700 10px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(pres.extLabel.slice(0, 5), iconX + iconSize / 2, iconY + iconSize / 2)

  const textX = iconX + iconSize + 12
  const maxTextW = Math.max(40, node.width - (iconSize + 40))

  ctx.fillStyle = theme === 'dark' ? '#f1f5f9' : '#0f172a'
  ctx.font = '600 13px Inter, system-ui, sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(node.fileName || 'Datei', textX, node.y + node.height / 2 - 9, maxTextW)

  ctx.fillStyle = theme === 'dark' ? '#94a3b8' : '#64748b'
  ctx.font = '500 11px Inter, system-ui, sans-serif'
  ctx.fillText(
    `${pres.extLabel} · ${formatFileSize(node.size)}`,
    textX,
    node.y + node.height / 2 + 10,
    maxTextW,
  )
  ctx.restore()

  roundedRectPath(ctx, node.x, node.y, node.width, node.height, 12)
  ctx.strokeStyle = theme === 'dark' ? '#323a4a' : '#d6dde8'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()
}

export async function exportBoardToPng(
  doc: BoardDocument,
  options: {
    theme: ThemeMode
    background: ExportBackgroundMode
    scale?: number
    collapsedMindmapIds?: Record<NodeId, true>
  },
): Promise<Blob> {
  const hidden = getHiddenMindmapNodeIds(doc.nodes, options.collapsedMindmapIds)
  const visibleNodes = Object.values(doc.nodes)
    .filter((n) => !hidden.has(n.id))
    .sort((a, b) => a.zIndex - b.zIndex)

  if (visibleNodes.length === 0) {
    throw new Error('Das Board enthält keine sichtbaren Elemente.')
  }

  const bounds = getNodesBoundingBox(visibleNodes)
  if (!bounds) {
    throw new Error('Board-Grenzen konnten nicht berechnet werden.')
  }

  const padding = 64
  const worldW = Math.max(120, bounds.width + padding * 2)
  const worldH = Math.max(120, bounds.height + padding * 2)

  // Cap canvas dimensions safely while aiming for crisp 2× HD
  const desiredScale = options.scale ?? 2
  const maxDim = 4800
  const scale = Math.min(
    desiredScale,
    maxDim / Math.max(worldW, worldH),
  )

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(worldW * scale))
  canvas.height = Math.max(1, Math.round(worldH * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Canvas-Export wird von diesem Browser nicht unterstützt.')
  }

  const renderTheme: ThemeMode =
    options.background === 'light'
      ? 'light'
      : options.background === 'dark'
        ? 'dark'
        : options.theme

  ctx.scale(scale, scale)

  // Background fill
  if (options.background !== 'transparent') {
    ctx.fillStyle = renderTheme === 'dark' ? '#111419' : '#f6f7f9'
    ctx.fillRect(0, 0, worldW, worldH)
  }

  ctx.translate(-bounds.x + padding, -bounds.y + padding)

  // 1. Group frames
  const grouped = new Map<GroupId, BoardNode[]>()
  for (const node of visibleNodes) {
    if (node.groupId) {
      const list = grouped.get(node.groupId) ?? []
      list.push(node)
      grouped.set(node.groupId, list)
    }
  }
  for (const members of grouped.values()) {
    if (members.length < 2) continue
    const gb = getNodesBoundingBox(members)
    if (!gb) continue
    const r: Rect = {
      x: gb.x - 14,
      y: gb.y - 14,
      width: gb.width + 28,
      height: gb.height + 28,
    }
    ctx.save()
    roundedRectPath(ctx, r.x, r.y, r.width, r.height, 16)
    ctx.fillStyle =
      renderTheme === 'dark' ? 'rgba(59,130,246,0.05)' : 'rgba(37,99,235,0.03)'
    ctx.fill()
    ctx.strokeStyle =
      renderTheme === 'dark' ? 'rgba(96,165,250,0.4)' : 'rgba(37,99,235,0.35)'
    ctx.lineWidth = 1.5
    ctx.setLineDash([6, 4])
    ctx.stroke()
    ctx.restore()
  }

  // 2. Mindmap curves
  for (const node of visibleNodes) {
    if (node.type !== 'mindmap' || !node.parentId) continue
    const parent = doc.nodes[node.parentId]
    if (!parent || parent.type !== 'mindmap' || hidden.has(parent.id)) continue
    drawMindmapBranch(ctx, parent, node, renderTheme)
  }

  // 3. Explicit connector edges
  for (const edge of Object.values(doc.edges)) {
    if (hidden.has(edge.sourceNodeId) || hidden.has(edge.targetNodeId)) continue
    const source = doc.nodes[edge.sourceNodeId]
    const target = doc.nodes[edge.targetNodeId]
    if (!source || !target) continue
    drawEdge(ctx, edge, source, target, renderTheme)
  }

  // 4. Preload images in parallel
  const loadedImages = new Map<NodeId, HTMLImageElement | null>()
  await Promise.all(
    visibleNodes
      .filter((n): n is ImageNode => n.type === 'image')
      .map(async (imgNode) => {
        const url = await getAssetObjectUrl(imgNode.assetId)
        const el = url ? await loadHtmlImage(url) : null
        loadedImages.set(imgNode.id, el)
      }),
  )

  // 5. Render nodes in zIndex order
  for (const node of visibleNodes) {
    if (node.type === 'card') {
      drawCardNode(ctx, node, renderTheme)
    } else if (node.type === 'mindmap') {
      drawMindmapNode(ctx, node, renderTheme)
    } else if (node.type === 'image') {
      drawImageNode(ctx, node, loadedImages.get(node.id) ?? null, renderTheme)
    } else if (node.type === 'pdf') {
      drawPdfNode(ctx, node, renderTheme)
    } else if (node.type === 'file') {
      drawFileNode(ctx, node, renderTheme)
    }
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('PNG konnte nicht erzeugt werden.'))
    }, 'image/png')
  })
}

/**
 * Generates a print-ready high-resolution board sheet and invokes window.print()
 * (user can save directly as PDF or print cleanly without floating toolbars).
 */
export async function printBoardAsPdf(
  doc: BoardDocument,
  collapsedMindmapIds?: Record<NodeId, true>,
): Promise<void> {
  const blob = await exportBoardToPng(doc, {
    theme: 'light',
    background: 'light',
    scale: 2,
    collapsedMindmapIds,
  })
  const objectUrl = URL.createObjectURL(blob)

  const existing = document.getElementById('ob-print-root')
  if (existing) existing.remove()

  const root = document.createElement('div')
  root.id = 'ob-print-root'

  const header = document.createElement('div')
  header.className = 'ob-print-header'
  header.textContent = doc.meta.title || 'OpenBoard'

  const img = document.createElement('img')
  img.src = objectUrl
  img.alt = doc.meta.title || 'OpenBoard'
  img.className = 'ob-print-image'

  root.appendChild(header)
  root.appendChild(img)
  document.body.appendChild(root)

  await new Promise<void>((resolve) => {
    if (img.complete) resolve()
    else {
      img.onload = () => resolve()
      img.onerror = () => resolve()
    }
  })

  const cleanup = () => {
    root.remove()
    URL.revokeObjectURL(objectUrl)
    window.removeEventListener('afterprint', cleanup)
  }

  window.addEventListener('afterprint', cleanup)
  window.print()
  // Safety fallback cleanup in case afterprint doesn't fire in headless/some browsers
  window.setTimeout(cleanup, 15000)
}
