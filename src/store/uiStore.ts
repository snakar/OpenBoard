import { create } from 'zustand'
import type {
  ActiveShareSession,
  ClipboardData,
  EdgeId,
  NodeId,
  PdfModalState,
  ThemeMode,
  ToolType,
  ViewportState,
} from '../types/board'
import { clampZoom, DEFAULT_GRID_SIZE } from '../canvas/geometry'

const PREFS_KEY = 'openboard-ui-prefs-v1'

export type CardEditorMode = 'visual' | 'markdown'

interface StoredPrefs {
  theme: ThemeMode
  gridEnabled: boolean
  snapToGrid: boolean
  showMiniMap: boolean
  lastBoardId: string | null
  cardEditorMode: CardEditorMode
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPrefs>
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        gridEnabled: parsed.gridEnabled ?? true,
        snapToGrid: parsed.snapToGrid ?? true,
        showMiniMap: parsed.showMiniMap ?? true,
        lastBoardId: parsed.lastBoardId ?? null,
        cardEditorMode: parsed.cardEditorMode === 'markdown' ? 'markdown' : 'visual',
      }
    }
  } catch {
    // Ignore localStorage read errors
  }

  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  return {
    theme: prefersDark ? 'dark' : 'light',
    gridEnabled: true,
    snapToGrid: true,
    showMiniMap: true,
    lastBoardId: null,
    cardEditorMode: 'visual',
  }
}

function persistPrefs(prefs: StoredPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // Ignore quota errors
  }
}

export interface ToastMessage {
  id: number
  text: string
  tone: 'info' | 'success' | 'error'
}

interface UIStoreState {
  viewport: ViewportState
  activeTool: ToolType
  selectedNodeIds: NodeId[]
  selectedEdgeIds: EdgeId[]
  editingNodeId: NodeId | null
  mindmapNotesEditingNodeId: NodeId | null
  editingEdgeId: EdgeId | null
  /** Local per-user collapsed mindmap branch IDs (intentionally NOT synced to peers) */
  collapsedMindmapIds: Record<NodeId, true>
  gridEnabled: boolean
  snapToGrid: boolean
  gridSize: number
  showMiniMap: boolean
  theme: ThemeMode
  lastBoardId: string | null
  cardEditorMode: CardEditorMode
  clipboard: ClipboardData | null
  pdfModal: PdfModalState | null
  templateModalOpen: boolean
  saveTemplateModalOpen: boolean
  shareModalOpen: boolean
  sharedOverviewOpen: boolean
  exportModalOpen: boolean
  searchOpen: boolean
  searchHighlightNodeId: NodeId | null
  followingClientId: string | null
  boardMenuOpen: boolean
  shortcutsOpen: boolean
  activeShareSession: ActiveShareSession | null
  readOnlyMode: boolean
  toast: ToastMessage | null

  setViewport: (viewport: ViewportState) => void
  panBy: (dx: number, dy: number) => void
  zoomAt: (nextZoom: number, focalX: number, focalY: number) => void
  setActiveTool: (tool: ToolType) => void
  selectNodes: (ids: NodeId[], append?: boolean) => void
  selectEdges: (ids: EdgeId[], append?: boolean) => void
  clearSelection: () => void
  setEditingNodeId: (id: NodeId | null) => void
  setMindmapNotesEditingNodeId: (id: NodeId | null) => void
  setEditingEdgeId: (id: EdgeId | null) => void
  toggleMindmapCollapse: (id: NodeId) => void
  expandMindmapNode: (id: NodeId) => void
  clearCollapsedMindmapIds: () => void
  toggleGrid: () => void
  toggleSnapToGrid: () => void
  toggleMiniMap: () => void
  toggleTheme: () => void
  setLastBoardId: (id: string) => void
  setCardEditorMode: (mode: CardEditorMode) => void
  setClipboard: (data: ClipboardData | null) => void
  openPdfModal: (modal: PdfModalState) => void
  closePdfModal: () => void
  setTemplateModalOpen: (open: boolean) => void
  setSaveTemplateModalOpen: (open: boolean) => void
  setShareModalOpen: (open: boolean) => void
  setSharedOverviewOpen: (open: boolean) => void
  setExportModalOpen: (open: boolean) => void
  setSearchOpen: (open: boolean) => void
  setSearchHighlightNodeId: (id: NodeId | null) => void
  setFollowingClientId: (clientId: string | null) => void
  setBoardMenuOpen: (open: boolean) => void
  setShortcutsOpen: (open: boolean) => void
  setActiveShareSession: (session: ActiveShareSession | null) => void
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void
}

const initialPrefs = loadPrefs()

let toastTimer: number | null = null

export const useUIStore = create<UIStoreState>((set, get) => ({
  viewport: { x: 180, y: 120, zoom: 1 },
  activeTool: 'select',
  selectedNodeIds: [],
  selectedEdgeIds: [],
  editingNodeId: null,
  mindmapNotesEditingNodeId: null,
  editingEdgeId: null,
  collapsedMindmapIds: {},
  gridEnabled: initialPrefs.gridEnabled,
  snapToGrid: initialPrefs.snapToGrid,
  gridSize: DEFAULT_GRID_SIZE,
  showMiniMap: initialPrefs.showMiniMap,
  theme: initialPrefs.theme,
  lastBoardId: initialPrefs.lastBoardId,
  cardEditorMode: initialPrefs.cardEditorMode,
  clipboard: null,
  pdfModal: null,
  templateModalOpen: false,
  saveTemplateModalOpen: false,
  shareModalOpen: false,
  sharedOverviewOpen: false,
  exportModalOpen: false,
  searchOpen: false,
  searchHighlightNodeId: null,
  followingClientId: null,
  boardMenuOpen: false,
  shortcutsOpen: false,
  activeShareSession: null,
  readOnlyMode: false,
  toast: null,

  setViewport: (viewport) => set({ viewport }),

  panBy: (dx, dy) =>
    set((s) => ({
      viewport: { ...s.viewport, x: s.viewport.x + dx, y: s.viewport.y + dy },
    })),

  zoomAt: (rawNextZoom, focalX, focalY) =>
    set((s) => {
      const nextZoom = clampZoom(rawNextZoom)
      const ratio = nextZoom / s.viewport.zoom
      return {
        viewport: {
          zoom: nextZoom,
          x: focalX - (focalX - s.viewport.x) * ratio,
          y: focalY - (focalY - s.viewport.y) * ratio,
        },
      }
    }),

  setActiveTool: (activeTool) => set({ activeTool }),

  selectNodes: (ids, append = false) =>
    set((s) => {
      const next = append
        ? Array.from(new Set([...s.selectedNodeIds, ...ids]))
        : Array.from(new Set(ids))
      return {
        selectedNodeIds: next,
        selectedEdgeIds: append ? s.selectedEdgeIds : [],
        editingEdgeId: null,
      }
    }),

  selectEdges: (ids, append = false) =>
    set((s) => {
      const next = append
        ? Array.from(new Set([...s.selectedEdgeIds, ...ids]))
        : Array.from(new Set(ids))
      return {
        selectedEdgeIds: next,
        selectedNodeIds: append ? s.selectedNodeIds : [],
        editingNodeId: null,
        mindmapNotesEditingNodeId: null,
      }
    }),

  clearSelection: () =>
    set({
      selectedNodeIds: [],
      selectedEdgeIds: [],
      editingNodeId: null,
      mindmapNotesEditingNodeId: null,
      editingEdgeId: null,
    }),

  setEditingNodeId: (editingNodeId) =>
    set((s) => ({
      editingNodeId,
      mindmapNotesEditingNodeId:
        editingNodeId && editingNodeId === s.mindmapNotesEditingNodeId
          ? s.mindmapNotesEditingNodeId
          : null,
      editingEdgeId: null,
    })),

  setMindmapNotesEditingNodeId: (mindmapNotesEditingNodeId) =>
    set((s) => ({
      mindmapNotesEditingNodeId,
      editingNodeId: mindmapNotesEditingNodeId ?? s.editingNodeId,
      editingEdgeId: null,
    })),

  setEditingEdgeId: (editingEdgeId) =>
    set({ editingEdgeId, editingNodeId: null, mindmapNotesEditingNodeId: null }),

  toggleMindmapCollapse: (id) =>
    set((s) => {
      const next = { ...s.collapsedMindmapIds }
      if (next[id]) {
        delete next[id]
      } else {
        next[id] = true
      }
      return { collapsedMindmapIds: next }
    }),

  expandMindmapNode: (id) =>
    set((s) => {
      if (!s.collapsedMindmapIds[id]) return s
      const next = { ...s.collapsedMindmapIds }
      delete next[id]
      return { collapsedMindmapIds: next }
    }),

  clearCollapsedMindmapIds: () => set({ collapsedMindmapIds: {} }),

  toggleGrid: () =>
    set((s) => {
      const gridEnabled = !s.gridEnabled
      persistPrefs({
        theme: s.theme,
        gridEnabled,
        snapToGrid: s.snapToGrid,
        showMiniMap: s.showMiniMap,
        lastBoardId: s.lastBoardId,
        cardEditorMode: s.cardEditorMode,
      })
      return { gridEnabled }
    }),

  toggleSnapToGrid: () =>
    set((s) => {
      const snapToGrid = !s.snapToGrid
      persistPrefs({
        theme: s.theme,
        gridEnabled: s.gridEnabled,
        snapToGrid,
        showMiniMap: s.showMiniMap,
        lastBoardId: s.lastBoardId,
        cardEditorMode: s.cardEditorMode,
      })
      return { snapToGrid }
    }),

  toggleMiniMap: () =>
    set((s) => {
      const showMiniMap = !s.showMiniMap
      persistPrefs({
        theme: s.theme,
        gridEnabled: s.gridEnabled,
        snapToGrid: s.snapToGrid,
        showMiniMap,
        lastBoardId: s.lastBoardId,
        cardEditorMode: s.cardEditorMode,
      })
      return { showMiniMap }
    }),

  toggleTheme: () =>
    set((s) => {
      const theme: ThemeMode = s.theme === 'dark' ? 'light' : 'dark'
      persistPrefs({
        theme,
        gridEnabled: s.gridEnabled,
        snapToGrid: s.snapToGrid,
        showMiniMap: s.showMiniMap,
        lastBoardId: s.lastBoardId,
        cardEditorMode: s.cardEditorMode,
      })
      return { theme }
    }),

  setLastBoardId: (lastBoardId) => {
    const s = get()
    persistPrefs({
      theme: s.theme,
      gridEnabled: s.gridEnabled,
      snapToGrid: s.snapToGrid,
      showMiniMap: s.showMiniMap,
      lastBoardId,
      cardEditorMode: s.cardEditorMode,
    })
    set({ lastBoardId })
  },

  setCardEditorMode: (cardEditorMode) => {
    const s = get()
    persistPrefs({
      theme: s.theme,
      gridEnabled: s.gridEnabled,
      snapToGrid: s.snapToGrid,
      showMiniMap: s.showMiniMap,
      lastBoardId: s.lastBoardId,
      cardEditorMode,
    })
    set({ cardEditorMode })
  },

  setClipboard: (clipboard) => set({ clipboard }),
  openPdfModal: (pdfModal) => set({ pdfModal }),
  closePdfModal: () => set({ pdfModal: null }),
  setTemplateModalOpen: (templateModalOpen) => set({ templateModalOpen }),
  setSaveTemplateModalOpen: (saveTemplateModalOpen) => set({ saveTemplateModalOpen }),
  setShareModalOpen: (shareModalOpen) => set({ shareModalOpen }),
  setSharedOverviewOpen: (sharedOverviewOpen) => set({ sharedOverviewOpen }),
  setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),
  setSearchOpen: (searchOpen) =>
    set((s) => ({
      searchOpen,
      searchHighlightNodeId: searchOpen ? s.searchHighlightNodeId : null,
    })),
  setSearchHighlightNodeId: (searchHighlightNodeId) => set({ searchHighlightNodeId }),
  setFollowingClientId: (followingClientId) => set({ followingClientId }),
  setBoardMenuOpen: (boardMenuOpen) => set({ boardMenuOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setActiveShareSession: (activeShareSession) =>
    set({
      activeShareSession,
      readOnlyMode: activeShareSession?.accessLevel === 'view',
    }),

  showToast: (text, tone = 'info') => {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer)
    }
    set({ toast: { id: Date.now(), text, tone } })
    toastTimer = window.setTimeout(() => {
      set({ toast: null })
      toastTimer = null
    }, 2800)
  },
}))
