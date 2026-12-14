import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Clock, Link2Off } from 'lucide-react'
import type { BoardNode } from './types/board'
import { flushPendingSave, useBoardStore } from './store/boardStore'
import { useUIStore } from './store/uiStore'
import { useAuthStore, type AuthUser } from './store/authStore'
import {
  broadcastLocalActivity,
  broadcastLocalViewport,
  connectBoardRealtime,
  disconnectBoardRealtime,
  getRealtimeClientId,
  useRealtimeStore,
} from './services/realtimeService'
import { resolveShareLinkToken } from './services/shareService'
import { fetchCloudBoard } from './services/supabaseStorage'
import { computeFitViewport } from './canvas/geometry'
import { getHiddenMindmapNodeIds } from './mindmap/layout'
import { InfiniteCanvas } from './canvas/InfiniteCanvas'
import { TopBar } from './components/TopBar'
import { FloatingToolbar } from './components/FloatingToolbar'
import { PropertyBar } from './components/PropertyBar'
import { BottomControls } from './components/BottomControls'
import { BoardSearchBar } from './components/BoardSearchBar'
import { Toast } from './components/Toast'
import { AuthGate } from './components/AuthGate'
import { importMediaFiles } from './utils/fileImport'
import { formatDateTimeDE } from './utils/dateFormat'

const TemplateModal = lazy(() =>
  import('./components/TemplateModal').then((m) => ({ default: m.TemplateModal })),
)
const SaveTemplateModal = lazy(() =>
  import('./components/SaveTemplateModal').then((m) => ({ default: m.SaveTemplateModal })),
)
const ShareModal = lazy(() =>
  import('./components/ShareModal').then((m) => ({ default: m.ShareModal })),
)
const SharedOverviewModal = lazy(() =>
  import('./components/SharedOverviewModal').then((m) => ({
    default: m.SharedOverviewModal,
  })),
)
const ShortcutsModal = lazy(() =>
  import('./components/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal })),
)
const ExportModal = lazy(() =>
  import('./components/ExportModal').then((m) => ({ default: m.ExportModal })),
)
const PdfViewerModal = lazy(() =>
  import('./pdf/PdfViewerModal').then((m) => ({ default: m.PdfViewerModal })),
)

const GUEST_COLORS = ['#0891b2', '#7c3aed', '#059669', '#d97706', '#e11d48', '#2563eb']

function pickGuestColor(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0
  }
  return GUEST_COLORS[Math.abs(hash) % GUEST_COLORS.length]
}

type ShareGateStatus =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'auth_required'; boardTitle: string }
  | { kind: 'expired'; expiresAt: number | null }
  | { kind: 'not_found' }
  | { kind: 'ready' }

export default function App() {
  const canvasContainerRef = useRef<HTMLDivElement>(null)
  const [shareToken] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('share'),
  )
  const [shareGate, setShareGate] = useState<ShareGateStatus>(() =>
    shareToken ? { kind: 'loading' } : { kind: 'none' },
  )

  const initialized = useBoardStore((s) => s.initialized)
  const activeBoardId = useBoardStore((s) => s.document.meta.id)
  const initialize = useBoardStore((s) => s.initialize)
  const refreshTemplates = useBoardStore((s) => s.refreshTemplates)
  const loadSharedBoardDocument = useBoardStore((s) => s.loadSharedBoardDocument)
  const applyRemotePatch = useBoardStore((s) => s.applyRemotePatch)
  const mergeRemoteDocument = useBoardStore((s) => s.mergeRemoteDocument)

  const authInitialized = useAuthStore((s) => s.initialized)
  const cloudEnabled = useAuthStore((s) => s.cloudEnabled)
  const localBypass = useAuthStore((s) => s.localBypass)
  const authUser = useAuthStore((s) => s.user)
  const initAuth = useAuthStore((s) => s.initAuth)

  const realtimeConnected = useRealtimeStore((s) => s.connected)

  const theme = useUIStore((s) => s.theme)
  const readOnlyMode = useUIStore((s) => s.readOnlyMode)
  const activeShareSession = useUIStore((s) => s.activeShareSession)
  const setActiveShareSession = useUIStore((s) => s.setActiveShareSession)
  const setLastBoardId = useUIStore((s) => s.setLastBoardId)
  const selectedNodeIds = useUIStore((s) => s.selectedNodeIds)
  const editingNodeId = useUIStore((s) => s.editingNodeId)
  const viewport = useUIStore((s) => s.viewport)
  const templateModalOpen = useUIStore((s) => s.templateModalOpen)
  const saveTemplateModalOpen = useUIStore((s) => s.saveTemplateModalOpen)
  const shareModalOpen = useUIStore((s) => s.shareModalOpen)
  const sharedOverviewOpen = useUIStore((s) => s.sharedOverviewOpen)
  const shortcutsOpen = useUIStore((s) => s.shortcutsOpen)
  const exportModalOpen = useUIStore((s) => s.exportModalOpen)
  const pdfModal = useUIStore((s) => s.pdfModal)

  const requiresLogin =
    shareToken !== null
      ? shareGate.kind === 'auth_required'
      : cloudEnabled && !authUser && !localBypass

  const canLoadNormalWorkspace =
    shareToken === null && authInitialized && !requiresLogin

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
    const hidden = getHiddenMindmapNodeIds(nodes, useUIStore.getState().collapsedMindmapIds)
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

  // Pull latest cloud state and merge cleanly (used on connect/reconnect & fallback sync)
  const syncLatestFromCloud = useCallback(async () => {
    if (!cloudEnabled || useBoardStore.getState().saving) return
    const share = useUIStore.getState().activeShareSession
    if (share) {
      const res = await resolveShareLinkToken(share.token)
      if (res.status === 'expired') {
        setActiveShareSession(null)
        setShareGate({ kind: 'expired', expiresAt: res.expiresAt })
        return
      }
      if (res.status === 'not_found') {
        setActiveShareSession(null)
        setShareGate({ kind: 'not_found' })
        return
      }
      if (res.status === 'ok') {
        mergeRemoteDocument(res.document)
      }
      return
    }

    const auth = useAuthStore.getState()
    if (!auth.user || auth.localBypass) return
    const boardId = useBoardStore.getState().document.meta.id
    if (!boardId) return
    const latest = await fetchCloudBoard(boardId)
    if (latest) {
      mergeRemoteDocument(latest)
    }
  }, [cloudEnabled, mergeRemoteDocument, setActiveShareSession])

  // Resolve ?share=<token> link if present
  useEffect(() => {
    if (!shareToken || !authInitialized) return
    let alive = true

    void resolveShareLinkToken(shareToken).then((res) => {
      if (!alive) return
      if (res.status === 'expired') {
        setActiveShareSession(null)
        setShareGate({ kind: 'expired', expiresAt: res.expiresAt })
        return
      }
      if (res.status === 'not_found') {
        setActiveShareSession(null)
        setShareGate({ kind: 'not_found' })
        return
      }
      if (res.status === 'auth_required') {
        setActiveShareSession(null)
        setShareGate({ kind: 'auth_required', boardTitle: res.boardTitle })
        return
      }

      setActiveShareSession({
        token: shareToken,
        boardId: res.boardId,
        label: res.label,
        accessLevel: res.accessLevel,
        requireAuth: res.requireAuth,
        expiresAt: res.expiresAt,
      })
      loadSharedBoardDocument(res.document)
      setShareGate({ kind: 'ready' })
      requestAnimationFrame(() => {
        handleZoomToFit()
      })
    })

    return () => {
      alive = false
    }
  }, [
    shareToken,
    authInitialized,
    authUser?.id,
    setActiveShareSession,
    loadSharedBoardDocument,
    handleZoomToFit,
  ])

  // Initialize personal/team boards & templates when NOT in ?share= link mode
  useEffect(() => {
    if (!canLoadNormalWorkspace) return
    setActiveShareSession(null)
    const urlBoardId = new URLSearchParams(window.location.search).get('board')
    const preferred = urlBoardId || useUIStore.getState().lastBoardId

    void initialize(preferred).then((loadedId) => {
      setLastBoardId(loadedId)
      requestAnimationFrame(() => {
        handleZoomToFit()
      })
    })
  }, [
    canLoadNormalWorkspace,
    authUser?.id,
    initialize,
    setActiveShareSession,
    setLastBoardId,
    handleZoomToFit,
  ])

  const shareSessionBoardId = activeShareSession?.boardId ?? null
  const shareSessionLabel = activeShareSession?.label ?? ''
  const authUserId = authUser?.id ?? null
  const authUserEmail = authUser?.email ?? ''
  const authUserName = authUser?.name ?? ''
  const authUserColor = authUser?.color ?? '#2563eb'
  const authUserAvatar = authUser?.avatarUrl
  const authUserDsn = authUser?.dsn ?? null
  const authUserIsGlobalAdmin = Boolean(authUser?.isGlobalAdmin)
  const authUserIsSiteAdmin = Boolean(authUser?.isSiteAdmin)
  const collaboratorCount = useRealtimeStore((s) => s.collaborators.length)

  // Refresh scoped templates when OIDC DSN / admin claims finish hydrating
  useEffect(() => {
    if (!initialized || !canLoadNormalWorkspace) return
    void refreshTemplates()
  }, [
    initialized,
    canLoadNormalWorkspace,
    authUserDsn,
    authUserIsGlobalAdmin,
    authUserIsSiteAdmin,
    refreshTemplates,
  ])

  // Keep ?board=<id> synced in URL and maintain Supabase Realtime collaboration channel
  useEffect(() => {
    if (!initialized) return

    const handleRemoteViewport = (clientId: string, remoteVp: typeof viewport) => {
      const ui = useUIStore.getState()
      if (ui.followingClientId === clientId) {
        ui.setViewport(remoteVp)
      }
    }

    const handlePeerLeft = (clientId: string) => {
      const ui = useUIStore.getState()
      if (ui.followingClientId === clientId) {
        ui.setFollowingClientId(null)
        ui.showToast('Folgen beendet – Person hat das Board verlassen', 'info')
      }
    }

    const stableAuthUser: AuthUser | null = authUserId
      ? {
          id: authUserId,
          email: authUserEmail,
          name: authUserName,
          avatarUrl: authUserAvatar,
          color: authUserColor,
          dsn: null,
          isSiteAdmin: false,
          isGlobalAdmin: false,
          groups: [],
        }
      : null

    if (shareSessionBoardId && cloudEnabled) {
      const clientId = getRealtimeClientId()
      const realtimeUser: AuthUser = stableAuthUser ?? {
        id: `guest_${clientId.slice(-6)}`,
        email: '',
        name: shareSessionLabel || 'Gast',
        color: pickGuestColor(clientId),
        dsn: null,
        isSiteAdmin: false,
        isGlobalAdmin: false,
        groups: [],
      }
      connectBoardRealtime({
        boardId: shareSessionBoardId,
        user: realtimeUser,
        isAuthenticated: Boolean(stableAuthUser),
        onRemotePatch: applyRemotePatch,
        onRemoteDocument: mergeRemoteDocument,
        onRemoteViewport: handleRemoteViewport,
        onPeerLeft: handlePeerLeft,
        onConnected: () => {
          void syncLatestFromCloud()
        },
      })
      return () => {
        useUIStore.getState().setFollowingClientId(null)
        disconnectBoardRealtime()
      }
    }

    if (canLoadNormalWorkspace && cloudEnabled && stableAuthUser && !localBypass) {
      const url = new URL(window.location.href)
      if (url.searchParams.get('board') !== activeBoardId) {
        url.searchParams.set('board', activeBoardId)
        window.history.replaceState({}, '', url.toString())
      }
      connectBoardRealtime({
        boardId: activeBoardId,
        user: stableAuthUser,
        isAuthenticated: true,
        onRemotePatch: applyRemotePatch,
        onRemoteDocument: mergeRemoteDocument,
        onRemoteViewport: handleRemoteViewport,
        onPeerLeft: handlePeerLeft,
        onConnected: () => {
          void syncLatestFromCloud()
        },
      })
      return () => {
        useUIStore.getState().setFollowingClientId(null)
        disconnectBoardRealtime()
      }
    }

    useUIStore.getState().setFollowingClientId(null)
    disconnectBoardRealtime()
    return undefined
  }, [
    initialized,
    shareSessionBoardId,
    shareSessionLabel,
    canLoadNormalWorkspace,
    cloudEnabled,
    authUserId,
    authUserEmail,
    authUserName,
    authUserAvatar,
    authUserColor,
    localBypass,
    activeBoardId,
    applyRemotePatch,
    mergeRemoteDocument,
    syncLatestFromCloud,
  ])

  // Broadcast live selection & active editing state so peers see colored focus badges
  useEffect(() => {
    if (!realtimeConnected) return
    broadcastLocalActivity(selectedNodeIds, editingNodeId)
  }, [realtimeConnected, selectedNodeIds, editingNodeId, collaboratorCount])

  // Broadcast local viewport changes so collaborators using Follow Mode stay in sync
  useEffect(() => {
    if (!realtimeConnected || collaboratorCount === 0) return
    if (useUIStore.getState().followingClientId) return
    broadcastLocalViewport(viewport)
  }, [realtimeConnected, collaboratorCount, viewport])

  // Resilient background cloud sync: runs every 1.8s if WebSocket Realtime is unavailable
  // (e.g. strict browser shields / proxy WS issue), or every 8s as a reconciliation safety-net.
  useEffect(() => {
    if (!initialized || !cloudEnabled) return
    const isActiveCloudBoard =
      Boolean(shareSessionBoardId) ||
      (canLoadNormalWorkspace && Boolean(authUser) && !localBypass)
    if (!isActiveCloudBoard) return

    const intervalMs = realtimeConnected ? 8000 : 1800
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      void syncLatestFromCloud()
    }, intervalMs)

    return () => {
      window.clearInterval(timer)
    }
  }, [
    initialized,
    cloudEnabled,
    shareSessionBoardId,
    canLoadNormalWorkspace,
    authUser,
    localBypass,
    realtimeConnected,
    syncLatestFromCloud,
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

  // Global keyboard shortcuts (Undo/Redo, Search, Copy, Duplicate, Group, Mindmap Tab/Enter/Alt+Arrows, Tools)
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
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      if (e.key === 'Escape') {
        if (ui.pdfModal) {
          ui.closePdfModal()
          return
        }
        if (ui.exportModalOpen) {
          ui.setExportModalOpen(false)
          return
        }
        if (ui.shareModalOpen) {
          ui.setShareModalOpen(false)
          return
        }
        if (ui.sharedOverviewOpen) {
          ui.setSharedOverviewOpen(false)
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
        if (ui.searchOpen) {
          ui.setSearchOpen(false)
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

      const anyBlockingModalOpen = Boolean(
        ui.pdfModal ||
          ui.exportModalOpen ||
          ui.templateModalOpen ||
          ui.saveTemplateModalOpen ||
          ui.shareModalOpen ||
          ui.sharedOverviewOpen,
      )

      // Strg/Cmd + F opens floating Board Search (works in both edit & read-only modes)
      if (mod && key === 'f' && !anyBlockingModalOpen) {
        e.preventDefault()
        ui.setSearchOpen(true)
        return
      }

      if (isInputTarget(e.target)) return
      if (anyBlockingModalOpen) return

      // Allow Zoom to Fit even in read-only mode
      if (e.shiftKey && (e.key === '!' || e.code === 'Digit1')) {
        e.preventDefault()
        handleZoomToFit()
        return
      }

      if (ui.readOnlyMode) return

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
        const hidden = getHiddenMindmapNodeIds(board.document.nodes, ui.collapsedMindmapIds)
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
          if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            if (selected.parentId !== null) {
              e.preventDefault()
              board.reorderMindmapSibling(
                selected.id,
                e.key === 'ArrowUp' ? 'up' : 'down',
              )
            }
            return
          }
          if (e.key === 'Tab') {
            e.preventDefault()
            const childId = board.addMindmapChild(selected.id)
            if (childId) {
              ui.selectNodes([childId])
              ui.setEditingNodeId(childId)
            }
            return
          }
          if (e.key === 'Enter' && e.shiftKey) {
            e.preventDefault()
            const sibId = board.addMindmapSibling(selected.id, 'above')
            if (sibId) {
              ui.selectNodes([sibId])
              ui.setEditingNodeId(sibId)
            }
            return
          }
          if (e.key === 'Enter' && e.altKey) {
            e.preventDefault()
            if (selected.width < 360 || selected.height < 260) {
              board.updateNode(
                selected.id,
                (curr) =>
                  curr.type === 'mindmap'
                    ? {
                        ...curr,
                        width: Math.max(curr.width, 360),
                        height: Math.max(curr.height, 260),
                      }
                    : curr,
                'Mindmap-Notiz öffnen',
              )
            }
            ui.setMindmapNotesEditingNodeId(selected.id)
            return
          }
          if (e.key === 'Enter') {
            e.preventDefault()
            const sibId = board.addMindmapSibling(selected.id, 'below')
            if (sibId) {
              ui.selectNodes([sibId])
              ui.setEditingNodeId(sibId)
            }
            return
          }
        }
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
      const ui = useUIStore.getState()
      if (requiresLogin || ui.readOnlyMode || isInputTarget(e.target)) return
      if (
        ui.pdfModal ||
        ui.exportModalOpen ||
        ui.templateModalOpen ||
        ui.saveTemplateModalOpen ||
        ui.shareModalOpen ||
        ui.sharedOverviewOpen
      ) {
        return
      }

      const files: File[] = []
      if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
        for (const f of Array.from(e.clipboardData.files)) {
          files.push(f)
        }
      } else if (e.clipboardData?.items) {
        for (const item of Array.from(e.clipboardData.items)) {
          if (item.kind === 'file') {
            const f = item.getAsFile()
            if (f) {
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

  if (!authInitialized || shareGate.kind === 'loading') {
    return (
      <main className="flex h-screen w-screen items-center justify-center bg-(--ob-canvas-bg) text-sm text-(--ob-text-muted)">
        OpenBoard wird geladen …
      </main>
    )
  }

  if (shareGate.kind === 'expired' || shareGate.kind === 'not_found') {
    const isExpired = shareGate.kind === 'expired'
    return (
      <main
        className="flex h-screen w-screen items-center justify-center p-6"
        style={{
          backgroundColor: 'var(--ob-canvas-bg)',
          backgroundImage:
            'radial-gradient(circle, var(--ob-grid-dot) 1.2px, transparent 1.2px)',
          backgroundSize: '24px 24px',
        }}
      >
        <div className="ob-panel-lg ob-animate-in w-full max-w-md rounded-2xl p-7 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/12 text-red-500">
            {isExpired ? <Clock className="h-6 w-6" /> : <Link2Off className="h-6 w-6" />}
          </div>
          <h1 className="mt-4 text-lg font-bold">
            {isExpired ? 'Freigabe-Link abgelaufen' : 'Freigabe-Link ungültig'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-(--ob-text-secondary)">
            {isExpired
              ? shareGate.expiresAt
                ? `Dieser Link war bis zum ${formatDateTimeDE(shareGate.expiresAt)} gültig und ist inzwischen abgelaufen.`
                : 'Die Gültigkeitsdauer dieses Freigabe-Links ist abgelaufen.'
              : 'Dieser Freigabe-Link wurde entfernt oder existiert nicht mehr.'}
          </p>
          <button
            type="button"
            onClick={() => {
              window.location.href = window.location.origin + window.location.pathname
            }}
            className="ob-btn ob-btn-primary mt-6 h-10 w-full rounded-xl text-sm font-semibold"
          >
            Zur OpenBoard-Startseite
          </button>
        </div>
      </main>
    )
  }

  if (requiresLogin) {
    return (
      <AuthGate
        notice={
          shareGate.kind === 'auth_required'
            ? `Für das geteilte Board „${shareGate.boardTitle}“ ist eine Anmeldung über Authentik SSO erforderlich.`
            : undefined
        }
      />
    )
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
          <BoardSearchBar canvasContainerRef={canvasContainerRef} />
          {!readOnlyMode && (
            <>
              <FloatingToolbar getViewportCenterWorld={getViewportCenterWorld} />
              <PropertyBar />
            </>
          )}
          <BottomControls
            onZoomToFit={handleZoomToFit}
            onZoomStep={handleZoomStep}
            onResetZoom={handleResetZoom}
          />
          <Suspense fallback={null}>
            {templateModalOpen && (
              <TemplateModal getViewportCenterWorld={getViewportCenterWorld} />
            )}
            {saveTemplateModalOpen && <SaveTemplateModal />}
            {shareModalOpen && <ShareModal />}
            {sharedOverviewOpen && (
              <SharedOverviewModal onZoomToFit={handleZoomToFit} />
            )}
            {shortcutsOpen && <ShortcutsModal />}
            {exportModalOpen && <ExportModal />}
            {pdfModal && <PdfViewerModal />}
          </Suspense>
          <Toast />
        </>
      )}
    </main>
  )
}

