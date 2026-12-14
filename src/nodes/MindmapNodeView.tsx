import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import {
  AlignLeft,
  Bold,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Code2,
  Heading2,
  Italic,
  List,
  Minus,
  Pencil,
  Plus,
  Type,
} from 'lucide-react'
import type { MindmapNode, ThemeMode } from '../types/board'
import { getCardColorStyles } from '../utils/colors'
import {
  MARKDOWN_SANITIZE_SCHEMA,
  toggleMarkdownCheckbox,
} from '../utils/markdownChecklist'
import { useBoardStore } from '../store/boardStore'
import { useUIStore, type CardEditorMode } from '../store/uiStore'
import { getHiddenDescendantCount, getMindmapChildren } from '../mindmap/layout'
import { broadcastLiveNodeDraft } from '../services/realtimeService'

const RichCardEditor = lazy(() =>
  import('../components/RichCardEditor').then((m) => ({ default: m.RichCardEditor })),
)

interface MindmapNodeViewProps {
  node: MindmapNode
  isEditing: boolean
  theme: ThemeMode
}

const COMPACT_ROOT_HEIGHT = 58
const COMPACT_BRANCH_HEIGHT = 46
const MIN_NOTES_EDIT_WIDTH = 360
const MIN_NOTES_EDIT_HEIGHT = 260

function estimateWrappedLines(text: string, charsPerLine: number): number {
  const safeChars = Math.max(12, charsPerLine)
  const paragraphs = text.split('\n')
  let total = 0
  for (const para of paragraphs) {
    const trimmed = para.trim()
    if (!trimmed) {
      total += 0.6
      continue
    }
    total += Math.max(1, Math.ceil(trimmed.length / safeChars))
  }
  return Math.max(1, total)
}

function estimateCompactMindmapSize(
  text: string,
  currentWidth: number,
  isRoot: boolean,
): { width: number; height: number } {
  const minW = isRoot ? 200 : 168
  const maxAutoW = isRoot ? 380 : 340
  const charPx = isRoot ? 8.8 : 7.8
  const padX = isRoot ? 44 : 52
  const singleLineWidth = Math.round(text.length * charPx + padX)
  const width = Math.max(
    minW,
    currentWidth > maxAutoW ? currentWidth : Math.min(maxAutoW, Math.max(currentWidth, singleLineWidth)),
  )
  const charsPerLine = Math.max(14, Math.floor((width - padX) / charPx))
  const lines = estimateWrappedLines(text, charsPerLine)
  const lineH = isRoot ? 22 : 20
  const padY = isRoot ? 32 : 24
  const baseH = isRoot ? COMPACT_ROOT_HEIGHT : COMPACT_BRANCH_HEIGHT
  const height = Math.max(baseH, Math.min(280, Math.round(padY + lines * lineH)))
  return { width, height }
}

function estimateNotesViewHeight(
  title: string,
  notes: string,
  width: number,
  isRoot: boolean,
): number {
  const titleChars = Math.max(16, Math.floor((Math.max(240, width) - 48) / 7.8))
  const titleLines = estimateWrappedLines(title, titleChars)
  const headerH = (isRoot ? 24 : 20) + titleLines * 20
  const charsPerLine = Math.max(22, Math.floor((Math.max(240, width) - 44) / 7.4))
  const lines = notes.split('\n')
  let visualLines = 0
  for (const raw of lines) {
    const trimmed = raw.trim()
    if (!trimmed) {
      visualLines += 0.55
      continue
    }
    const cleanLen = trimmed.replace(/^([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/, '').length
    visualLines += Math.max(1, Math.ceil(Math.max(1, cleanLen) / charsPerLine))
    if (/^#{1,3}\s/.test(trimmed)) visualLines += 0.35
  }
  return Math.max(124, Math.min(540, Math.round(headerH + 28 + visualLines * 24)))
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
  const mindmapNotesEditingNodeId = useUIStore((s) => s.mindmapNotesEditingNodeId)
  const setMindmapNotesEditingNodeId = useUIStore((s) => s.setMindmapNotesEditingNodeId)
  const collapsedMindmapIds = useUIStore((s) => s.collapsedMindmapIds)
  const cardEditorMode = useUIStore((s) => s.cardEditorMode)
  const setCardEditorMode = useUIStore((s) => s.setCardEditorMode)
  const selectNodes = useUIStore((s) => s.selectNodes)
  const readOnlyMode = useUIStore((s) => s.readOnlyMode)

  const isRoot = node.parentId === null
  const isLeftBranch = !isRoot && node.side === 'left'
  const isCollapsed = Boolean(collapsedMindmapIds[node.id])
  const colors = getCardColorStyles(node.color, theme)
  const children = getMindmapChildren(nodes, node.id)
  const childCount = children.length
  const hiddenCount = getHiddenDescendantCount(nodes, node.id, collapsedMindmapIds)
  const hasLeftChildren = isRoot && children.some((c) => c.side === 'left')
  const hasRightChildren = isRoot && children.some((c) => c.side !== 'left')
  const isBilateralRoot = hasLeftChildren && hasRightChildren

  const hasSavedNotes = Boolean(node.notes?.trim())
  const isNotesEditing =
    isEditing && !readOnlyMode && (mindmapNotesEditingNodeId === node.id || hasSavedNotes)
  const isCompactEditing = isEditing && !readOnlyMode && !isNotesEditing
  const isExpanded = hasSavedNotes || isNotesEditing

  const [draftTitle, setDraftTitle] = useState(node.text)
  const [draftNotes, setDraftNotes] = useState(node.notes ?? '')
  const draftRef = useRef({ text: node.text, notes: node.notes ?? '' })
  const wasNotesEditingRef = useRef(false)
  const wasCompactEditingRef = useRef(false)
  const discardingRef = useRef(false)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const saveNotesDraftIfNeeded = useCallback(() => {
    const latest = useBoardStore.getState().document.nodes[node.id]
    const base = latest?.type === 'mindmap' ? latest : node
    const cleanedTitle = draftRef.current.text.trim() || (isRoot ? 'Zentrales Thema' : 'Knoten')
    const cleanedNotes = draftRef.current.notes.trim()
    const prevNotes = (base.notes ?? '').trim()
    const compactDims = estimateCompactMindmapSize(cleanedTitle, base.width, isRoot)

    if (!cleanedNotes) {
      if (
        cleanedTitle !== base.text ||
        prevNotes !== '' ||
        base.height !== compactDims.height ||
        base.width !== compactDims.width
      ) {
        updateNode(
          node.id,
          (curr) =>
            curr.type === 'mindmap'
              ? {
                  ...curr,
                  text: cleanedTitle,
                  notes: undefined,
                  width: prevNotes ? compactDims.width : Math.max(compactDims.width, curr.width),
                  height: compactDims.height,
                }
              : curr,
          'Mindmap-Knoten bearbeiten',
        )
      }
      return
    }

    const nextWidth = Math.max(base.width, Math.min(420, Math.max(320, compactDims.width)))
    const estimatedHeight = estimateNotesViewHeight(cleanedTitle, cleanedNotes, nextWidth, isRoot)
    const nextHeight =
      base.height > MIN_NOTES_EDIT_HEIGHT
        ? Math.max(base.height, estimatedHeight)
        : estimatedHeight

    if (
      cleanedTitle !== base.text ||
      cleanedNotes !== prevNotes ||
      nextWidth !== base.width ||
      nextHeight !== base.height
    ) {
      updateNode(
        node.id,
        (curr) =>
          curr.type === 'mindmap'
            ? {
                ...curr,
                text: cleanedTitle,
                notes: cleanedNotes,
                width: nextWidth,
                height: nextHeight,
              }
            : curr,
        'Mindmap-Notiz bearbeiten',
      )
    }
  }, [isRoot, node, updateNode])

  const commitCompactTitle = useCallback(() => {
    const latest = useBoardStore.getState().document.nodes[node.id]
    const base = latest?.type === 'mindmap' ? latest : node
    const cleaned = draftRef.current.text.trim() || (isRoot ? 'Zentrales Thema' : 'Knoten')
    const dims = estimateCompactMindmapSize(cleaned, base.width, isRoot)
    if (cleaned !== base.text || dims.width !== base.width || dims.height !== base.height) {
      updateNode(
        node.id,
        (curr) =>
          curr.type === 'mindmap'
            ? {
                ...curr,
                text: cleaned,
                width: Math.max(curr.width, dims.width),
                height: dims.height,
              }
            : curr,
        'Mindmap-Knoten bearbeiten',
      )
    }
  }, [isRoot, node, updateNode])

  const cancelEditing = useCallback(() => {
    discardingRef.current = true
    draftRef.current = { text: node.text, notes: node.notes ?? '' }
    setDraftTitle(node.text)
    setDraftNotes(node.notes ?? '')
    broadcastLiveNodeDraft(node)
    setEditingNodeId(null)
  }, [node, setEditingNodeId])

  // Auto-save rich notes when clicking outside (isNotesEditing flips true -> false)
  // unless Escape explicitly discarded the draft; sync draft when entering edit mode
  useEffect(() => {
    if (wasNotesEditingRef.current && !isNotesEditing) {
      if (discardingRef.current) {
        discardingRef.current = false
      } else {
        saveNotesDraftIfNeeded()
      }
    } else if (!wasNotesEditingRef.current && isNotesEditing) {
      discardingRef.current = false
      draftRef.current = { text: node.text, notes: node.notes ?? '' }
      setDraftTitle(node.text)
      setDraftNotes(node.notes ?? '')
    }
    wasNotesEditingRef.current = isNotesEditing
  }, [isNotesEditing, node.notes, node.text, saveNotesDraftIfNeeded])

  // Sync compact single-line title draft on false -> true, and auto-commit on true -> false (unless discarded via Escape)
  useEffect(() => {
    if (wasCompactEditingRef.current && !isCompactEditing) {
      if (discardingRef.current) {
        discardingRef.current = false
      } else if (useUIStore.getState().mindmapNotesEditingNodeId !== node.id) {
        commitCompactTitle()
      }
    } else if (!wasCompactEditingRef.current && isCompactEditing) {
      discardingRef.current = false
      draftRef.current = { text: node.text, notes: node.notes ?? '' }
      setDraftTitle(node.text)
      if (titleInputRef.current) {
        titleInputRef.current.focus()
        titleInputRef.current.select()
      }
    }
    wasCompactEditingRef.current = isCompactEditing
  }, [commitCompactTitle, isCompactEditing, node.id, node.notes, node.text])

  useEffect(() => {
    if (isNotesEditing && cardEditorMode === 'markdown' && textareaRef.current) {
      textareaRef.current.focus()
      const len = textareaRef.current.value.length
      textareaRef.current.setSelectionRange(len, len)
    }
  }, [isNotesEditing, cardEditorMode])

  const handleTitleChange = (next: string) => {
    draftRef.current.text = next
    setDraftTitle(next)
    broadcastLiveNodeDraft({
      ...node,
      text: next || node.text,
      notes: draftRef.current.notes.trim() || undefined,
      updatedAt: Date.now(),
    })
  }

  const handleNotesChange = useCallback(
    (next: string) => {
      draftRef.current.notes = next
      setDraftNotes(next)
      broadcastLiveNodeDraft({
        ...node,
        text: draftRef.current.text.trim() || node.text,
        notes: next.trim() || undefined,
        updatedAt: Date.now(),
      })
    },
    [node],
  )

  const openNotesEditor = (e?: React.MouseEvent, currentTitleDraft?: string) => {
    e?.stopPropagation()
    if (readOnlyMode) return
    const nextTitle =
      currentTitleDraft !== undefined
        ? currentTitleDraft.trim() || node.text
        : node.text
    draftRef.current = { text: nextTitle, notes: node.notes ?? '' }
    setDraftTitle(nextTitle)
    setDraftNotes(node.notes ?? '')

    if (
      nextTitle !== node.text ||
      node.width < MIN_NOTES_EDIT_WIDTH ||
      node.height < MIN_NOTES_EDIT_HEIGHT
    ) {
      updateNode(
        node.id,
        (curr) =>
          curr.type === 'mindmap'
            ? {
                ...curr,
                text: nextTitle,
                width: Math.max(curr.width, MIN_NOTES_EDIT_WIDTH),
                height: Math.max(curr.height, MIN_NOTES_EDIT_HEIGHT),
              }
            : curr,
        'Mindmap-Notiz öffnen',
      )
    }
    selectNodes([node.id])
    setMindmapNotesEditingNodeId(node.id)
  }

  const commitNotesDraft = useCallback(() => {
    saveNotesDraftIfNeeded()
    setEditingNodeId(null)
  }, [saveNotesDraftIfNeeded, setEditingNodeId])

  const handleCompactKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation()
    if (e.key === 'Enter' && (e.altKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      openNotesEditor(undefined, draftRef.current.text)
      return
    }
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault()
      commitCompactTitle()
      const siblingId = addMindmapSibling(node.id, 'above')
      if (siblingId) {
        selectNodes([siblingId])
        setEditingNodeId(siblingId)
      }
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      commitCompactTitle()
      const childId = addMindmapChild(node.id)
      if (childId) {
        selectNodes([childId])
        setEditingNodeId(childId)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      commitCompactTitle()
      const siblingId = addMindmapSibling(node.id, 'below')
      if (siblingId) {
        selectNodes([siblingId])
        setEditingNodeId(siblingId)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelEditing()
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

  const handleSwitchMode = (nextMode: CardEditorMode) => {
    if (nextMode === cardEditorMode) return
    setCardEditorMode(nextMode)
  }

  const insertMarkdownSnippet = (prefix: string, suffix = '', placeholder = '') => {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart
    const end = ta.selectionEnd
    const current = draftRef.current.notes
    const selected = current.slice(start, end) || placeholder
    const next = current.slice(0, start) + prefix + selected + suffix + current.slice(end)
    handleNotesChange(next)
    requestAnimationFrame(() => {
      ta.focus()
      const cursorStart = start + prefix.length
      ta.setSelectionRange(cursorStart, cursorStart + selected.length)
    })
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) return
    const el = scrollRef.current
    if (!el) return
    const canScrollY = el.scrollHeight > el.clientHeight + 2
    if (canScrollY) {
      e.stopPropagation()
    }
  }

  const collapsePositionClass = isBilateralRoot
    ? '-bottom-3 left-1/2 -translate-x-1/2'
    : isLeftBranch
      ? '-left-3 top-1/2 -translate-y-1/2'
      : '-right-3 top-1/2 -translate-y-1/2'

  const collapseButton = childCount > 0 && (
    <button
      type="button"
      title={isCollapsed ? 'Unterknoten ausklappen (nur für dich)' : 'Unterknoten einklappen (nur für dich)'}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={handleToggleCollapse}
      className={`absolute ${collapsePositionClass} z-10 flex h-5 min-w-5 items-center justify-center gap-0.5 rounded-full border px-1 text-[10px] font-semibold shadow-xs transition-transform hover:scale-110`}
      style={{
        backgroundColor: isCollapsed ? colors.accent : 'var(--ob-surface)',
        borderColor: isCollapsed ? colors.accent : colors.border,
        color: isCollapsed ? '#ffffff' : 'var(--ob-text-secondary)',
      }}
    >
      {isCollapsed ? (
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
  )

  // Expanded Mindmap Node (with Rich Text / Bullet Lists / Checklists)
  if (isExpanded) {
    return (
      <div
        className="relative h-full w-full transition-shadow"
        style={{
          borderRadius: isRoot ? '16px' : '12px',
          backgroundColor: colors.mindmapBg,
          border: isRoot
            ? `2px solid ${colors.mindmapRootBg}`
            : `1.5px solid ${colors.border}`,
          boxShadow: isRoot ? 'var(--ob-shadow-md)' : 'var(--ob-shadow-sm)',
        }}
      >
        {/* Clipped inner container so header/body match border radius while collapse pill sits cleanly outside */}
        <div className="flex h-full w-full flex-col overflow-hidden rounded-[inherit]">
          {/* Header Row */}
          <div
            className={`relative flex shrink-0 items-center gap-2 border-b px-3 py-2 ${
              isLeftBranch && !isNotesEditing ? 'flex-row-reverse' : ''
            }`}
            style={{
              backgroundColor: isRoot ? colors.mindmapRootBg : colors.headerBg,
              color: isRoot ? colors.mindmapRootText : 'var(--ob-text)',
              borderColor: isRoot ? colors.mindmapRootBg : colors.border,
            }}
          >
            {!isRoot && (
              <span
                className="h-4 w-1 shrink-0 rounded-full"
                style={{ backgroundColor: colors.accent }}
              />
            )}

            {isNotesEditing ? (
              <>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  onMouseDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      cancelEditing()
                    } else if (e.key === 'Tab') {
                      e.preventDefault()
                      saveNotesDraftIfNeeded()
                      const childId = addMindmapChild(node.id)
                      if (childId) {
                        selectNodes([childId])
                        setEditingNodeId(childId)
                      }
                    } else if (e.key === 'Enter' && e.shiftKey) {
                      e.preventDefault()
                      saveNotesDraftIfNeeded()
                      const siblingId = addMindmapSibling(node.id, 'above')
                      if (siblingId) {
                        selectNodes([siblingId])
                        setEditingNodeId(siblingId)
                      }
                    } else if (e.key === 'Enter' && !e.altKey && !e.ctrlKey && !e.metaKey) {
                      e.preventDefault()
                      saveNotesDraftIfNeeded()
                      const siblingId = addMindmapSibling(node.id, 'below')
                      if (siblingId) {
                        selectNodes([siblingId])
                        setEditingNodeId(siblingId)
                      }
                    }
                  }}
                  placeholder="Knoten-Überschrift"
                  className="min-w-0 flex-1 bg-transparent text-xs font-semibold outline-none"
                  style={{
                    color: isRoot ? colors.mindmapRootText : 'var(--ob-text)',
                  }}
                />

                {/* Visuell (Word) | MD Switch */}
                <div
                  className="flex shrink-0 items-center rounded-md border p-0.5 text-[10.5px]"
                  style={{
                    borderColor: isRoot ? 'rgba(255,255,255,0.28)' : colors.border,
                    backgroundColor: isRoot ? 'rgba(255,255,255,0.12)' : 'var(--ob-surface)',
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    title="Visueller Editor mit Word-Symbolleiste"
                    onClick={() => handleSwitchMode('visual')}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors ${
                      cardEditorMode === 'visual'
                        ? isRoot
                          ? 'bg-white text-slate-900'
                          : 'bg-(--ob-accent) text-white'
                        : isRoot
                          ? 'text-white/80 hover:text-white'
                          : 'text-(--ob-text-secondary) hover:text-(--ob-text)'
                    }`}
                  >
                    <Type className="h-2.5 w-2.5" />
                    Visuell
                  </button>
                  <button
                    type="button"
                    title="Markdown-Quelltext bearbeiten"
                    onClick={() => handleSwitchMode('markdown')}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors ${
                      cardEditorMode === 'markdown'
                        ? isRoot
                          ? 'bg-white text-slate-900'
                          : 'bg-(--ob-accent) text-white'
                        : isRoot
                          ? 'text-white/80 hover:text-white'
                          : 'text-(--ob-text-secondary) hover:text-(--ob-text)'
                    }`}
                  >
                    <Code2 className="h-2.5 w-2.5" />
                    MD
                  </button>
                </div>

                <button
                  type="button"
                  title="Übernehmen (Strg+Enter · Esc zum Verwerfen)"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    commitNotesDraft()
                  }}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors"
                  style={{
                    backgroundColor: isRoot ? 'rgba(255,255,255,0.2)' : colors.accent,
                    color: '#ffffff',
                  }}
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <>
                <span
                  className={`min-w-0 flex-1 whitespace-pre-wrap break-words select-none text-[13px] font-semibold leading-snug ${
                    isRoot ? 'text-center' : isLeftBranch ? 'text-right' : 'text-left'
                  }`}
                >
                  {node.text}
                </span>

                {!readOnlyMode && (
                  <div
                    className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${
                      isLeftBranch ? 'left-2' : 'right-2'
                    } flex shrink-0 items-center gap-1 rounded-full px-1 py-0.5 opacity-0 transition-opacity group-hover/node:pointer-events-auto group-hover/node:opacity-100`}
                    style={{
                      backgroundColor: isRoot ? colors.mindmapRootBg : colors.headerBg,
                      boxShadow: isRoot
                        ? `-8px 0 10px ${colors.mindmapRootBg}`
                        : isLeftBranch
                          ? `8px 0 10px ${colors.headerBg}`
                          : `-8px 0 10px ${colors.headerBg}`,
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      title="Text & Notizen bearbeiten"
                      onClick={(e) => openNotesEditor(e)}
                      className="flex h-5 w-5 items-center justify-center rounded-md transition-transform hover:scale-110"
                      style={{
                        backgroundColor: isRoot
                          ? 'rgba(255,255,255,0.2)'
                          : 'var(--ob-surface)',
                        color: isRoot ? '#ffffff' : colors.accent,
                      }}
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Unterknoten hinzufügen (Tab)"
                      onClick={handleQuickAddChild}
                      className="flex h-5 w-5 items-center justify-center rounded-full transition-transform hover:scale-110"
                      style={{
                        backgroundColor: isRoot
                          ? 'rgba(255,255,255,0.2)'
                          : 'var(--ob-surface)',
                        color: isRoot ? '#ffffff' : colors.accent,
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Rich Notes Body */}
          {isNotesEditing ? (
            cardEditorMode === 'visual' ? (
              <Suspense
                fallback={
                  <div className="flex flex-1 items-center justify-center p-4 text-xs text-(--ob-text-muted)">
                    Editor wird geladen …
                  </div>
                }
              >
                <RichCardEditor
                  key={`${node.id}:mm-visual`}
                  initialMarkdown={draftNotes}
                  borderColor={colors.border}
                  onChangeMarkdown={handleNotesChange}
                  onCommit={commitNotesDraft}
                  onCancel={cancelEditing}
                />
              </Suspense>
            ) : (
              <div
                className="flex min-h-0 flex-1 flex-col"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div
                  className="flex shrink-0 items-center gap-0.5 border-b px-2 py-1"
                  style={{ borderColor: colors.border }}
                >
                  <button
                    type="button"
                    className="ob-btn h-6 w-6"
                    title="Überschrift"
                    onClick={() => insertMarkdownSnippet('## ', '', 'Überschrift')}
                  >
                    <Heading2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className="ob-btn h-6 w-6"
                    title="Fett"
                    onClick={() => insertMarkdownSnippet('**', '**', 'Fett')}
                  >
                    <Bold className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className="ob-btn h-6 w-6"
                    title="Kursiv"
                    onClick={() => insertMarkdownSnippet('*', '*', 'Kursiv')}
                  >
                    <Italic className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className="ob-btn h-6 w-6"
                    title="Aufzählung"
                    onClick={() => insertMarkdownSnippet('\n- ', '', 'Punkt')}
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    className="ob-btn h-6 w-6"
                    title="Checkliste"
                    onClick={() => insertMarkdownSnippet('\n- [ ] ', '', 'Aufgabe')}
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  ref={textareaRef}
                  value={draftNotes}
                  onChange={(e) => handleNotesChange(e.target.value)}
                  onWheel={(e) => {
                    if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      cancelEditing()
                    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault()
                      commitNotesDraft()
                    }
                  }}
                  placeholder="- Aufzählungspunkt&#10;- [ ] Checkliste&#10;**Fett** oder *Kursiv* …"
                  className="ob-scroll min-h-0 flex-1 resize-none bg-transparent p-3 font-mono text-[12.5px] leading-relaxed text-(--ob-text) outline-none placeholder:text-(--ob-text-muted)"
                />
              </div>
            )
          ) : (
            <div
              ref={scrollRef}
              onWheel={handleWheel}
              className="ob-scroll ob-markdown min-h-0 flex-1 overflow-y-auto px-3 py-2 text-left text-[12.5px] text-(--ob-text) select-text"
            >
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[
                  rehypeRaw,
                  [rehypeSanitize, MARKDOWN_SANITIZE_SCHEMA],
                ]}
                components={{
                  input(props) {
                    if (props.type === 'checkbox') {
                      return (
                        <input
                          type="checkbox"
                          checked={Boolean(props.checked)}
                          disabled={readOnlyMode}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            if (readOnlyMode) return
                            const container = scrollRef.current
                            if (!container) return
                            const boxes = Array.from(
                              container.querySelectorAll<HTMLInputElement>(
                                'input[type="checkbox"]',
                              ),
                            )
                            const idx = boxes.indexOf(e.currentTarget)
                            if (idx < 0) return
                            updateNode(
                              node.id,
                              (curr) =>
                                curr.type === 'mindmap' && curr.notes
                                  ? {
                                      ...curr,
                                      notes: toggleMarkdownCheckbox(curr.notes, idx),
                                    }
                                  : curr,
                              'Checkliste umschalten',
                            )
                          }}
                          className="mt-1 h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-(--ob-accent) disabled:cursor-default"
                        />
                      )
                    }
                    return <input {...props} />
                  },
                  a(props) {
                    return (
                      <a
                        {...props}
                        target="_blank"
                        rel="noopener noreferrer"
                        onMouseDown={(e) => e.stopPropagation()}
                      />
                    )
                  },
                }}
              >
                {node.notes ?? ''}
              </ReactMarkdown>
            </div>
          )}
        </div>

        {collapseButton}
      </div>
    )
  }

  // Compact Mindmap Pill (single-line branch or root without notes)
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

      {isEditing && !readOnlyMode ? (
        <input
          ref={titleInputRef}
          type="text"
          value={draftTitle}
          onChange={(e) => handleTitleChange(e.target.value)}
          onMouseDown={(e) => e.stopPropagation()}
          onBlur={() => {
            if (discardingRef.current) return
            // Skip compact blur save if user just transitioned into rich notes editor via Alt+Enter
            if (useUIStore.getState().mindmapNotesEditingNodeId === node.id) return
            commitCompactTitle()
            // Only close edit mode if we didn't just jump to editing a newly created child/sibling (Tab / Enter / Shift+Enter)
            if (useUIStore.getState().editingNodeId === node.id) {
              setEditingNodeId(null)
            }
          }}
          onKeyDown={handleCompactKeyDown}
          className={`w-full bg-transparent text-sm font-medium outline-none ${
            isRoot ? 'text-center' : isLeftBranch ? 'text-right' : 'text-left'
          }`}
          style={{
            color: isRoot ? colors.mindmapRootText : 'var(--ob-text)',
            fontWeight: isRoot ? 650 : 500,
          }}
        />
      ) : (
        <div
          ref={scrollRef}
          onWheel={handleWheel}
          className="ob-scroll flex max-h-full min-w-0 flex-1 items-center overflow-y-auto py-1.5"
        >
          <span
            className={`w-full whitespace-pre-wrap break-words leading-snug select-none ${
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
        </div>
      )}

      {/* Hover quick actions: Add Rich Text/List + Add Child (absolutely positioned so text never truncates) */}
      {!readOnlyMode && !isEditing && (
        <div
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${
            isLeftBranch ? 'left-2' : 'right-2'
          } flex shrink-0 items-center gap-1 rounded-full px-1 py-0.5 opacity-0 transition-opacity group-hover/node:pointer-events-auto group-hover/node:opacity-100`}
          style={{
            backgroundColor: isRoot ? colors.mindmapRootBg : colors.mindmapBg,
            boxShadow: isRoot
              ? `-8px 0 10px ${colors.mindmapRootBg}`
              : isLeftBranch
                ? `8px 0 10px ${colors.mindmapBg}`
                : `-8px 0 10px ${colors.mindmapBg}`,
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            title="Notiz / Aufzählung hinzufügen (Alt+Enter)"
            onClick={(e) => openNotesEditor(e)}
            className="flex h-5 w-5 items-center justify-center rounded-full transition-transform hover:scale-110"
            style={{
              backgroundColor: isRoot ? 'rgba(255,255,255,0.2)' : colors.headerBg,
              color: isRoot ? '#ffffff' : colors.accent,
            }}
          >
            <AlignLeft className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Unterknoten hinzufügen (Tab)"
            onClick={handleQuickAddChild}
            className="flex h-5 w-5 items-center justify-center rounded-full transition-transform hover:scale-110"
            style={{
              backgroundColor: isRoot ? 'rgba(255,255,255,0.2)' : colors.headerBg,
              color: isRoot ? '#ffffff' : colors.accent,
            }}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {collapseButton}
    </div>
  )
})
