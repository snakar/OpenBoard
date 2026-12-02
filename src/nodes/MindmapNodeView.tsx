import { memo, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react'
import type { MindmapNode, ThemeMode } from '../types/board'
import { getCardColorStyles } from '../utils/colors'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { getHiddenDescendantCount, getMindmapChildren } from '../mindmap/layout'

interface MindmapNodeViewProps {
  node: MindmapNode
  isEditing: boolean
  theme: ThemeMode
}

export const MindmapNodeView = memo(function MindmapNodeView({
  node,
  isEditing,
  theme,
}: MindmapNodeViewProps) {
  const nodes = useBoardStore((s) => s.document.nodes)
  const updateNode = useBoardStore((s) => s.updateNode)
  const addMindmapChild = useBoardStore((s) => s.addMindmapChild)
  const addMindmapSibling = useBoardStore((s) => s.addMindmapSibling)
  const toggleMindmapCollapse = useBoardStore((s) => s.toggleMindmapCollapse)
  const setEditingNodeId = useUIStore((s) => s.setEditingNodeId)
  const selectNodes = useUIStore((s) => s.selectNodes)
  const readOnlyMode = useUIStore((s) => s.readOnlyMode)

  const [draft, setDraft] = useState(node.text)
  const inputRef = useRef<HTMLInputElement>(null)

  const isRoot = node.parentId === null
  const isLeftBranch = !isRoot && node.side === 'left'
  const colors = getCardColorStyles(node.color, theme)
  const children = getMindmapChildren(nodes, node.id)
  const childCount = children.length
  const hiddenCount = getHiddenDescendantCount(nodes, node.id)
  const hasLeftChildren = isRoot && children.some((c) => c.side === 'left')
  const hasRightChildren = isRoot && children.some((c) => c.side !== 'left')
  const isBilateralRoot = hasLeftChildren && hasRightChildren

  useEffect(() => {
    setDraft(node.text)
  }, [node.text, isEditing])

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  const commitText = () => {
    const cleaned = draft.trim() || (isRoot ? 'Zentrales Thema' : 'Knoten')
    const estimatedWidth = Math.max(
      isRoot ? 200 : 168,
      Math.min(420, Math.round(cleaned.length * 8.6 + 74)),
    )
    if (cleaned !== node.text || estimatedWidth > node.width) {
      updateNode(
        node.id,
        (curr) =>
          curr.type === 'mindmap'
            ? {
                ...curr,
                text: cleaned,
                width: Math.max(curr.width, estimatedWidth),
              }
            : curr,
        'Mindmap-Knoten bearbeiten',
      )
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation()
    if (e.key === 'Tab') {
      e.preventDefault()
      commitText()
      const childId = addMindmapChild(node.id)
      if (childId) {
        selectNodes([childId])
        setEditingNodeId(childId)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      commitText()
      const siblingId = addMindmapSibling(node.id)
      if (siblingId) {
        selectNodes([siblingId])
        setEditingNodeId(siblingId)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      commitText()
      setEditingNodeId(null)
    }
  }

  const handleQuickAddChild = (e: React.MouseEvent) => {
    e.stopPropagation()
    const childId = addMindmapChild(node.id)
    if (childId) {
      selectNodes([childId])
      setEditingNodeId(childId)
    }
  }

  const handleToggleCollapse = (e: React.MouseEvent) => {
    e.stopPropagation()
    toggleMindmapCollapse(node.id)
  }

  const collapsePositionClass = isBilateralRoot
    ? '-bottom-3 left-1/2 -translate-x-1/2'
    : isLeftBranch
      ? '-left-3 top-1/2 -translate-y-1/2'
      : '-right-3 top-1/2 -translate-y-1/2'

  return (
    <div
      className={`relative flex h-full w-full items-center px-3.5 transition-shadow ${
        isLeftBranch ? 'flex-row-reverse' : ''
      }`}
      style={{
        borderRadius: isRoot ? '24px' : '11px',
        backgroundColor: isRoot ? colors.mindmapRootBg : colors.mindmapBg,
        color: isRoot ? colors.mindmapRootText : 'var(--ob-text)',
        border: isRoot ? `2px solid ${colors.mindmapRootBg}` : `1.5px solid ${colors.border}`,
        boxShadow: isRoot ? 'var(--ob-shadow-md)' : 'var(--ob-shadow-sm)',
      }}
    >
      {/* Colored accent indicator on the side facing the incoming branch */}
      {!isRoot && (
        <span
          className={`${isLeftBranch ? 'ml-2.5' : 'mr-2.5'} h-5 w-1 shrink-0 rounded-full`}
          style={{ backgroundColor: colors.accent }}
        />
      )}

      {isEditing ? (
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onMouseDown={(e) => e.stopPropagation()}
          onBlur={() => {
            commitText()
            setEditingNodeId(null)
          }}
          onKeyDown={handleKeyDown}
          className={`w-full bg-transparent text-sm font-medium outline-none ${
            isRoot ? 'text-center' : isLeftBranch ? 'text-right' : 'text-left'
          }`}
          style={{
            color: isRoot ? colors.mindmapRootText : 'var(--ob-text)',
            fontWeight: isRoot ? 650 : 500,
          }}
        />
      ) : (
        <span
          className={`flex-1 truncate select-none ${
            isRoot ? 'text-center' : isLeftBranch ? 'text-right' : 'text-left'
          }`}
          style={{
            fontSize: isRoot ? '0.94rem' : '0.84rem',
            fontWeight: isRoot ? 650 : 500,
            letterSpacing: isRoot ? '-0.01em' : '0',
          }}
        >
          {node.text}
        </span>
      )}

      {/* Quick "+" Child trigger on hover */}
      {!readOnlyMode && (
        <button
          type="button"
          title="Unterknoten hinzufügen (Tab)"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={handleQuickAddChild}
          className={`${
            isRoot
              ? 'absolute right-2.5 top-1/2 -translate-y-1/2'
              : isLeftBranch
                ? 'mr-1.5'
                : 'ml-1.5'
          } flex h-5 w-5 shrink-0 items-center justify-center rounded-full opacity-0 transition-all hover:scale-110 group-hover/node:opacity-100`}
          style={{
            backgroundColor: isRoot ? 'rgba(255,255,255,0.2)' : colors.headerBg,
            color: isRoot ? '#ffffff' : colors.accent,
          }}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Collapse / Expand Pill Badge on outgoing child edge */}
      {childCount > 0 && (
        <button
          type="button"
          title={node.collapsed ? 'Unterknoten ausklappen' : 'Unterknoten einklappen'}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={handleToggleCollapse}
          className={`absolute ${collapsePositionClass} z-10 flex h-5 min-w-5 items-center justify-center gap-0.5 rounded-full border px-1 text-[10px] font-semibold shadow-xs transition-transform hover:scale-110`}
          style={{
            backgroundColor: node.collapsed ? colors.accent : 'var(--ob-surface)',
            borderColor: node.collapsed ? colors.accent : colors.border,
            color: node.collapsed ? '#ffffff' : 'var(--ob-text-secondary)',
          }}
        >
          {node.collapsed ? (
            <>
              {isLeftBranch ? (
                <ChevronLeft className="h-2.5 w-2.5" />
              ) : (
                <ChevronRight className="h-2.5 w-2.5" />
              )}
              <span>{hiddenCount}</span>
            </>
          ) : (
            <Minus className="h-2.5 w-2.5" />
          )}
        </button>
      )}
    </div>
  )
})
