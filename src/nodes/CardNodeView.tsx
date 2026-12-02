import { memo, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Bold, CheckSquare, Heading2, Italic, List, Pencil } from 'lucide-react'
import type { CardNode, ThemeMode } from '../types/board'
import { getCardColorStyles } from '../utils/colors'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'

interface CardNodeViewProps {
  node: CardNode
  isEditing: boolean
  theme: ThemeMode
}

function toggleMarkdownCheckbox(markdown: string, targetIndex: number): string {
  const lines = markdown.split('\n')
  let idx = 0
  for (let i = 0; i < lines.length; i++) {
    const match = /^(\s*[-*+]\s+\[)([ xX])(\]\s*.*)$/.exec(lines[i])
    if (match) {
      if (idx === targetIndex) {
        const nextMark = match[2] === ' ' ? 'x' : ' '
        lines[i] = `${match[1]}${nextMark}${match[3]}`
        return lines.join('\n')
      }
      idx += 1
    }
  }
  return markdown
}

export const CardNodeView = memo(function CardNodeView({
  node,
  isEditing,
  theme,
}: CardNodeViewProps) {
  const updateNode = useBoardStore((s) => s.updateNode)
  const setEditingNodeId = useUIStore((s) => s.setEditingNodeId)

  const [draftTitle, setDraftTitle] = useState(node.title)
  const [draftContent, setDraftContent] = useState(node.content)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const colors = getCardColorStyles(node.color, theme)

  useEffect(() => {
    setDraftTitle(node.title)
    setDraftContent(node.content)
  }, [node.title, node.content, isEditing])

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus()
      const len = textareaRef.current.value.length
      textareaRef.current.setSelectionRange(len, len)
    }
  }, [isEditing])

  const commitDraft = () => {
    if (draftTitle !== node.title || draftContent !== node.content) {
      updateNode(
        node.id,
        (curr) =>
          curr.type === 'card'
            ? { ...curr, title: draftTitle, content: draftContent }
            : curr,
        'Karte bearbeiten',
      )
    }
    setEditingNodeId(null)
  }

  const insertFormatting = (prefix: string, suffix = '', placeholder = '') => {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart
    const end = ta.selectionEnd
    const selected = draftContent.slice(start, end) || placeholder
    const next =
      draftContent.slice(0, start) + prefix + selected + suffix + draftContent.slice(end)
    setDraftContent(next)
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
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') {
                textareaRef.current?.focus()
              } else if (e.key === 'Escape') {
                commitDraft()
              }
            }}
            placeholder="Kartentitel…"
            className="w-full bg-transparent text-sm font-semibold text-(--ob-text) outline-none placeholder:text-(--ob-text-muted)"
          />
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: colors.accent }}
            />
            <span className="truncate text-[13.5px] font-semibold tracking-tight text-(--ob-text)">
              {node.title || 'Ohne Titel'}
            </span>
          </div>
        )}

        {!isEditing && (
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
      </div>

      {/* Card Body */}
      {isEditing ? (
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
              onClick={() => insertFormatting('## ', '', 'Überschrift')}
            >
              <Heading2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="ob-btn h-6 w-6"
              title="Fett"
              onClick={() => insertFormatting('**', '**', 'Fett')}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="ob-btn h-6 w-6"
              title="Kursiv"
              onClick={() => insertFormatting('*', '*', 'Kursiv')}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="ob-btn h-6 w-6"
              title="Aufzählung"
              onClick={() => insertFormatting('\n- ', '', 'Punkt')}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="ob-btn h-6 w-6"
              title="Checkliste"
              onClick={() => insertFormatting('\n- [ ] ', '', 'Aufgabe')}
            >
              <CheckSquare className="h-3.5 w-3.5" />
            </button>
            <div className="flex-1" />
            <button
              type="button"
              className="ob-btn ob-btn-primary h-6 px-2 text-[11px]"
              onClick={commitDraft}
            >
              Fertig
            </button>
          </div>
          <textarea
            ref={textareaRef}
            value={draftContent}
            onChange={(e) => setDraftContent(e.target.value)}
            onWheel={(e) => {
              if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
            }}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'Enter')) {
                e.preventDefault()
                commitDraft()
              }
            }}
            placeholder="Markdown eingeben: **Fett**, *Kursiv*, - [ ] Checkliste, ## Überschrift…"
            className="ob-scroll min-h-0 flex-1 resize-none bg-transparent p-3 font-mono text-[12.5px] leading-relaxed text-(--ob-text) outline-none placeholder:text-(--ob-text-muted)"
          />
        </div>
      ) : (
        <div
          ref={scrollRef}
          onWheel={handleWheel}
          className="ob-scroll ob-markdown min-h-0 flex-1 overflow-y-auto px-3.5 py-2.5 select-text"
        >
          {node.content.trim() ? (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                input(props) {
                  if (props.type === 'checkbox') {
                    return (
                      <input
                        type="checkbox"
                        checked={Boolean(props.checked)}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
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
                        className="mt-1 h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-(--ob-accent)"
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
              Doppelklicken, um Text oder Markdown hinzuzufügen …
            </p>
          )}
        </div>
      )}
    </div>
  )
})
