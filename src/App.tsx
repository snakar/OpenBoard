import { useCallback, useEffect, useRef } from 'react'
import type { BoardNode } from './types/board'
import { flushPendingSave, useBoardStore } from './store/boardStore'
import { useUIStore } from './store/uiStore'
import { useAuthStore } from './store/authStore'
import {
  connectBoardRealtime,
  disconnectBoardRealtime,
} from './services/realtimeService'
import { computeFitViewport } from './canvas/geometry'
import { getHiddenMindmapNodeIds } from './mindmap/layout'
import { InfiniteCanvas } from './canvas/InfiniteCanvas'
import { TopBar } from './components/TopBar'
import { FloatingToolbar } from './components/FloatingToolbar'
import { PropertyBar } from './components/PropertyBar'
import { BottomControls } from './components/BottomControls'
import { TemplateModal } from './components/TemplateModal'
import { SaveTemplateModal } from './components/SaveTemplateModal'
import { ShortcutsModal } from './components/ShortcutsModal'
import { Toast } from './components/Toast'
import { AuthGate } from './components/AuthGate'
import { PdfViewerModal } from './pdf/PdfViewerModal'
import { importMediaFiles } from './utils/fileImport'

export default function App() {
  const canvasContainerRef = useRef<HTMLDivElement>(null)

  const initialized = useBoardStore((s) => s.initialized)
  const activeBoardId = useBoardStore((s) => s.document.meta.id)
  const initialize = useBoardStore((s) => s.initialize)
  const applyRemotePatch = useBoardStore((s) => s.applyRemotePatch)

  const authInitialized = useAuthStore((s) => s.initialized)
  const cloudEnabled = useAuthStore((s) => s.cloudEnabled)
  const localBypass = useAuthStore((s) => s.localBypass)
  const authUser = useAuthStore((s) => s.user)
  const initAuth = useAuthStore((s) => s.initAuth)

  const theme = useUIStore((s) => s.theme)
  const setLastBoardId = useUIStore((s) => s.setLastBoardId)

  const requiresLogin = cloudEnabled && !authUser && !localBypass
  const canLoadWorkspace = authInitialized && !requiresLogin

  // Apply Dark / Light mode class on <html>
  useEffect(() => {
    const root = document.documentElement
    if (theme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
  }, [theme])

  // Initialize Supabase / Authentik OIDC auth state on boot
  useEffect(() => {
    void initAuth()
  }, [initAuth])

  const getViewportCenterWorld = useCallback(() => {
    const el = canvasContainerRef.current
    const vp = useUIStore.getState().viewport
    const w = el?.clientWidth ?? window.innerWidth
    const h = el?.clientHeight ?? window.innerHeight
    return {
      x: (w / 2 - vp.x) / vp.zoom,
      y: (h / 2 - vp.y) / vp.zoom,
    }
  }, [])

  const handleZoomToFit = useCallback(() => {
    const el = canvasContainerRef.current
    const w = el?.clientWidth ?? window.innerWidth
    const h = el?.clientHeight ?? window.innerHeight
    const nodes = useBoardStore.getState().document.nodes
    const hidden = getHiddenMindmapNodeIds(nodes)
    const visible = Object.values(nodes).filter((n) => !hidden.has(n.id))
    const nextVp = computeFitViewport(visible, w, h)
    useUIStore.getState().setViewport(nextVp)
  }, [])

  const handleZoomStep = useCallback((delta: number) => {
    const el = canvasContainerRef.current
    const w = el?.clientWidth ?? window.innerWidth
    const h = el?.clientHeight ?? window.innerHeight
    const ui = useUIStore.getState()
    ui.zoomAt(ui.viewport.zoom + delta, w / 2, h / 2)
  }, [])

  const handleResetZoom = useCallback(() => {
    const el = canvasContainerRef.current
    const w = el?.clientWidth ?? window.innerWidth
    const h = el?.clientHeight ?? window.innerHeight
    useUIStore.getState().zoomAt(1, w / 2, h / 2)
  }, [])

  // Initialize boards & templates once Auth gate is satisfied
  useEffect(() => {
    if (!canLoadWorkspace) return
    const urlBoardId = new URLSearchParams(window.location.search).get('board')
    const preferred = urlBoardId || useUIStore.getState().lastBoardId

    void initialize(preferred).then((loadedId) => {
      setLastBoardId(loadedId)
      requestAnimationFrame(() => {
        handleZoomToFit()
      })
    })
  }, [canLoadWorkspace, authUser?.id, initialize, setLastBoardId, handleZoomToFit])

  // Keep ?board=<id> synced in URL and maintain Supabase Realtime collaboration channel
  useEffect(() => {
    if (!initialized || !canLoadWorkspace) return

    if (cloudEnabled && authUser && !localBypass) {
      const url = new URL(window.location.href)
      if (url.searchParams.get('board') !== activeBoardId) {
        url.searchParams.set('board', activeBoardId)
        window.history.replaceState({}, '', url.toString())
      }
      connectBoardRealtime(activeBoardId, authUser, applyRemotePatch)
      return () => {
        disconnectBoardRealtime()
      }
    }

    disconnectBoardRealtime()
    return undefined
  }, [
    initialized,
    canLoadWorkspace,
    cloudEnabled,
    authUser,
    localBypass,
    activeBoardId,
    applyRemotePatch,
  ])

  // Flush pending persistence write on tab close / hide
  useEffect(() => {
    const flush = () => {
      void flushPendingSave()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('beforeunload', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('beforeunload', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // Global keyboard shortcuts (Undo/Redo, Copy, Duplicate, Group, Mindmap Tab/Enter, Tools)
  useEffect(() => {
    const isInputTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false
      const tag = target.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (requiresLogin) return
      const ui = useUIStore.getState()
      const board = useBoardStore.getState()

      if (e.key === 'Escape') {
        if (ui.pdfModal) {
          ui.closePdfModal()
          return
        }
        if (ui.templateModalOpen) {
          ui.setTemplateModalOpen(false)
          return
        }
        if (ui.saveTemplateModalOpen) {
          ui.setSaveTemplateModalOpen(false)
          return
        }
        if (ui.shortcutsOpen) {
          ui.setShortcutsOpen(false)
          return
        }
        if (ui.boardMenuOpen) {
          ui.setBoardMenuOpen(false)
          return
        }
        if (!isInputTarget(e.target)) {
          ui.setActiveTool('select')
          ui.clearSelection()
        }
        return
      }

      if (isInputTarget(e.target)) return
      if (ui.pdfModal || ui.templateModalOpen || ui.saveTemplateModalOpen) return

      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault()
        board.undo()
        return
      }
      if ((mod && key === 'z' && e.shiftKey) || (mod && key === 'y')) {
        e.preventDefault()
        board.redo()
        return
      }

      if (mod && key === 'a') {
        e.preventDefault()
        const hidden = getHiddenMindmapNodeIds(board.document.nodes)
        const allIds = Object.keys(board.document.nodes).filter((id) => !hidden.has(id))
        ui.selectNodes(allIds)
        return
      }

      if (mod && key === 'c') {
        if (ui.selectedNodeIds.length > 0) {
          e.preventDefault()
          const nodes = ui.selectedNodeIds
            .map((id) => board.document.nodes[id])
            .filter((n): n is BoardNode => Boolean(n))
          const idSet = new Set(nodes.map((n) => n.id))
          const edges = Object.values(board.document.edges).filter(
            (edge) => idSet.has(edge.sourceNodeId) && idSet.has(edge.targetNodeId),
          )
          ui.setClipboard({ nodes, edges })
          ui.showToast(
            nodes.length === 1
              ? 'Element kopiert'
              : `${nodes.length} Elemente kopiert`,
            'info',
          )
        }
        return
      }

      if (mod && key === 'd') {
        if (ui.selectedNodeIds.length > 0) {
          e.preventDefault()
          const created = board.duplicateNodes(ui.selectedNodeIds)
          if (created.length > 0) ui.selectNodes(created)
        }
        return
      }

      if (mod && key === 'g' && !e.shiftKey) {
        if (ui.selectedNodeIds.length >= 2) {
          e.preventDefault()
          board.groupNodes(ui.selectedNodeIds)
          ui.showToast(`${ui.selectedNodeIds.length} Elemente gruppiert`, 'success')
        }
        return
      }
      if (mod && key === 'g' && e.shiftKey) {
        if (ui.selectedNodeIds.length > 0) {
          e.preventDefault()
          board.ungroupNodes(ui.selectedNodeIds)
          ui.showToast('Gruppierung aufgehoben', 'info')
        }
        return
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (ui.selectedNodeIds.length > 0 || ui.selectedEdgeIds.length > 0) {
          e.preventDefault()
          board.deleteElements(ui.selectedNodeIds, ui.selectedEdgeIds)
          ui.clearSelection()
        }
        return
      }

      if (ui.selectedNodeIds.length === 1 && !mod) {
        const selected = board.document.nodes[ui.selectedNodeIds[0]]
        if (selected?.type === 'mindmap') {
          if (e.key === 'Tab') {
            e.preventDefault()
            const childId = board.addMindmapChild(selected.id)
            if (childId) {
              ui.selectNodes([childId])
              ui.setEditingNodeId(childId)
            }
            return
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            const sibId = board.addMindmapSibling(selected.id)
            if (sibId) {
              ui.selectNodes([sibId])
              ui.setEditingNodeId(sibId)
            }
            return
          }
        }
      }

      if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) {
        e.preventDefault()
        handleZoomToFit()
        return
      }

      if (!mod && !e.altKey) {
        if (key === 'v') ui.setActiveTool('select')
        else if (key === 'h') ui.setActiveTool('pan')
        else if (key === 'c') ui.setActiveTool('card')
        else if (key === 'm') ui.setActiveTool('mindmap')
        else if (key === 'l') ui.setActiveTool('connect')
        else if (key === 't') ui.setTemplateModalOpen(true)
        else if (e.key === '?') ui.setShortcutsOpen(true)
        else if (key === 'u') {
          document.getElementById('tool-upload-media')?.click()
        }
      }
    }

    const onPaste = (e: ClipboardEvent) => {
      if (requiresLogin || isInputTarget(e.target)) return
      const ui = useUIStore.getState()
      if (ui.pdfModal || ui.templateModalOpen || ui.saveTemplateModalOpen) return

      const files: File[] = []
      if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
        for (const f of Array.from(e.clipboardData.files)) {
          if (f.type.startsWith('image/') || f.type === 'application/pdf') {
            files.push(f)
          }
        }
      } else if (e.clipboardData?.items) {
        for (const item of Array.from(e.clipboardData.items)) {
          if (item.kind === 'file') {
            const f = item.getAsFile()
            if (f && (f.type.startsWith('image/') || f.type === 'application/pdf')) {
              files.push(f)
            }
          }
        }
      }

      if (files.length > 0) {
        e.preventDefault()
        void importMediaFiles(files, getViewportCenterWorld())
        return
      }

      if (ui.clipboard && ui.clipboard.nodes.length > 0) {
        e.preventDefault()
        const created = useBoardStore
          .getState()
          .pasteElements(ui.clipboard.nodes, ui.clipboard.edges, { x: 42, y: 42 })
        if (created.length > 0) {
          ui.selectNodes(created)
          const nextNodes = created
            .map((id) => useBoardStore.getState().document.nodes[id])
            .filter((n): n is BoardNode => Boolean(n))
          const idSet = new Set(created)
          const nextEdges = Object.values(useBoardStore.getState().document.edges).filter(
            (edge) => idSet.has(edge.sourceNodeId) && idSet.has(edge.targetNodeId),
          )
          ui.setClipboard({ nodes: nextNodes, edges: nextEdges })
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('paste', onPaste)
    }
  }, [requiresLogin, getViewportCenterWorld, handleZoomToFit])

  if (!authInitialized) {
    return (
      <main className="flex h-screen w-screen items-center justify-center bg-(--ob-canvas-bg) text-sm text-(--ob-text-muted)">
        OpenBoard wird initialisiert …
      </main>
    )
  }

  if (requiresLogin) {
    return <AuthGate />
  }

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      {!initialized ? (
        <div className="flex h-full w-full items-center justify-center bg-(--ob-canvas-bg) text-sm text-(--ob-text-muted)">
          OpenBoard wird geladen …
        </div>
      ) : (
        <>
          <InfiniteCanvas canvasContainerRef={canvasContainerRef} />
          <TopBar onZoomToFit={handleZoomToFit} />
          <FloatingToolbar getViewportCenterWorld={getViewportCenterWorld} />
          <PropertyBar />
          <BottomControls
            onZoomToFit={handleZoomToFit}
            onZoomStep={handleZoomStep}
            onResetZoom={handleResetZoom}
          />
          <TemplateModal getViewportCenterWorld={getViewportCenterWorld} />
          <SaveTemplateModal />
          <ShortcutsModal />
          <PdfViewerModal />
          <Toast />
        </>
      )}
    </main>
  )
}
