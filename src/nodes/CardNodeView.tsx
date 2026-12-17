import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import rehypeSanitize from 'rehype-sanitize'
import {
  Bold,
  CheckSquare,
  Code2,
  Heading2,
  Italic,
  List,
  Pencil,
  Type,
} from 'lucide-react'
import type { CardNode, ThemeMode } from '../types/board'
import { getCardColorStyles } from '../utils/colors'
import {
  MARKDOWN_SANITIZE_SCHEMA,
  toggleMarkdownCheckbox,
} from '../utils/markdownChecklist'
import { useBoardStore } from '../store/boardStore'
import { useUIStore, type CardEditorMode } from '../store/uiStore'
import { broadcastLiveNodeDraft } from '../services/realtimeService'

const RichCardEditor = lazy(() =>
  import('../components/RichCardEditor').then((m) => ({ default: m.RichCardEditor })),
)

interface CardNodeViewProps {
  node: CardNode
  isEditing: boolean
  theme: ThemeMode
}

function estimateCardAutoHeight(title: string, content: string, width: number): number {
  const titleChars = Math.max(16, Math.floor((Math.max(200, width) - 56) / 7.8))
  const titleLines = Math.max(1, Math.ceil((title.trim().length || 1) / titleChars))
  const headerH = 22 + titleLines * 20

  const charsPerLine = Math.max(20, Math.floor((Math.max(200, width) - 44) / 7.4))
  const lines = content.split('\n')
  let visualLines = 0
  for (const raw of lines) {
    const trimmed = raw.trim()
    if (!trimmed) {
      visualLines += 0.6
      continue
    }
    const cleanLen = trimmed.replace(/^([-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/, '').length
    visualLines += Math.max(1, Math.ceil(Math.max(1, cleanLen) / charsPerLine))
    if (/^#{1,3}\s/.test(trimmed)) visualLines += 0.45
  }
  return Math.max(140, Math.min(640, Math.round(headerH + 34 + visualLines * 24)))
}

export const CardNodeView = memo(function CardNodeView({
  node,
  isEditing,
  theme,
}: CardNodeViewProps) {
  const updateNode = useBoardStore((s) => s.updateNode)
  const setEditingNodeId = useUIStore((s) => s.setEditingNodeId)
  const cardEditorMode = useUIStore((s) => s.cardEditorMode)
  const setCardEditorMode = useUIStore((s) => s.setCardEditorMode)
  const readOnlyMode = useUIStore((s) => s.readOnlyMode)

  const [draftTitle, setDraftTitle] = useState(node.title)
  const [draftContent, setDraftContent] = useState(node.content)
  const draftRef = useRef({ title: node.title, content: node.content })
  const discardingRef = useRef(false)
  const wasEditingRef = useRef(isEditing)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const colors = getCardColorStyles(node.color, theme)

  const saveDraftIfChanged = useCallback(() => {
    const { title, content } = draftRef.current
    if (title !== node.title || content !== node.content) {
      const estimatedH = estimateCardAutoHeight(title, content, node.width)
      const nextHeight = Math.max(node.height, estimatedH)
      updateNode(
        node.id,
        (curr) =>
          curr.type === 'card'
            ? { ...curr, title, content, height: nextHeight }
            : curr,
        'Karte bearbeiten',
      )
    }
  }, [node.id, node.title, node.content, node.width, node.height, updateNode])

  // Auto-save when clicking outside the card (isEditing flips true -> false)
  // unless discarded via Escape, and sync draft when entering edit mode
  useEffect(() => {
    if (wasEditingRef.current && !isEditing) {
      if (discardingRef.current) {
        discardingRef.current = false
      } else {
        saveDraftIfChanged()
      }
    } else if (!wasEditingRef.current && isEditing) {
      discardingRef.current = false
      draftRef.current = { title: node.title, content: node.content }
      setDraftTitle(node.title)
      setDraftContent(node.content)
    }
    wasEditingRef.current = isEditing
  }, [isEditing, node.title, node.content, saveDraftIfChanged])

  useEffect(() => {
    if (isEditing && cardEditorMode === 'markdown' && textareaRef.current) {
      textareaRef.current.focus()
      const len = textareaRef.current.value.length
      textareaRef.current.setSelectionRange(len, len)
    }
  }, [isEditing, cardEditorMode])

  const handleTitleChange = (next: string) => {
    draftRef.current.title = next
    setDraftTitle(next)
    broadcastLiveNodeDraft({
      ...node,
      title: next,
      content: draftRef.current.content,
      updatedAt: Date.now(),
    })
  }

  const handleContentChange = useCallback(
    (next: string) => {
      draftRef.current.content = next
      setDraftContent(next)
      broadcastLiveNodeDraft({
        ...node,
        title: draftRef.current.title,
        content: next,
        updatedAt: Date.now(),
      })
    },
    [node],
  )

  const commitDraft = useCallback(() => {
    discardingRef.current = false
    saveDraftIfChanged()
    setEditingNodeId(null)
  }, [saveDraftIfChanged, setEditingNodeId])

  const cancelDraft = useCallback(() => {
    discardingRef.current = true
    draftRef.current = { title: node.title, content: node.content }
    setDraftTitle(node.title)
    setDraftContent(node.content)
    broadcastLiveNodeDraft(node)
    setEditingNodeId(null)
  }, [node, setEditingNodeId])

  const handleSwitchMode = (nextMode: CardEditorMode) => {
    if (nextMode === cardEditorMode) return
    setCardEditorMode(nextMode)
  }

  const insertMarkdownSnippet = (prefix: string, suffix = '', placeholder = '') => {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart
    const end = ta.selectionEnd
    const current = draftRef.current.content
    const selected = current.slice(start, end) || placeholder
    const next = current.slice(0, start) + prefix + selected + suffix + current.slice(end)
    handleContentChange(next)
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

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden rounded-xl transition-shadow"
      style={{
        backgroundColor: colors.bg,
        border: `1.5px solid ${colors.border}`,
        boxShadow: 'var(--ob-shadow-sm)',
      }}
    >
      {/* Card Header */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 border-b px-3.5 py-2"
        style={{
          backgroundColor: colors.headerBg,
          borderColor: colors.border,
        }}
      >
        {isEditing ? (
          <>
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => handleTitleChange(e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter' && cardEditorMode === 'markdown') {
                  textareaRef.current?.focus()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  cancelDraft()
                }
              }}
              placeholder="Kartentitel…"
              className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-(--ob-text) outline-none placeholder:text-(--ob-text-muted)"
            />

            {/* Editor Mode Switch: Visuell (Word) | Markdown + Fertig */}
            <div
              className="flex shrink-0 items-center gap-1"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex items-center rounded-md bg-(--ob-surface)/75 p-0.5 ring-1 ring-(--ob-border)">
                <button
                  type="button"
                  data-editor-mode="visual"
                  title="Visueller Word-Editor (Icon-Bedienung)"
                  onClick={() => handleSwitchMode('visual')}
                  className={`ob-btn h-5 rounded px-1.5 text-[10.5px] ${
                    cardEditorMode === 'visual' ? 'ob-btn-active' : ''
                  }`}
                >
                  <Type className="h-3 w-3" />
                  <span>Visuell</span>
                </button>
                <button
                  type="button"
                  data-editor-mode="markdown"
                  title="Markdown-Quelltext bearbeiten"
                  onClick={() => handleSwitchMode('markdown')}
                  className={`ob-btn h-5 rounded px-1.5 text-[10.5px] ${
                    cardEditorMode === 'markdown' ? 'ob-btn-active' : ''
                  }`}
                >
                  <Code2 className="h-3 w-3" />
                  <span>MD</span>
                </button>
              </div>

              <button
                type="button"
                className="ob-btn ob-btn-primary h-6 px-2 text-[11px]"
                onClick={commitDraft}
              >
                Fertig
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <span
                className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: colors.accent }}
              />
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-[13.5px] font-semibold leading-snug tracking-tight text-(--ob-text)">
                {node.title || 'Ohne Titel'}
              </span>
            </div>
            {!readOnlyMode && (
              <button
                type="button"
                title="Karte bearbeiten (Doppelklick)"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  setEditingNodeId(node.id)
                }}
                className="ob-btn h-6 w-6 opacity-0 transition-opacity group-hover/node:opacity-100"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </>
        )}
      </div>

      {/* Card Body */}
      {isEditing && !readOnlyMode ? (
        cardEditorMode === 'visual' ? (
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center p-4 text-xs text-(--ob-text-muted)">
                Editor wird geladen …
              </div>
            }
          >
            <RichCardEditor
              key={`${node.id}:visual`}
              initialMarkdown={draftContent}
              borderColor={colors.border}
              onChangeMarkdown={handleContentChange}
              onCommit={commitDraft}
              onCancel={cancelDraft}
            />
          </Suspense>
        ) : (
          <div
            className="flex min-h-0 flex-1 flex-col"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {/* Quick Markdown toolbar */}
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
              value={draftContent}
              onChange={(e) => handleContentChange(e.target.value)}
              onWheel={(e) => {
                if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
              }}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Escape') {
                  e.preventDefault()
                  cancelDraft()
                } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault()
                  commitDraft()
                }
              }}
              placeholder="Markdown eingeben: **Fett**, *Kursiv*, - [ ] Checkliste, ## Überschrift…"
              className="ob-scroll min-h-0 flex-1 resize-none overflow-y-auto bg-transparent p-3 font-mono text-[12.5px] leading-relaxed text-(--ob-text) outline-none placeholder:text-(--ob-text-muted)"
            />
          </div>
        )
      ) : (
        <div
          ref={scrollRef}
          onWheel={handleWheel}
          className="ob-scroll ob-markdown min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5 select-text"
        >
          {node.content.trim() ? (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeRaw, [rehypeSanitize, MARKDOWN_SANITIZE_SCHEMA]]}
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
                              curr.type === 'card'
                                ? {
                                    ...curr,
                                    content: toggleMarkdownCheckbox(curr.content, idx),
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
              {node.content}
            </ReactMarkdown>
          ) : (
            <p className="text-xs italic text-(--ob-text-muted)">
              Doppelklicken, um Text hinzuzufügen …
            </p>
          )}
        </div>
      )}
    </div>
  )
})
