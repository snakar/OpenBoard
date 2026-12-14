import { lazy, memo, Suspense } from 'react'
import type { BoardNode, NodeId, ThemeMode, ToolType } from '../types/board'
import { CardNodeView } from '../nodes/CardNodeView'
import { MindmapNodeView } from '../nodes/MindmapNodeView'
import { ImageNodeView } from '../nodes/ImageNodeView'
import { FileNodeView } from '../nodes/FileNodeView'

const PdfNodeView = lazy(() =>
  import('../nodes/PdfNodeView').then((m) => ({ default: m.PdfNodeView })),
)

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export interface NodeRemotePeerBadge {
  name: string
  color: string
  isEditing: boolean
}

interface NodeFrameProps {
  node: BoardNode
  isSelected: boolean
  isSingleSelected: boolean
  isEditing: boolean
  isConnectHover: boolean
  isSearchHighlighted: boolean
  reparentDropSide?: 'left' | 'right' | null
  isDetachingToRoot?: boolean
  remotePeer: NodeRemotePeerBadge | null
  activeTool: ToolType
  theme: ThemeMode
  onNodeMouseDown: (e: React.MouseEvent, node: BoardNode) => void
  onNodeTouchStart: (e: React.TouchEvent, node: BoardNode) => void
  onNodeDoubleClick: (e: React.MouseEvent, node: BoardNode) => void
  onResizeStart: (e: React.MouseEvent, node: BoardNode, handle: ResizeHandle) => void
  onResizeTouchStart: (e: React.TouchEvent, node: BoardNode, handle: ResizeHandle) => void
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
  isSearchHighlighted,
  reparentDropSide,
  isDetachingToRoot,
  remotePeer,
  activeTool,
  theme,
  onNodeMouseDown,
  onNodeTouchStart,
  onNodeDoubleClick,
  onResizeStart,
  onResizeTouchStart,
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
        zIndex: reparentDropSide
          ? node.zIndex + 560
          : isSelected || isSearchHighlighted || isDetachingToRoot
            ? node.zIndex + 500
            : node.zIndex + 10,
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
      onTouchStart={(e) => onNodeTouchStart(e, node)}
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
      {node.type === 'pdf' && (
        <Suspense
          fallback={
            <div className="flex h-full w-full items-center justify-center rounded-xl border border-(--ob-border-strong) bg-(--ob-surface) text-xs text-(--ob-text-muted)">
              PDF wird geladen …
            </div>
          }
        >
          <PdfNodeView node={node} />
        </Suspense>
      )}
      {node.type === 'file' && <FileNodeView node={node} />}

      {/* Remote Collaborator Focus Ring & Editing Pill Badge */}
      {remotePeer && (
        <>
          <div
            data-remote-peer-ring={node.id}
            className="pointer-events-none absolute -inset-[3px] rounded-[14px]"
            style={{
              border: `2px solid ${remotePeer.color}`,
              boxShadow: `0 0 0 3px ${remotePeer.color}28`,
            }}
          />
          <div
            data-remote-peer-badge={node.id}
            className="pointer-events-none absolute -top-6 right-0 z-40 flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-white shadow-sm"
            style={{ backgroundColor: remotePeer.color }}
          >
            {remotePeer.isEditing && (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
            )}
            <span>
              {remotePeer.isEditing
                ? `${remotePeer.name} bearbeitet …`
                : remotePeer.name}
            </span>
          </div>
        </>
      )}

      {/* Search Hit Highlight Ring */}
      {isSearchHighlighted && (
        <div
          data-search-highlight={node.id}
          className="ob-search-highlight pointer-events-none absolute -inset-[4px] rounded-[15px]"
          style={{
            border: '2.5px solid #f59e0b',
          }}
        />
      )}

      {/* Mindmap Reparent Drop Target Ring & Badge */}
      {reparentDropSide && node.type === 'mindmap' && (
        <>
          <div
            data-reparent-target={node.id}
            className="pointer-events-none absolute -inset-[5px] rounded-[16px]"
            style={{
              border: '2.5px solid #10b981',
              backgroundColor: 'rgba(16, 185, 129, 0.10)',
              boxShadow: '0 0 0 4px rgba(16, 185, 129, 0.18)',
            }}
          />
          <div className="pointer-events-none absolute -top-7 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10.5px] font-semibold text-white shadow-md">
            {node.parentId === null
              ? reparentDropSide === 'left'
                ? '← Links als Unterknoten anhängen'
                : 'Rechts als Unterknoten anhängen →'
              : '+ Als Unterknoten anhängen'}
          </div>
        </>
      )}

      {/* Mindmap Detach-to-Root Badge when dragged far onto empty canvas */}
      {isDetachingToRoot && node.type === 'mindmap' && (
        <>
          <div
            data-detach-root-indicator={node.id}
            className="pointer-events-none absolute -inset-[4px] rounded-[16px]"
            style={{
              border: '2.5px dashed #6366f1',
              boxShadow: '0 0 0 4px rgba(99, 102, 241, 0.16)',
            }}
          />
          <div className="pointer-events-none absolute -top-7 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10.5px] font-semibold text-white shadow-md">
            Loslassen → Neuer Hauptknoten
          </div>
        </>
      )}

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
            const isCorner = h.id.length === 2
            return (
              <div
                key={h.id}
                onMouseDown={(e) => {
                  e.stopPropagation()
                  onResizeStart(e, node, h.id)
                }}
                onTouchStart={(e) => {
                  e.stopPropagation()
                  onResizeTouchStart(e, node, h.id)
                }}
                className={`absolute z-30 ${h.className} ${
                  isCorner
                    ? 'ob-resize-handle-corner rounded-full border-2 border-(--ob-accent) bg-(--ob-surface) shadow-xs transition-transform hover:scale-125'
                    : 'ob-resize-handle-edge rounded-full opacity-0 hover:bg-(--ob-accent)/40 hover:opacity-100'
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
              className={`ob-connect-anchor absolute z-30 h-3 w-3 rounded-full border-2 border-(--ob-surface) bg-(--ob-accent) shadow-xs transition-transform hover:scale-125 ${anchor.pos}`}
              style={{ cursor: 'crosshair' }}
            />
          ))}
        </>
      )}
    </div>
  )
})

