import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import type { BoardNode, NodeId } from '../types/board'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { getHiddenMindmapNodeIds } from '../mindmap/layout'

interface BoardSearchBarProps {
  canvasContainerRef: React.RefObject<HTMLDivElement | null>
}

interface SearchMatch {
  id: NodeId
  label: string
  snippet: string
}

function getSearchableInfo(node: BoardNode): { haystack: string; label: string; snippet: string } {
  if (node.type === 'card') {
    const title = node.title || 'Karte'
    return {
      haystack: `${title}\n${node.content}`.toLowerCase(),
      label: title,
      snippet: node.content.slice(0, 60),
    }
  }
  if (node.type === 'mindmap') {
    const title = node.text || 'Mindmap-Knoten'
    return {
      haystack: `${title}\n${node.notes ?? ''}`.toLowerCase(),
      label: title,
      snippet: (node.notes ?? '').slice(0, 60),
    }
  }
  if (node.type === 'image') {
    const title = node.alt || 'Bild'
    return {
      haystack: title.toLowerCase(),
      label: title,
      snippet: 'Bild',
    }
  }
  if (node.type === 'file') {
    const title = node.fileName || 'Datei'
    const ext = title.includes('.') ? title.split('.').pop()?.toUpperCase() : 'DATEI'
    return {
      haystack: `${title} ${node.mimeType}`.toLowerCase(),
      label: title,
      snippet: ext || 'Datei',
    }
  }
  const title = node.title || 'PDF-Dokument'
  return {
    haystack: title.toLowerCase(),
    label: title,
    snippet: `PDF (${node.pageCount} S.)`,
  }
}

export function BoardSearchBar({ canvasContainerRef }: BoardSearchBarProps) {
  const searchOpen = useUIStore((s) => s.searchOpen)
  const setSearchOpen = useUIStore((s) => s.setSearchOpen)
  const setSearchHighlightNodeId = useUIStore((s) => s.setSearchHighlightNodeId)
  const selectNodes = useUIStore((s) => s.selectNodes)
  const collapsedMindmapIds = useUIStore((s) => s.collapsedMindmapIds)

  const nodes = useBoardStore((s) => s.document.nodes)

  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const matches = useMemo<SearchMatch[]>(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const hidden = getHiddenMindmapNodeIds(nodes, collapsedMindmapIds)
    const list: SearchMatch[] = []
    for (const node of Object.values(nodes)) {
      if (hidden.has(node.id)) continue
      const info = getSearchableInfo(node)
      if (info.haystack.includes(q)) {
        list.push({ id: node.id, label: info.label, snippet: info.snippet })
      }
    }
    return list
  }, [query, nodes, collapsedMindmapIds])

  const safeIndex = matches.length > 0 ? activeIndex % matches.length : 0

  const focusMatch = useCallback(
    (nodeId: NodeId) => {
      const node = useBoardStore.getState().document.nodes[nodeId]
      if (!node) return
      const ui = useUIStore.getState()
      // Cancel Follow Mode when jumping to a search hit
      if (ui.followingClientId) ui.setFollowingClientId(null)

      const container = canvasContainerRef.current
      const w = container?.clientWidth ?? window.innerWidth
      const h = container?.clientHeight ?? window.innerHeight
      const targetZoom = Math.max(0.85, Math.min(1.2, ui.viewport.zoom))
      const centerX = node.x + node.width / 2
      const centerY = node.y + node.height / 2

      ui.setViewport({
        zoom: targetZoom,
        x: w / 2 - centerX * targetZoom,
        y: h / 2 - centerY * targetZoom,
      })
      setSearchHighlightNodeId(nodeId)
      selectNodes([nodeId])
    },
    [canvasContainerRef, selectNodes, setSearchHighlightNodeId],
  )

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => {
        inputRef.current?.focus()
        inputRef.current?.select()
      })
    }
  }, [searchOpen])

  useEffect(() => {
    if (!searchOpen) return
    if (matches.length === 0) {
      setSearchHighlightNodeId(null)
      return
    }
    const target = matches[safeIndex]
    if (target) {
      focusMatch(target.id)
    }
  }, [searchOpen, matches, safeIndex, focusMatch, setSearchHighlightNodeId])

  if (!searchOpen) return null

  const step = (delta: number) => {
    if (matches.length === 0) return
    const next = (safeIndex + delta + matches.length) % matches.length
    setActiveIndex(next)
  }

  return (
    <div
      id="board-search-bar"
      className="ob-panel-lg ob-animate-in fixed right-4 top-16 z-40 flex w-[min(360px,calc(100vw-2rem))] items-center gap-1.5 rounded-xl px-2.5 py-1.5"
    >
      <Search className="h-4 w-4 shrink-0 text-(--ob-text-muted)" />
      <input
        ref={inputRef}
        id="board-search-input"
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setActiveIndex(0)
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') {
            setSearchOpen(false)
            return
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            step(e.shiftKey ? -1 : 1)
          }
        }}
        placeholder="Auf dem Board suchen …"
        className="h-7 min-w-0 flex-1 bg-transparent text-xs text-(--ob-text) outline-none placeholder:text-(--ob-text-muted)"
      />

      {query.trim().length > 0 && (
        <span
          id="board-search-count"
          className="shrink-0 font-mono text-[11px] text-(--ob-text-muted)"
        >
          {matches.length > 0 ? `${safeIndex + 1}/${matches.length}` : '0/0'}
        </span>
      )}

      <div className="flex items-center gap-0.5">
        <button
          id="board-search-prev"
          type="button"
          title="Vorheriger Treffer (Shift+Enter)"
          disabled={matches.length === 0}
          onClick={() => step(-1)}
          className="ob-btn h-6 w-6"
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
        <button
          id="board-search-next"
          type="button"
          title="Nächster Treffer (Enter)"
          disabled={matches.length === 0}
          onClick={() => step(1)}
          className="ob-btn h-6 w-6"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        <button
          id="board-search-close"
          type="button"
          title="Suche schließen (Esc)"
          onClick={() => setSearchOpen(false)}
          className="ob-btn h-6 w-6"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
