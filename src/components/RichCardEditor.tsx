import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Highlight from '@tiptap/extension-highlight'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold,
  Check,
  CheckSquare,
  Code,
  Eraser,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  Unlink,
  X,
} from 'lucide-react'
import { markdownToTiptapHtml, tiptapHtmlToMarkdown } from '../utils/markdownHtml'

interface RichCardEditorProps {
  initialMarkdown: string
  borderColor: string
  onChangeMarkdown: (markdown: string) => void
  onCommit: () => void
  onCancel?: () => void
}

export function RichCardEditor({
  initialMarkdown,
  borderColor,
  onChangeMarkdown,
  onCommit,
  onCancel,
}: RichCardEditorProps) {
  const [linkBarOpen, setLinkBarOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const cancelledRef = useRef(false)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            rel: 'noopener noreferrer',
            target: '_blank',
          },
        },
      }),
      Highlight,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: 'Text eingeben oder oben über die Word-Leiste formatieren …',
      }),
    ],
    content: markdownToTiptapHtml(initialMarkdown),
    autofocus: 'end',
    onUpdate: ({ editor: ed }) => {
      if (cancelledRef.current) return
      onChangeMarkdown(tiptapHtmlToMarkdown(ed.getHTML()))
    },
    editorProps: {
      attributes: {
        class: 'ob-markdown min-h-full px-3.5 py-2.5 outline-none',
      },
      handleKeyDown: (_view, event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          cancelledRef.current = true
          if (onCancel) onCancel()
          else onCommit()
          return true
        }
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
          event.preventDefault()
          onCommit()
          return true
        }
        return false
      },
    },
  })

  // Ensure latest markdown is flushed cleanly on mount/unmount transitions (unless cancelled via Escape)
  useEffect(() => {
    return () => {
      if (!cancelledRef.current && editor && !editor.isDestroyed) {
        onChangeMarkdown(tiptapHtmlToMarkdown(editor.getHTML()))
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])

  const active = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      h1: ed?.isActive('heading', { level: 1 }) ?? false,
      h2: ed?.isActive('heading', { level: 2 }) ?? false,
      h3: ed?.isActive('heading', { level: 3 }) ?? false,
      bold: ed?.isActive('bold') ?? false,
      italic: ed?.isActive('italic') ?? false,
      underline: ed?.isActive('underline') ?? false,
      strike: ed?.isActive('strike') ?? false,
      highlight: ed?.isActive('highlight') ?? false,
      code: ed?.isActive('code') ?? false,
      bulletList: ed?.isActive('bulletList') ?? false,
      orderedList: ed?.isActive('orderedList') ?? false,
      taskList: ed?.isActive('taskList') ?? false,
      blockquote: ed?.isActive('blockquote') ?? false,
      link: ed?.isActive('link') ?? false,
      canUndo: ed?.can().undo() ?? false,
      canRedo: ed?.can().redo() ?? false,
    }),
  })

  if (!editor) return null

  const keepFocus = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleOpenLinkBar = () => {
    const existing = (editor.getAttributes('link').href as string | undefined) ?? ''
    setLinkUrl(existing)
    setLinkBarOpen((prev) => !prev)
  }

  const handleApplyLink = () => {
    const trimmed = linkUrl.trim()
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
    } else {
      const normalized = /^https?:\/\/|^mailto:/i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run()
    }
    setLinkBarOpen(false)
  }

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {/* Word-style Formatting Icon Ribbon */}
      <div
        className="flex shrink-0 flex-wrap items-center gap-0.5 border-b px-2 py-1"
        style={{ borderColor }}
      >
        {/* Headings */}
        <button
          type="button"
          title="Überschrift 1"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          className={`ob-btn h-6 w-6 ${active.h1 ? 'ob-btn-active' : ''}`}
        >
          <Heading1 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Überschrift 2"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className={`ob-btn h-6 w-6 ${active.h2 ? 'ob-btn-active' : ''}`}
        >
          <Heading2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Überschrift 3"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          className={`ob-btn h-6 w-6 ${active.h3 ? 'ob-btn-active' : ''}`}
        >
          <Heading3 className="h-3.5 w-3.5" />
        </button>

        <span className="mx-0.5 h-3.5 w-px bg-(--ob-border-strong)" />

        {/* Character formatting (Word core icons) */}
        <button
          type="button"
          title="Fett (Strg/⌘+B)"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={`ob-btn h-6 w-6 ${active.bold ? 'ob-btn-active' : ''}`}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Kursiv (Strg/⌘+I)"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={`ob-btn h-6 w-6 ${active.italic ? 'ob-btn-active' : ''}`}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Unterstrichen (Strg/⌘+U)"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={`ob-btn h-6 w-6 ${active.underline ? 'ob-btn-active' : ''}`}
        >
          <Underline className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Durchgestrichen"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={`ob-btn h-6 w-6 ${active.strike ? 'ob-btn-active' : ''}`}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Textmarker (Hervorheben)"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleHighlight().run()}
          className={`ob-btn h-6 w-6 ${active.highlight ? 'ob-btn-active' : ''}`}
        >
          <Highlighter className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Inline-Code"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleCode().run()}
          className={`ob-btn h-6 w-6 ${active.code ? 'ob-btn-active' : ''}`}
        >
          <Code className="h-3.5 w-3.5" />
        </button>

        <span className="mx-0.5 h-3.5 w-px bg-(--ob-border-strong)" />

        {/* Lists & Blocks */}
        <button
          type="button"
          title="Aufzählung"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={`ob-btn h-6 w-6 ${active.bulletList ? 'ob-btn-active' : ''}`}
        >
          <List className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Nummerierte Liste"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={`ob-btn h-6 w-6 ${active.orderedList ? 'ob-btn-active' : ''}`}
        >
          <ListOrdered className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Checkliste"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          className={`ob-btn h-6 w-6 ${active.taskList ? 'ob-btn-active' : ''}`}
        >
          <CheckSquare className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Zitat"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className={`ob-btn h-6 w-6 ${active.blockquote ? 'ob-btn-active' : ''}`}
        >
          <Quote className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Trennlinie einfügen"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          className="ob-btn h-6 w-6"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <span className="mx-0.5 h-3.5 w-px bg-(--ob-border-strong)" />

        {/* Link, Clear Formatting, Undo/Redo */}
        <button
          type="button"
          title="Link einfügen oder bearbeiten"
          onMouseDown={keepFocus}
          onClick={handleOpenLinkBar}
          className={`ob-btn h-6 w-6 ${active.link || linkBarOpen ? 'ob-btn-active' : ''}`}
        >
          <Link2 className="h-3.5 w-3.5" />
        </button>
        {active.link && (
          <button
            type="button"
            title="Link entfernen"
            onMouseDown={keepFocus}
            onClick={() => editor.chain().focus().unsetLink().run()}
            className="ob-btn h-6 w-6"
          >
            <Unlink className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          title="Formatierung entfernen"
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()}
          className="ob-btn h-6 w-6"
        >
          <Eraser className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Text-Rückgängig"
          disabled={!active.canUndo}
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().undo().run()}
          className="ob-btn h-6 w-6"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Text-Wiederherstellen"
          disabled={!active.canRedo}
          onMouseDown={keepFocus}
          onClick={() => editor.chain().focus().redo().run()}
          className="ob-btn h-6 w-6"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Inline Link Input Popover */}
      {linkBarOpen && (
        <div
          className="flex shrink-0 items-center gap-1.5 border-b bg-(--ob-surface-subtle) px-2.5 py-1.5"
          style={{ borderColor }}
        >
          <input
            type="url"
            value={linkUrl}
            autoFocus
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') {
                e.preventDefault()
                handleApplyLink()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                setLinkBarOpen(false)
              }
            }}
            placeholder="https://beispiel.de"
            className="h-6 min-w-0 flex-1 rounded-md border border-(--ob-border-strong) bg-(--ob-surface) px-2 text-xs outline-none focus:border-(--ob-accent)"
          />
          <button
            type="button"
            title="Link übernehmen"
            onClick={handleApplyLink}
            className="ob-btn ob-btn-primary h-6 w-6"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Abbrechen"
            onClick={() => setLinkBarOpen(false)}
            className="ob-btn h-6 w-6"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* WYSIWYG Editing Surface */}
      <div
        onWheel={(e) => {
          if (!e.ctrlKey && !e.metaKey) e.stopPropagation()
        }}
        className="ob-scroll ob-richtext min-h-0 flex-1 overflow-y-auto select-text"
      >
        <EditorContent editor={editor} className="h-full" />
      </div>
    </div>
  )
}
