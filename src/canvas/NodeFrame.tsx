import { memo } from 'react'
import type { BoardNode, NodeId, ThemeMode, ToolType } from '../types/board'
import { CardNodeView } from '../nodes/CardNodeView'
import { MindmapNodeView } from '../nodes/MindmapNodeView'
import { ImageNodeView } from '../nodes/ImageNodeView'
import { PdfNodeView } from '../nodes/PdfNodeView'

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

interface NodeFrameProps {
  node: BoardNode
  isSelected: boolean
  isSingleSelected: boolean
  isEditing: boolean
  isConnectHover: boolean
  activeTool: ToolType
  theme: ThemeMode
  onNodeMouseDown: (e: React.MouseEvent, node: BoardNode) => void
  onNodeDoubleClick: (e: React.MouseEvent, node: BoardNode) => void
  onResizeStart: (e: React.MouseEvent, node: BoardNode, handle: ResizeHandle) => void
  onStartConnect: (e: React.MouseEvent, sourceId: NodeId) => void
  onConnectHoverChange: (nodeId: NodeId | null) => void
}

const RESIZE_HANDLES: Array<{
  id: ResizeHandle
  className: string
  cursor: string
}> = [
  { id: 'nw', className: '-left-1.5 -top-1.5 h-3 w-3', cursor: 'nwse-resize' },
  { id: 'ne', className: '-right-1.5 -top-1.5 h-3 w-3', cursor: 'nesw-resize' },
  { id: 'se', className: '-right-1.5 -bottom-1.5 h-3 w-3', cursor: 'nwse-resize' },
  { id: 'sw', className: '-left-1.5 -bottom-1.5 h-3 w-3', cursor: 'nesw-resize' },
  { id: 'n', className: 'left-1/2 -top-1.5 h-2.5 w-6 -translate-x-1/2', cursor: 'ns-resize' },
  { id: 's', className: 'left-1/2 -bottom-1.5 h-2.5 w-6 -translate-x-1/2', cursor: 'ns-resize' },
  { id: 'w', className: '-left-1.5 top-1/2 h-6 w-2.5 -translate-y-1/2', cursor: 'ew-resize' },
  { id: 'e', className: '-right-1.5 top-1/2 h-6 w-2.5 -translate-y-1/2', cursor: 'ew-resize' },
]

export const NodeFrame = memo(function NodeFrame({
  node,
  isSelected,
  isSingleSelected,
  isEditing,
  isConnectHover,
  activeTool,
  theme,
  onNodeMouseDown,
  onNodeDoubleClick,
  onResizeStart,
  onStartConnect,
  onConnectHoverChange,
}: NodeFrameProps) {
  const showAnchors =
    !isEditing &&
    (activeTool === 'connect' || (isSelected && isSingleSelected && node.type !== 'mindmap'))

  return (
    <div
      data-node-id={node.id}
      data-node-type={node.type}
      className="group/node absolute select-none"
      style={{
        left: node.x,
        top: node.y,
        width: node.width,
        height: node.height,
        zIndex: isSelected ? node.zIndex + 500 : node.zIndex + 10,
        cursor:
          activeTool === 'pan'
            ? 'grab'
            : activeTool === 'connect'
              ? 'crosshair'
              : isEditing
                ? 'text'
                : 'move',
      }}
      onMouseDown={(e) => onNodeMouseDown(e, node)}
      onDoubleClick={(e) => onNodeDoubleClick(e, node)}
      onMouseEnter={() => onConnectHoverChange(node.id)}
      onMouseLeave={() => onConnectHoverChange(null)}
    >
      {/* Node Type Renderer */}
      {node.type === 'card' && (
        <CardNodeView node={node} isEditing={isEditing} theme={theme} />
      )}
      {node.type === 'mindmap' && (
        <MindmapNodeView node={node} isEditing={isEditing} theme={theme} />
      )}
      {node.type === 'image' && <ImageNodeView node={node} />}
      {node.type === 'pdf' && <PdfNodeView node={node} />}

      {/* Selection & Connect Target Ring */}
      {(isSelected || isConnectHover) && (
        <div
          className="pointer-events-none absolute -inset-[2px] rounded-[13px]"
          style={{
            border: isConnectHover
              ? '2px dashed var(--ob-accent)'
              : '2px solid var(--ob-selection-border)',
            boxShadow: isSelected
              ? '0 0 0 3px var(--ob-selection-bg)'
              : undefined,
          }}
        />
      )}

      {/* Resize Handles (single-selected & not editing) */}
      {isSelected && isSingleSelected && !isEditing && activeTool === 'select' && (
        <>
          {RESIZE_HANDLES.map((h) => {
            // For images with aspectRatioLocked, emphasize corner handles and keep edge handles usable too
            const isCorner = h.id.length === 2
            return (
              <div
                key={h.id}
                onMouseDown={(e) => {
                  e.stopPropagation()
                  onResizeStart(e, node, h.id)
                }}
                className={`absolute z-30 ${h.className} ${
                  isCorner
                    ? 'rounded-full border-2 border-(--ob-accent) bg-(--ob-surface) shadow-xs transition-transform hover:scale-125'
                    : 'rounded-full opacity-0 hover:bg-(--ob-accent)/40 hover:opacity-100'
                }`}
                style={{ cursor: h.cursor }}
              />
            )
          })}
        </>
      )}

      {/* Quick Connection Anchor Dots */}
      {showAnchors && (
        <>
          {(
            [
              { pos: '-top-3.5 left-1/2 -translate-x-1/2', title: 'Verbindung ziehen' },
              { pos: '-right-3.5 top-1/2 -translate-y-1/2', title: 'Verbindung ziehen' },
              { pos: '-bottom-3.5 left-1/2 -translate-x-1/2', title: 'Verbindung ziehen' },
              { pos: '-left-3.5 top-1/2 -translate-y-1/2', title: 'Verbindung ziehen' },
            ] as const
          ).map((anchor, idx) => (
            <button
              key={idx}
              type="button"
              title={anchor.title}
              onMouseDown={(e) => {
                e.stopPropagation()
                onStartConnect(e, node.id)
              }}
              className={`absolute z-30 h-3 w-3 rounded-full border-2 border-(--ob-surface) bg-(--ob-accent) shadow-xs transition-transform hover:scale-125 ${anchor.pos}`}
              style={{ cursor: 'crosshair' }}
            />
          ))}
        </>
      )}
    </div>
  )
})
