import { memo, useEffect, useRef, useState } from 'react'
import type {
  BoardEdge,
  BoardNode,
  EdgeId,
  MindmapNode,
  NodeId,
  Point,
  ThemeMode,
} from '../types/board'
import { computeConnectorGeometry, computeMindmapCurve } from './geometry'
import { getCardColorStyles, getEdgeColor } from '../utils/colors'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'

export interface DraftConnection {
  sourceNodeId: NodeId
  targetPoint: Point
}

interface EdgeLayerProps {
  nodes: Record<NodeId, BoardNode>
  edges: Record<EdgeId, BoardEdge>
  hiddenNodeIds: Set<NodeId>
  selectedEdgeIds: EdgeId[]
  editingEdgeId: EdgeId | null
  draftConnection: DraftConnection | null
  theme: ThemeMode
}

interface EdgeLabelEditorProps {
  edge: BoardEdge
  mid: Point
  isSelected: boolean
  isEditing: boolean
  theme: ThemeMode
}

function EdgeLabelInput({
  initialValue,
  onCommit,
}: {
  initialValue: string
  onCommit: (nextValue: string) => void
}) {
  const [draft, setDraft] = useState(initialValue)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  return (
    <input
      ref={inputRef}
      type="text"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onCommit(draft)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter' || e.key === 'Escape') {
          e.preventDefault()
          onCommit(draft)
        }
      }}
      placeholder="Beschriftung…"
      className="h-6 min-w-[96px] rounded-full border px-2.5 text-center text-xs font-medium shadow-sm outline-none"
      style={{
        backgroundColor: 'var(--ob-surface)',
        borderColor: 'var(--ob-accent)',
        color: 'var(--ob-text)',
      }}
    />
  )
}

function EdgeLabelOverlay({
  edge,
  mid,
  isSelected,
  isEditing,
  theme,
}: EdgeLabelEditorProps) {
  const updateEdge = useBoardStore((s) => s.updateEdge)
  const selectEdges = useUIStore((s) => s.selectEdges)
  const setEditingEdgeId = useUIStore((s) => s.setEditingEdgeId)

  if (!edge.label && !isEditing) return null

  const commit = (raw: string) => {
    const trimmed = raw.trim()
    if (trimmed !== edge.label) {
      updateEdge(edge.id, { label: trimmed }, 'Verbindungslabel bearbeiten')
    }
    setEditingEdgeId(null)
  }

  const accent = isSelected
    ? 'var(--ob-edge-selected)'
    : getEdgeColor(edge.color, theme)

  return (
    <div
      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: mid.x, top: mid.y, zIndex: 900 }}
      onMouseDown={(e) => {
        e.stopPropagation()
        selectEdges([edge.id], e.shiftKey)
      }}
      onDoubleClick={(e) => {
        e.stopPropagation()
        setEditingEdgeId(edge.id)
      }}
    >
      {isEditing ? (
        <EdgeLabelInput initialValue={edge.label} onCommit={commit} />
      ) : (
        <div
          className="cursor-pointer whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-medium shadow-xs transition-transform hover:scale-105"
          style={{
            backgroundColor: 'var(--ob-surface)',
            borderColor: isSelected ? 'var(--ob-accent)' : 'var(--ob-border-strong)',
            color: accent,
          }}
        >
          {edge.label}
        </div>
      )}
    </div>
  )
}

export const EdgeLayer = memo(function EdgeLayer({
  nodes,
  edges,
  hiddenNodeIds,
  selectedEdgeIds,
  editingEdgeId,
  draftConnection,
  theme,
}: EdgeLayerProps) {
  const selectEdges = useUIStore((s) => s.selectEdges)
  const setEditingEdgeId = useUIStore((s) => s.setEditingEdgeId)

  const selectedSet = new Set(selectedEdgeIds)

  // Mindmap branch edges derived cleanly from flat `parentId` references
  const mindmapLinks: Array<{ id: string; path: string; color: string }> = []
  for (const node of Object.values(nodes)) {
    if (node.type !== 'mindmap' || !node.parentId) continue
    if (hiddenNodeIds.has(node.id)) continue
    const parent = nodes[node.parentId] as MindmapNode | undefined
    if (!parent || parent.type !== 'mindmap' || hiddenNodeIds.has(parent.id)) continue
    const path = computeMindmapCurve(parent, node)
    const stroke = getCardColorStyles(node.color, theme).accent
    mindmapLinks.push({ id: `mm_${parent.id}_${node.id}`, path, color: stroke })
  }

  // Explicit user-created connector edges
  const renderedEdges: Array<{
    edge: BoardEdge
    geom: ReturnType<typeof computeConnectorGeometry>
    stroke: string
    isSelected: boolean
  }> = []

  const markerColors = new Set<string>(['#2563eb', '#60a5fa', '#64748b', '#94a3b8'])

  for (const edge of Object.values(edges)) {
    if (hiddenNodeIds.has(edge.sourceNodeId) || hiddenNodeIds.has(edge.targetNodeId)) {
      continue
    }
    const source = nodes[edge.sourceNodeId]
    const target = nodes[edge.targetNodeId]
    if (!source || !target) continue

    const isSelected = selectedSet.has(edge.id)
    const stroke = isSelected
      ? theme === 'dark'
        ? '#60a5fa'
        : '#2563eb'
      : getEdgeColor(edge.color, theme)
    markerColors.add(stroke)

    const geom = computeConnectorGeometry(source, target, edge.style)
    renderedEdges.push({ edge, geom, stroke, isSelected })
  }

  // Draft live connection line while dragging
  let draftPath: string | null = null
  if (draftConnection) {
    const src = nodes[draftConnection.sourceNodeId]
    if (src) {
      const dummyTarget = {
        x: draftConnection.targetPoint.x - 1,
        y: draftConnection.targetPoint.y - 1,
        width: 2,
        height: 2,
      }
      draftPath = computeConnectorGeometry(src, dummyTarget, 'bezier').path
    }
  }

  const markerIdForColor = (hex: string) => `ob-arrow-${hex.replace(/[^a-zA-Z0-9]/g, '')}`

  return (
    <>
      <svg
        className="pointer-events-none absolute left-0 top-0 overflow-visible"
        width="1"
        height="1"
        style={{ zIndex: 1 }}
      >
        <defs>
          {Array.from(markerColors).map((hex) => (
            <marker
              key={hex}
              id={markerIdForColor(hex)}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill={hex} />
            </marker>
          ))}
        </defs>

        {/* Mindmap curves */}
        {mindmapLinks.map((link) => (
          <path
            key={link.id}
            d={link.path}
            fill="none"
            stroke={link.color}
            strokeWidth={2.2}
            strokeLinecap="round"
            opacity={theme === 'dark' ? 0.78 : 0.72}
          />
        ))}

        {/* Custom connector arrows */}
        {renderedEdges.map(({ edge, geom, stroke, isSelected }) => {
          const markerUrl = `url(#${markerIdForColor(stroke)})`
          return (
            <g key={edge.id}>
              {/* Invisible wide hit target for easy click & double-click */}
              <path
                d={geom.path}
                fill="none"
                stroke="transparent"
                strokeWidth={18}
                className="pointer-events-auto cursor-pointer"
                onMouseDown={(e) => {
                  e.stopPropagation()
                  selectEdges([edge.id], e.shiftKey)
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  selectEdges([edge.id])
                  setEditingEdgeId(edge.id)
                }}
              />
              {/* Visible stroke */}
              <path
                d={geom.path}
                fill="none"
                stroke={stroke}
                strokeWidth={isSelected ? 2.75 : 2}
                strokeDasharray={edge.dashed ? '6 5' : undefined}
                strokeLinecap="round"
                markerStart={edge.arrowStart ? markerUrl : undefined}
                markerEnd={edge.arrowEnd ? markerUrl : undefined}
              />
            </g>
          )
        })}

        {/* Live draft connection preview */}
        {draftPath && (
          <path
            d={draftPath}
            fill="none"
            stroke={theme === 'dark' ? '#60a5fa' : '#2563eb'}
            strokeWidth={2.25}
            strokeDasharray="6 5"
            strokeLinecap="round"
            markerEnd={`url(#${markerIdForColor(theme === 'dark' ? '#60a5fa' : '#2563eb')})`}
          />
        )}
      </svg>

      {/* Edge Label Overlays in world space */}
      {renderedEdges.map(({ edge, geom, isSelected }) => (
        <EdgeLabelOverlay
          key={`lbl_${edge.id}`}
          edge={edge}
          mid={geom.mid}
          isSelected={isSelected}
          isEditing={editingEdgeId === edge.id}
          theme={theme}
        />
      ))}
    </>
  )
})
