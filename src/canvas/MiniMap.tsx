import { useRef } from 'react'
import type { BoardNode, NodeId, ThemeMode, ViewportState } from '../types/board'
import { getNodesBoundingBox } from './geometry'
import { getCardColorStyles } from '../utils/colors'

interface MiniMapProps {
  nodes: BoardNode[]
  selectedNodeIds: NodeId[]
  viewport: ViewportState
  canvasWidth: number
  canvasHeight: number
  theme: ThemeMode
  onJumpToWorld: (worldX: number, worldY: number) => void
}

const MAP_W = 196
const MAP_H = 128
const MAP_PAD = 12

export function MiniMap({
  nodes,
  selectedNodeIds,
  viewport,
  canvasWidth,
  canvasHeight,
  theme,
  onJumpToWorld,
}: MiniMapProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const draggingRef = useRef(false)
  const selectedSet = new Set(selectedNodeIds)

  const vpWorldX = -viewport.x / viewport.zoom
  const vpWorldY = -viewport.y / viewport.zoom
  const vpWorldW = canvasWidth / viewport.zoom
  const vpWorldH = canvasHeight / viewport.zoom

  const contentBounds = getNodesBoundingBox(nodes)

  const minX = Math.min(contentBounds ? contentBounds.x - 120 : vpWorldX, vpWorldX)
  const minY = Math.min(contentBounds ? contentBounds.y - 120 : vpWorldY, vpWorldY)
  const maxX = Math.max(
    contentBounds ? contentBounds.x + contentBounds.width + 120 : vpWorldX + vpWorldW,
    vpWorldX + vpWorldW,
  )
  const maxY = Math.max(
    contentBounds ? contentBounds.y + contentBounds.height + 120 : vpWorldY + vpWorldH,
    vpWorldY + vpWorldH,
  )

  const worldW = Math.max(400, maxX - minX)
  const worldH = Math.max(260, maxY - minY)

  const scale = Math.min((MAP_W - MAP_PAD * 2) / worldW, (MAP_H - MAP_PAD * 2) / worldH)
  const offsetX = (MAP_W - worldW * scale) / 2
  const offsetY = (MAP_H - worldH * scale) / 2

  const toMapX = (wx: number) => offsetX + (wx - minX) * scale
  const toMapY = (wy: number) => offsetY + (wy - minY) * scale

  const handlePointerToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    const mx = clientX - rect.left
    const my = clientY - rect.top
    const wx = (mx - offsetX) / scale + minX
    const wy = (my - offsetY) / scale + minY
    onJumpToWorld(wx, wy)
  }

  return (
    <div
      id="openboard-minimap"
      className="ob-panel overflow-hidden rounded-xl p-1 select-none"
      title="Mini-Map – Klicken oder Ziehen zum Navigieren"
    >
      <svg
        ref={svgRef}
        width={MAP_W}
        height={MAP_H}
        className="block cursor-pointer rounded-lg bg-(--ob-canvas-bg)"
        onMouseDown={(e) => {
          e.stopPropagation()
          draggingRef.current = true
          handlePointerToWorld(e.clientX, e.clientY)
          const onMove = (ev: MouseEvent) => {
            if (draggingRef.current) {
              handlePointerToWorld(ev.clientX, ev.clientY)
            }
          }
          const onUp = () => {
            draggingRef.current = false
            window.removeEventListener('mousemove', onMove)
            window.removeEventListener('mouseup', onUp)
          }
          window.addEventListener('mousemove', onMove)
          window.addEventListener('mouseup', onUp)
        }}
      >
        {nodes.map((node) => {
          let fill = theme === 'dark' ? '#475569' : '#94a3b8'
          if (node.type === 'card' || node.type === 'mindmap') {
            fill = getCardColorStyles(node.color, theme).accent
          } else if (node.type === 'pdf') {
            fill = '#ef4444'
          } else if (node.type === 'image') {
            fill = '#14b8a6'
          } else if (node.type === 'file') {
            fill = '#f59e0b'
          }

          return (
            <rect
              key={node.id}
              x={toMapX(node.x)}
              y={toMapY(node.y)}
              width={Math.max(4, node.width * scale)}
              height={Math.max(3, node.height * scale)}
              rx={2}
              fill={fill}
              opacity={selectedSet.has(node.id) ? 1 : 0.72}
              stroke={selectedSet.has(node.id) ? 'var(--ob-accent)' : 'none'}
              strokeWidth={selectedSet.has(node.id) ? 1.5 : 0}
            />
          )
        })}

        {/* Current viewport box */}
        <rect
          x={toMapX(vpWorldX)}
          y={toMapY(vpWorldY)}
          width={Math.max(12, vpWorldW * scale)}
          height={Math.max(10, vpWorldH * scale)}
          rx={3}
          fill="var(--ob-selection-bg)"
          stroke="var(--ob-accent)"
          strokeWidth={1.5}
        />
      </svg>
    </div>
  )
}
