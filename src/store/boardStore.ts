import { create } from 'zustand'
import type {
  AssetId,
  BoardAssetMeta,
  BoardDocument,
  BoardEdge,
  BoardGroup,
  BoardId,
  BoardNode,
  BoardSummary,
  BoardTemplate,
  CardColor,
  CardNode,
  DocumentPatch,
  EdgeId,
  FileNode,
  GroupId,
  HistoryEntry,
  ImageNode,
  MindmapNode,
  NodeId,
  PdfNode,
  Point,
  TemplateId,
} from '../types/board'
import { createId } from '../utils/ids'
import {
  computeMindmapLayoutUpdates,
  getMindmapChildren,
  getMindmapDescendants,
} from '../mindmap/layout'
import {
  deleteBoardDocument,
  deleteCustomTemplate,
  listBoardSummaries,
  loadBoardDocument,
  loadCustomTemplates,
  saveBoardDocument,
  saveCustomTemplate,
} from './persistence'
import { BUILT_IN_TEMPLATES, instantiateTemplate } from '../templates/templateService'
import { broadcastDocumentPatch } from '../services/realtimeService'
import { useAuthStore } from './authStore'
import { useUIStore } from './uiStore'

const MAX_HISTORY = 100

function createWelcomeBoard(): BoardDocument {
  const now = Date.now()
  const boardId = createId('board')
  const cardId = createId('card')
  const rootId = createId('mindmap')
  const c1 = createId('mindmap')
  const c2 = createId('mindmap')
  const c3 = createId('mindmap')

  const welcomeCard: CardNode = {
    id: cardId,
    type: 'card',
    title: 'Willkommen bei OpenBoard',
    color: 'sky',
    x: 40,
    y: 40,
    width: 340,
    height: 295,
    zIndex: 1,
    groupId: null,
    createdAt: now,
    updatedAt: now,
    content: `Dein lokales, unendliches Whiteboard für Karten, Mindmaps, Bilder & PDFs.

- [ ] **Doppelklick** auf eine Karte zum Bearbeiten (Markdown)
- [ ] **Tab / Enter** im Mindmap-Knoten für Unter- & Geschwisterknoten
- [ ] **Bilder & PDFs** per Drag & Drop oder \`Strg+V\` einfügen
- [ ] **Vorlagen** oben öffnen (*PDR+ Zyklus* & *Unterrichtsvorbereitung*)`,
  }

  const mmRoot: MindmapNode = {
    id: rootId,
    type: 'mindmap',
    text: 'OpenBoard Arbeitsbereich',
    color: 'sky',
    rootId,
    parentId: null,
    order: 0,
    collapsed: false,
    side: 'right',
    isManuallyPositioned: false,
    x: 456,
    y: 162,
    width: 260,
    height: 50,
    zIndex: 2,
    groupId: null,
    createdAt: now,
    updatedAt: now,
  }

  const mm1: MindmapNode = {
    id: c1,
    type: 'mindmap',
    text: 'Freie Markdown-Karten',
    color: 'mint',
    rootId,
    parentId: rootId,
    order: 0,
    collapsed: false,
    side: 'right',
    isManuallyPositioned: false,
    x: 788,
    y: 92,
    width: 235,
    height: 44,
    zIndex: 3,
    groupId: null,
    createdAt: now,
    updatedAt: now,
  }

  const mm2: MindmapNode = {
    id: c2,
    type: 'mindmap',
    text: 'Tastatur-Mindmaps (Tab / Enter)',
    color: 'sand',
    rootId,
    parentId: rootId,
    order: 1,
    collapsed: false,
    side: 'right',
    isManuallyPositioned: false,
    x: 788,
    y: 165,
    width: 292,
    height: 44,
    zIndex: 4,
    groupId: null,
    createdAt: now,
    updatedAt: now,
  }

  const mm3: MindmapNode = {
    id: c3,
    type: 'mindmap',
    text: 'PDFs, Bilder & Vorlagen',
    color: 'terracotta',
    rootId,
    parentId: rootId,
    order: 2,
    collapsed: false,
    side: 'right',
    isManuallyPositioned: false,
    x: 788,
    y: 238,
    width: 240,
    height: 44,
    zIndex: 5,
    groupId: null,
    createdAt: now,
    updatedAt: now,
  }

  return {
    schemaVersion: 1,
    meta: {
      id: boardId,
      title: 'Mein erstes Board',
      createdAt: now,
      updatedAt: now,
    },
    nodes: {
      [cardId]: welcomeCard,
      [rootId]: mmRoot,
      [c1]: mm1,
      [c2]: mm2,
      [c3]: mm3,
    },
    edges: {},
    assets: {},
    groups: {},
  }
}

export function createEmptyBoard(title = 'Unbenanntes Board'): BoardDocument {
  const now = Date.now()
  return {
    schemaVersion: 1,
    meta: {
      id: createId('board'),
      title,
      createdAt: now,
      updatedAt: now,
    },
    nodes: {},
    edges: {},
    assets: {},
    groups: {},
  }
}

function getMaxZIndex(nodes: Record<NodeId, BoardNode>): number {
  let max = 0
  for (const n of Object.values(nodes)) {
    if (n.zIndex > max) max = n.zIndex
  }
  return max
}

/**
 * Applies an atomic DocumentPatch to a BoardDocument and produces the
 * exact inverse DocumentPatch for Undo/Redo (mirrors future Yjs transaction).
 */
function applyPatch(
  doc: BoardDocument,
  patch: DocumentPatch,
): { nextDoc: BoardDocument; inverse: DocumentPatch } {
  const inverse: DocumentPatch = {}
  let nextNodes = doc.nodes
  let nextEdges = doc.edges
  let nextAssets = doc.assets
  let nextGroups = doc.groups
  let nextTitle = doc.meta.title

  if (patch.nodes) {
    nextNodes = { ...doc.nodes }
    inverse.nodes = {}
    for (const [id, value] of Object.entries(patch.nodes)) {
      inverse.nodes[id] = doc.nodes[id] ?? null
      if (value === null) {
        delete nextNodes[id]
      } else {
        nextNodes[id] = value
      }
    }
  }

  if (patch.edges) {
    nextEdges = { ...doc.edges }
    inverse.edges = {}
    for (const [id, value] of Object.entries(patch.edges)) {
      inverse.edges[id] = doc.edges[id] ?? null
      if (value === null) {
        delete nextEdges[id]
      } else {
        nextEdges[id] = value
      }
    }
  }

  if (patch.assets) {
    nextAssets = { ...doc.assets }
    inverse.assets = {}
    for (const [id, value] of Object.entries(patch.assets)) {
      inverse.assets[id] = doc.assets[id] ?? null
      if (value === null) {
        delete nextAssets[id]
      } else {
        nextAssets[id] = value
      }
    }
  }

  if (patch.groups) {
    nextGroups = { ...doc.groups }
    inverse.groups = {}
    for (const [id, value] of Object.entries(patch.groups)) {
      inverse.groups[id] = doc.groups[id] ?? null
      if (value === null) {
        delete nextGroups[id]
      } else {
        nextGroups[id] = value
      }
    }
  }

  if (patch.title !== undefined && patch.title !== doc.meta.title) {
    inverse.title = doc.meta.title
    nextTitle = patch.title
  }

  const nextDoc: BoardDocument = {
    ...doc,
    meta: {
      ...doc.meta,
      title: nextTitle,
      updatedAt: Date.now(),
    },
    nodes: nextNodes,
    edges: nextEdges,
    assets: nextAssets,
    groups: nextGroups,
  }

  return { nextDoc, inverse }
}

let saveTimer: number | null = null
let pendingSaveDoc: BoardDocument | null = null

function scheduleAutoSave(
  doc: BoardDocument,
  onSaved: (doc: BoardDocument) => void,
  onError: () => void,
) {
  pendingSaveDoc = doc
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
  }
  saveTimer = window.setTimeout(() => {
    const toSave = pendingSaveDoc
    saveTimer = null
    pendingSaveDoc = null
    if (toSave) {
      void saveBoardDocument(toSave)
        .then(() => {
          for (const id of Object.keys(toSave.nodes)) knownRemoteNodeIds.add(id)
          for (const id of Object.keys(toSave.edges)) knownRemoteEdgeIds.add(id)
          onSaved(toSave)
        })
        .catch(() => onError())
    }
  }, 260)
}

export async function flushPendingSave(): Promise<void> {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
  if (pendingSaveDoc) {
    const toSave = pendingSaveDoc
    pendingSaveDoc = null
    await saveBoardDocument(toSave)
  }
}

interface BoardStoreState {
  initialized: boolean
  saving: boolean
  lastSavedAt: number | null
  document: BoardDocument
  boards: BoardSummary[]
  customTemplates: BoardTemplate[]
  past: HistoryEntry[]
  future: HistoryEntry[]

  // Lifecycle & Board management
  initialize: (preferredBoardId: BoardId | null) => Promise<BoardId>
  switchBoard: (boardId: BoardId) => Promise<void>
  createNewBoard: (title?: string) => Promise<BoardId>
  duplicateBoard: (boardId: BoardId) => Promise<BoardId | null>
  deleteBoard: (boardId: BoardId) => Promise<BoardId | null>
  loadImportedBoard: (doc: BoardDocument) => Promise<void>
  loadSharedBoardDocument: (doc: BoardDocument) => void
  refreshBoardsList: () => Promise<void>
  renameBoard: (title: string) => void

  // Low-level patch commit (single Yjs / Supabase Realtime transaction boundary)
  commitPatch: (patch: DocumentPatch, label: string, recordHistory?: boolean) => void
  /** Apply an incoming patch from a remote collaborator without echoing or polluting local Undo */
  applyRemotePatch: (patch: DocumentPatch) => void
  /** Conflict-free CRDT-style merge of a fetched/pushed remote BoardDocument snapshot */
  mergeRemoteDocument: (remoteDoc: BoardDocument) => void
  /** Toggle cloud sharing for live multi-user collaboration via link */
  toggleBoardShared: (nextShared?: boolean) => Promise<boolean>
  /** Silent in-memory preview update during active drag/resize (does not spam history) */
  previewNodeUpdates: (updates: Record<NodeId, BoardNode>) => void
  /** Finalize drag/resize into a single clean undoable HistoryEntry */
  commitNodeTransaction: (
    beforeNodes: Record<NodeId, BoardNode>,
    afterNodes: Record<NodeId, BoardNode>,
    label: string,
  ) => void

  undo: () => void
  redo: () => void

  // Node creation helpers
  addCard: (pos: Point, opts?: Partial<Pick<CardNode, 'title' | 'content' | 'color' | 'width' | 'height'>>) => NodeId
  addMindmapRoot: (pos: Point, text?: string, color?: CardColor) => NodeId
  addMindmapChild: (parentId: NodeId) => NodeId | null
  addMindmapSibling: (nodeId: NodeId, position?: 'below' | 'above') => NodeId | null
  toggleMindmapCollapse: (nodeId: NodeId) => void
  flipMindmapBranchSide: (nodeId: NodeId) => void
  reorderMindmapSibling: (nodeId: NodeId, direction: 'up' | 'down') => void
  moveMindmapSiblingToIndex: (
    nodeId: NodeId,
    targetIndex: number,
    beforeOverrides?: Record<NodeId, BoardNode>,
  ) => boolean
  reparentMindmapNode: (
    nodeId: NodeId,
    newParentId: NodeId,
    preferredSide?: MindmapNode['side'],
    beforeOverrides?: Record<NodeId, BoardNode>,
  ) => boolean
  detachMindmapToRoot: (
    nodeId: NodeId,
    targetPos?: Point,
    beforeOverrides?: Record<NodeId, BoardNode>,
  ) => boolean
  convertMindmapToCard: (nodeId: NodeId) => NodeId | null
  relayoutMindmap: (rootId: NodeId, resetManual?: boolean) => void
  addImageNode: (
    pos: Point,
    asset: BoardAssetMeta,
    naturalWidth: number,
    naturalHeight: number,
  ) => NodeId
  addPdfNode: (pos: Point, asset: BoardAssetMeta, pageCount: number) => NodeId
  addFileNode: (pos: Point, asset: BoardAssetMeta) => NodeId

  // Updates & Deletions
  updateNode: (id: NodeId, updater: (node: BoardNode) => BoardNode, label?: string) => void
  updateNodesColor: (ids: NodeId[], color: CardColor) => void
  deleteElements: (nodeIds: NodeId[], edgeIds: EdgeId[]) => void
  bringToFront: (nodeIds: NodeId[]) => void
  sendToBack: (nodeIds: NodeId[]) => void

  // Edges
  addEdge: (sourceNodeId: NodeId, targetNodeId: NodeId, label?: string) => EdgeId | null
  updateEdge: (id: EdgeId, partial: Partial<BoardEdge>, label?: string) => void

  // Groups & Duplication / Paste
  groupNodes: (nodeIds: NodeId[]) => GroupId | null
  ungroupNodes: (nodeIds: NodeId[]) => void
  duplicateNodes: (nodeIds: NodeId[]) => NodeId[]
  pasteElements: (nodes: BoardNode[], edges: BoardEdge[], offset?: Point) => NodeId[]

  // Templates
  saveTemplate: (template: BoardTemplate) => Promise<void>
  removeCustomTemplate: (id: TemplateId) => Promise<void>
  refreshTemplates: () => Promise<void>
  insertTemplateAt: (template: BoardTemplate, center: Point) => Promise<NodeId[]>
  getAllTemplates: () => BoardTemplate[]
}

let previewBroadcastTimer: number | null = null
let pendingPreviewNodes: Record<NodeId, BoardNode> = {}

const localNodeTombstones = new Map<NodeId, number>()
const localEdgeTombstones = new Map<EdgeId, number>()
const knownRemoteNodeIds = new Set<NodeId>()
const knownRemoteEdgeIds = new Set<EdgeId>()

function resetRemoteSyncTracking(doc: BoardDocument): void {
  localNodeTombstones.clear()
  localEdgeTombstones.clear()
  knownRemoteNodeIds.clear()
  knownRemoteEdgeIds.clear()
  useUIStore.getState().clearCollapsedMindmapIds()
  for (const id of Object.keys(doc.nodes)) knownRemoteNodeIds.add(id)
  for (const id of Object.keys(doc.edges)) knownRemoteEdgeIds.add(id)
}

function recordTombstonesFromPatch(patch: DocumentPatch): void {
  const now = Date.now()
  if (patch.nodes) {
    for (const [id, val] of Object.entries(patch.nodes)) {
      if (val === null) {
        localNodeTombstones.set(id, now)
      } else {
        localNodeTombstones.delete(id)
      }
    }
  }
  if (patch.edges) {
    for (const [id, val] of Object.entries(patch.edges)) {
      if (val === null) {
        localEdgeTombstones.set(id, now)
      } else {
        localEdgeTombstones.delete(id)
      }
    }
  }
}

function reflowMindmapRoots(
  nodes: Record<NodeId, BoardNode>,
  rootIds: Set<NodeId>,
): Record<NodeId, BoardNode> {
  if (rootIds.size === 0) return nodes
  let nextNodes = nodes
  for (const rootId of rootIds) {
    const layoutUpdates = computeMindmapLayoutUpdates(nextNodes, rootId, false)
    if (Object.keys(layoutUpdates).length > 0) {
      nextNodes = { ...nextNodes, ...layoutUpdates }
    }
  }
  return nextNodes
}

function broadcastPreviewThrottled(updates: Record<NodeId, BoardNode>) {
  pendingPreviewNodes = { ...pendingPreviewNodes, ...updates }
  if (previewBroadcastTimer !== null) return
  previewBroadcastTimer = window.setTimeout(() => {
    const batch = pendingPreviewNodes
    pendingPreviewNodes = {}
    previewBroadcastTimer = null
    if (Object.keys(batch).length > 0) {
      broadcastDocumentPatch({ nodes: batch })
    }
  }, 55)
}

export const useBoardStore = create<BoardStoreState>((set, get) => {
  const triggerSave = (nextDoc: BoardDocument) => {
    set({ saving: true })
    scheduleAutoSave(
      nextDoc,
      (savedDoc) => {
        set((state) => ({
          saving: false,
          lastSavedAt: Date.now(),
          boards: state.boards
            .map((b) =>
              b.id === savedDoc.meta.id
                ? {
                    ...b,
                    title: savedDoc.meta.title,
                    isShared: savedDoc.meta.isShared,
                    nodeCount: Object.keys(savedDoc.nodes).length,
                    updatedAt: savedDoc.meta.updatedAt,
                  }
                : b,
            )
            .sort((a, b) => b.updatedAt - a.updatedAt),
        }))
      },
      () => {
        set({ saving: false })
      },
    )
  }

  return {
    initialized: false,
    saving: false,
    lastSavedAt: null,
    document: createEmptyBoard('Lade Board...'),
    boards: [],
    customTemplates: [],
    past: [],
    future: [],

    initialize: async (preferredBoardId) => {
      const [summaries, customTemplates] = await Promise.all([
        listBoardSummaries(),
        loadCustomTemplates(),
      ])

      let activeDoc: BoardDocument | undefined

      if (preferredBoardId) {
        activeDoc = await loadBoardDocument(preferredBoardId)
      }
      if (!activeDoc && summaries.length > 0) {
        activeDoc = await loadBoardDocument(summaries[0].id)
      }
      if (!activeDoc) {
        const welcome = createWelcomeBoard()
        const cloudUser = useAuthStore.getState().user
        if (cloudUser) {
          welcome.meta.ownerId = cloudUser.id
        }
        activeDoc = welcome
        await saveBoardDocument(activeDoc)
      }

      const freshSummaries = await listBoardSummaries()
      resetRemoteSyncTracking(activeDoc)
      set({
        initialized: true,
        document: activeDoc,
        boards: freshSummaries,
        customTemplates,
        past: [],
        future: [],
        lastSavedAt: activeDoc.meta.updatedAt,
      })

      return activeDoc.meta.id
    },

    switchBoard: async (boardId) => {
      await flushPendingSave()
      const loaded = await loadBoardDocument(boardId)
      if (!loaded) return
      resetRemoteSyncTracking(loaded)
      set({
        document: loaded,
        past: [],
        future: [],
        lastSavedAt: loaded.meta.updatedAt,
      })
    },

    createNewBoard: async (title = 'Neues Board') => {
      await flushPendingSave()
      const doc = createEmptyBoard(title)
      const cloudUser = useAuthStore.getState().user
      if (cloudUser) {
        doc.meta.ownerId = cloudUser.id
      }
      await saveBoardDocument(doc)
      const boards = await listBoardSummaries()
      resetRemoteSyncTracking(doc)
      set({
        document: doc,
        boards,
        past: [],
        future: [],
        lastSavedAt: doc.meta.updatedAt,
      })
      return doc.meta.id
    },

    duplicateBoard: async (boardId) => {
      await flushPendingSave()
      const current = get().document
      const source =
        current.meta.id === boardId ? current : await loadBoardDocument(boardId)
      if (!source) return null

      const now = Date.now()
      const newBoardId = createId('board')
      const cloudUser = useAuthStore.getState().user
      const clonedDoc: BoardDocument = {
        schemaVersion: 1,
        meta: {
          id: newBoardId,
          title: `${source.meta.title} (Kopie)`,
          ownerId: cloudUser?.id ?? source.meta.ownerId,
          isShared: false,
          createdAt: now,
          updatedAt: now,
        },
        nodes: structuredClone(source.nodes),
        edges: structuredClone(source.edges),
        assets: structuredClone(source.assets),
        groups: structuredClone(source.groups),
      }

      await saveBoardDocument(clonedDoc)
      const boards = await listBoardSummaries()
      resetRemoteSyncTracking(clonedDoc)
      set({
        document: clonedDoc,
        boards,
        past: [],
        future: [],
        lastSavedAt: now,
      })
      return newBoardId
    },

    deleteBoard: async (boardId) => {
      await flushPendingSave()
      await deleteBoardDocument(boardId)
      let boards = await listBoardSummaries()

      const currentId = get().document.meta.id
      if (currentId !== boardId) {
        set({ boards })
        return currentId
      }

      let nextDoc: BoardDocument | undefined
      if (boards.length > 0) {
        nextDoc = await loadBoardDocument(boards[0].id)
      }
      if (!nextDoc) {
        nextDoc = createEmptyBoard('Neues Board')
        const cloudUser = useAuthStore.getState().user
        if (cloudUser) {
          nextDoc.meta.ownerId = cloudUser.id
        }
        await saveBoardDocument(nextDoc)
        boards = await listBoardSummaries()
      }

      resetRemoteSyncTracking(nextDoc)
      set({
        document: nextDoc,
        boards,
        past: [],
        future: [],
        lastSavedAt: nextDoc.meta.updatedAt,
      })
      return nextDoc.meta.id
    },

    loadImportedBoard: async (doc) => {
      await flushPendingSave()
      const boards = await listBoardSummaries()
      resetRemoteSyncTracking(doc)
      set({
        document: doc,
        boards,
        past: [],
        future: [],
        lastSavedAt: doc.meta.updatedAt,
      })
    },

    loadSharedBoardDocument: (doc) => {
      resetRemoteSyncTracking(doc)
      set({
        initialized: true,
        document: doc,
        past: [],
        future: [],
        lastSavedAt: doc.meta.updatedAt,
      })
    },

    refreshBoardsList: async () => {
      const boards = await listBoardSummaries()
      const current = get().document
      const match = boards.find((b) => b.id === current.meta.id)
      set({
        boards,
        document: match
          ? {
              ...current,
              meta: { ...current.meta, isShared: match.isShared },
            }
          : current,
      })
    },

    renameBoard: (title) => {
      const trimmed = title.trim() || 'Unbenanntes Board'
      get().commitPatch({ title: trimmed }, 'Board umbenennen', true)
    },

    commitPatch: (patch, label, recordHistory = true) => {
      const state = get()
      recordTombstonesFromPatch(patch)
      const { nextDoc, inverse } = applyPatch(state.document, patch)
      const nextPast = recordHistory
        ? [
            ...state.past.slice(-(MAX_HISTORY - 1)),
            { label, undo: inverse, redo: patch, timestamp: Date.now() },
          ]
        : state.past

      set({
        document: nextDoc,
        past: nextPast,
        future: recordHistory ? [] : state.future,
      })
      broadcastDocumentPatch(patch)
      triggerSave(nextDoc)
    },

    applyRemotePatch: (patch) => {
      const state = get()
      const editingId = useUIStore.getState().editingNodeId
      const affectedRoots = new Set<NodeId>()

      // Filter out stale overwrites of the single node currently focused by the local user
      let safePatch = patch
      if (patch.nodes) {
        const filteredNodes: Record<NodeId, BoardNode | null> = {}
        for (const [id, val] of Object.entries(patch.nodes)) {
          const prevNode = state.document.nodes[id]
          if (id === editingId && val !== null) continue
          filteredNodes[id] = val
          if (val === null) {
            knownRemoteNodeIds.delete(id)
            if (prevNode?.type === 'mindmap') affectedRoots.add(prevNode.rootId)
          } else {
            knownRemoteNodeIds.add(id)
            localNodeTombstones.delete(id)
            if (val.type === 'mindmap') affectedRoots.add(val.rootId)
          }
        }
        safePatch = { ...patch, nodes: filteredNodes }
      }
      if (patch.edges) {
        for (const [id, val] of Object.entries(patch.edges)) {
          if (val === null) {
            knownRemoteEdgeIds.delete(id)
          } else {
            knownRemoteEdgeIds.add(id)
            localEdgeTombstones.delete(id)
          }
        }
      }

      const { nextDoc } = applyPatch(state.document, safePatch)
      const reflowedNodes = reflowMindmapRoots(nextDoc.nodes, affectedRoots)
      set({
        document:
          reflowedNodes === nextDoc.nodes
            ? nextDoc
            : { ...nextDoc, nodes: reflowedNodes },
      })
    },

    mergeRemoteDocument: (remoteDoc) => {
      const state = get()
      const localDoc = state.document
      if (!remoteDoc?.meta || remoteDoc.meta.id !== localDoc.meta.id) return

      const editingId = useUIStore.getState().editingNodeId
      const remoteUpdatedAt = remoteDoc.meta.updatedAt || 0
      const affectedRoots = new Set<NodeId>()
      let changed = false

      const nextNodes: Record<NodeId, BoardNode> = { ...localDoc.nodes }
      const remoteNodes = remoteDoc.nodes ?? {}

      // 1. Add or update nodes from remote
      for (const [id, rNode] of Object.entries(remoteNodes)) {
        const deletedAt = localNodeTombstones.get(id)
        if (deletedAt && deletedAt >= (rNode.updatedAt || remoteUpdatedAt)) {
          continue
        }
        const lNode = localDoc.nodes[id]
        if (!lNode) {
          nextNodes[id] = rNode
          changed = true
          if (rNode.type === 'mindmap') affectedRoots.add(rNode.rootId)
        } else if (id !== editingId) {
          const rTs = rNode.updatedAt || 0
          const lTs = lNode.updatedAt || 0
          if (rTs > lTs) {
            nextNodes[id] = rNode
            changed = true
            if (rNode.type === 'mindmap') affectedRoots.add(rNode.rootId)
          }
        }
      }

      // 2. Remove nodes deleted by a remote collaborator (only if previously known on server)
      for (const [id, lNode] of Object.entries(localDoc.nodes)) {
        if (remoteNodes[id]) continue
        if (id === editingId) continue
        if (knownRemoteNodeIds.has(id) && (lNode.updatedAt || 0) <= remoteUpdatedAt) {
          delete nextNodes[id]
          changed = true
          if (lNode.type === 'mindmap') affectedRoots.add(lNode.rootId)
        }
      }

      // 3. Merge edges
      const nextEdges: Record<EdgeId, BoardEdge> = { ...localDoc.edges }
      const remoteEdges = remoteDoc.edges ?? {}
      for (const [id, rEdge] of Object.entries(remoteEdges)) {
        const deletedAt = localEdgeTombstones.get(id)
        if (deletedAt && deletedAt >= (rEdge.createdAt || remoteUpdatedAt)) continue
        const lEdge = localDoc.edges[id]
        if (!lEdge || (rEdge.updatedAt || 0) > (lEdge.updatedAt || 0)) {
          nextEdges[id] = rEdge
          changed = true
        }
      }
      for (const [id, lEdge] of Object.entries(localDoc.edges)) {
        if (remoteEdges[id]) continue
        if (knownRemoteEdgeIds.has(id) && (lEdge.updatedAt || 0) <= remoteUpdatedAt) {
          delete nextEdges[id]
          changed = true
        }
      }

      // 4. Merge assets & groups
      const nextAssets = { ...localDoc.assets }
      for (const [id, asset] of Object.entries(remoteDoc.assets ?? {})) {
        if (!nextAssets[id]) {
          nextAssets[id] = asset
          changed = true
        }
      }

      const nextGroups = { ...localDoc.groups }
      for (const [id, grp] of Object.entries(remoteDoc.groups ?? {})) {
        if (!nextGroups[id]) {
          nextGroups[id] = grp
          changed = true
        }
      }

      // 5. Merge board title if remote is newer
      let nextTitle = localDoc.meta.title
      if (
        remoteDoc.meta.title &&
        remoteDoc.meta.title !== localDoc.meta.title &&
        remoteUpdatedAt > (localDoc.meta.updatedAt || 0)
      ) {
        nextTitle = remoteDoc.meta.title
        changed = true
      }

      // Update server snapshot knowledge
      knownRemoteNodeIds.clear()
      for (const id of Object.keys(remoteNodes)) knownRemoteNodeIds.add(id)
      knownRemoteEdgeIds.clear()
      for (const id of Object.keys(remoteEdges)) knownRemoteEdgeIds.add(id)

      if (!changed) return

      const reflowedNodes = reflowMindmapRoots(nextNodes, affectedRoots)
      set({
        document: {
          ...localDoc,
          meta: {
            ...localDoc.meta,
            title: nextTitle,
            updatedAt: Math.max(localDoc.meta.updatedAt || 0, remoteUpdatedAt),
          },
          nodes: reflowedNodes,
          edges: nextEdges,
          assets: nextAssets,
          groups: nextGroups,
        },
      })
    },

    toggleBoardShared: async (nextShared) => {
      const state = get()
      const targetShared =
        nextShared !== undefined ? nextShared : !state.document.meta.isShared
      const updatedDoc: BoardDocument = {
        ...state.document,
        meta: {
          ...state.document.meta,
          isShared: targetShared,
          updatedAt: Date.now(),
        },
      }
      set({ document: updatedDoc })
      await saveBoardDocument(updatedDoc)
      const boards = await listBoardSummaries()
      set({ boards, lastSavedAt: Date.now() })
      return targetShared
    },

    previewNodeUpdates: (updates) => {
      set((state) => ({
        document: {
          ...state.document,
          nodes: {
            ...state.document.nodes,
            ...updates,
          },
        },
      }))
      broadcastPreviewThrottled(updates)
    },

    commitNodeTransaction: (beforeNodes, afterNodes, label) => {
      const state = get()
      const undoNodes: Record<NodeId, BoardNode | null> = {}
      const redoNodes: Record<NodeId, BoardNode | null> = {}
      let changed = false

      for (const id of Object.keys(afterNodes)) {
        const prev = beforeNodes[id]
        const next = afterNodes[id]
        if (
          !prev ||
          prev.x !== next.x ||
          prev.y !== next.y ||
          prev.width !== next.width ||
          prev.height !== next.height
        ) {
          undoNodes[id] = prev ?? null
          redoNodes[id] = next
          changed = true
        }
      }

      if (!changed) return

      const nextDoc: BoardDocument = {
        ...state.document,
        meta: {
          ...state.document.meta,
          updatedAt: Date.now(),
        },
        nodes: {
          ...state.document.nodes,
          ...afterNodes,
        },
      }

      set({
        document: nextDoc,
        past: [
          ...state.past.slice(-(MAX_HISTORY - 1)),
          {
            label,
            undo: { nodes: undoNodes },
            redo: { nodes: redoNodes },
            timestamp: Date.now(),
          },
        ],
        future: [],
      })
      broadcastDocumentPatch({ nodes: redoNodes })
      triggerSave(nextDoc)
    },

    undo: () => {
      const state = get()
      if (state.past.length === 0) return
      const entry = state.past[state.past.length - 1]
      const { nextDoc } = applyPatch(state.document, entry.undo)
      set({
        document: nextDoc,
        past: state.past.slice(0, -1),
        future: [entry, ...state.future].slice(0, MAX_HISTORY),
      })
      broadcastDocumentPatch(entry.undo)
      triggerSave(nextDoc)
    },

    redo: () => {
      const state = get()
      if (state.future.length === 0) return
      const entry = state.future[0]
      const { nextDoc } = applyPatch(state.document, entry.redo)
      set({
        document: nextDoc,
        past: [...state.past, entry].slice(-MAX_HISTORY),
        future: state.future.slice(1),
      })
      broadcastDocumentPatch(entry.redo)
      triggerSave(nextDoc)
    },

    addCard: (pos, opts) => {
      const doc = get().document
      const now = Date.now()
      const id = createId('card')
      const width = opts?.width ?? 290
      const height = opts?.height ?? 200
      const card: CardNode = {
        id,
        type: 'card',
        title: opts?.title ?? 'Neue Karte',
        content: opts?.content ?? '- [ ] Erster Gedanke\n- [ ] Nächster Schritt',
        color: opts?.color ?? 'default',
        x: Math.round(pos.x - width / 2),
        y: Math.round(pos.y - height / 2),
        width,
        height,
        zIndex: getMaxZIndex(doc.nodes) + 1,
        groupId: null,
        createdAt: now,
        updatedAt: now,
      }
      get().commitPatch({ nodes: { [id]: card } }, 'Karte erstellen')
      return id
    },

    addMindmapRoot: (pos, text = 'Zentrales Thema', color = 'sky') => {
      const doc = get().document
      const now = Date.now()
      const id = createId('mindmap')
      const width = 200
      const height = 50
      const root: MindmapNode = {
        id,
        type: 'mindmap',
        text,
        color,
        rootId: id,
        parentId: null,
        order: 0,
        collapsed: false,
        side: 'right',
        isManuallyPositioned: false,
        x: Math.round(pos.x - width / 2),
        y: Math.round(pos.y - height / 2),
        width,
        height,
        zIndex: getMaxZIndex(doc.nodes) + 1,
        groupId: null,
        createdAt: now,
        updatedAt: now,
      }
      get().commitPatch({ nodes: { [id]: root } }, 'Mindmap erstellen')
      return id
    },

    addMindmapChild: (parentId) => {
      const doc = get().document
      const parent = doc.nodes[parentId]
      if (!parent || parent.type !== 'mindmap') return null

      const now = Date.now()
      const existingKids = getMindmapChildren(doc.nodes, parentId)
      const nextOrder =
        existingKids.length > 0
          ? Math.max(...existingKids.map((k) => k.order)) + 1
          : 0

      const childId = createId('mindmap')
      const branchColors: CardColor[] = ['sky', 'mint', 'sand', 'terracotta', 'lavender', 'rose']
      const inheritedColor: CardColor =
        parent.parentId === null
          ? branchColors[existingKids.length % branchColors.length]
          : parent.color

      const leftCount =
        parent.parentId === null
          ? existingKids.filter((k) => k.side === 'left').length
          : 0
      const rightCount =
        parent.parentId === null ? existingKids.length - leftCount : 0
      const targetSide: MindmapNode['side'] =
        parent.parentId === null
          ? leftCount > 0 && leftCount < rightCount
            ? 'left'
            : 'right'
          : parent.side

      const newChild: MindmapNode = {
        id: childId,
        type: 'mindmap',
        text: 'Unterpunkt',
        color: inheritedColor,
        rootId: parent.rootId,
        parentId: parent.id,
        order: nextOrder,
        collapsed: false,
        side: targetSide,
        isManuallyPositioned: false,
        x:
          targetSide === 'left'
            ? parent.x - 168 - 72
            : parent.x + parent.width + 72,
        y: parent.y,
        width: 168,
        height: 44,
        zIndex: getMaxZIndex(doc.nodes) + 1,
        groupId: null,
        createdAt: now,
        updatedAt: now,
      }

      // Ensure parent is expanded locally for the user adding the child
      useUIStore.getState().expandMindmapNode(parent.id)

      const draftNodes: Record<NodeId, BoardNode> = {
        ...doc.nodes,
        [childId]: newChild,
      }

      const layoutUpdates = computeMindmapLayoutUpdates(draftNodes, parent.rootId, false)
      const patchNodes: Record<NodeId, BoardNode> = {
        [childId]: layoutUpdates[childId] ?? newChild,
        ...layoutUpdates,
      }

      get().commitPatch({ nodes: patchNodes }, 'Unterknoten hinzufügen')
      return childId
    },

    addMindmapSibling: (nodeId, position = 'below') => {
      const doc = get().document
      const current = doc.nodes[nodeId]
      if (!current || current.type !== 'mindmap') return null

      // If Enter / Shift+Enter is pressed on a root node, add a child instead
      if (!current.parentId) {
        return get().addMindmapChild(current.id)
      }

      const parent = doc.nodes[current.parentId]
      if (!parent || parent.type !== 'mindmap') return null

      const allParentKids = getMindmapChildren(doc.nodes, parent.id)
      const sameSideSiblings = allParentKids.filter((s) => s.side === current.side)
      const now = Date.now()
      const siblingId = createId('mindmap')

      const currentIdx = sameSideSiblings.findIndex((s) => s.id === current.id)
      let newOrder: number
      if (position === 'above') {
        const prevSib = currentIdx > 0 ? sameSideSiblings[currentIdx - 1] : undefined
        newOrder = prevSib ? (prevSib.order + current.order) / 2 : current.order - 1
      } else {
        const nextSib = currentIdx >= 0 ? sameSideSiblings[currentIdx + 1] : undefined
        newOrder = nextSib ? (current.order + nextSib.order) / 2 : current.order + 1
      }

      const branchColors: CardColor[] = ['sky', 'mint', 'sand', 'terracotta', 'lavender', 'rose']
      const siblingColor: CardColor =
        parent.parentId === null
          ? branchColors[allParentKids.length % branchColors.length]
          : current.color

      const newSibling: MindmapNode = {
        id: siblingId,
        type: 'mindmap',
        text: 'Neuer Knoten',
        color: siblingColor,
        rootId: current.rootId,
        parentId: parent.id,
        order: newOrder,
        collapsed: false,
        side: current.side,
        isManuallyPositioned: false,
        x: current.x,
        y: position === 'above' ? current.y - 44 - 20 : current.y + current.height + 20,
        width: 168,
        height: 44,
        zIndex: getMaxZIndex(doc.nodes) + 1,
        groupId: null,
        createdAt: now,
        updatedAt: now,
      }

      const draftNodes: Record<NodeId, BoardNode> = {
        ...doc.nodes,
        [siblingId]: newSibling,
      }
      const layoutUpdates = computeMindmapLayoutUpdates(draftNodes, current.rootId, false)

      get().commitPatch(
        {
          nodes: {
            [siblingId]: layoutUpdates[siblingId] ?? newSibling,
            ...layoutUpdates,
          },
        },
        position === 'above'
          ? 'Geschwisterknoten oben einfügen'
          : 'Geschwisterknoten hinzufügen',
      )
      return siblingId
    },

    toggleMindmapCollapse: (nodeId) => {
      // Collapse/expand is strictly a local per-user view state (never synced to other users)
      useUIStore.getState().toggleMindmapCollapse(nodeId)
    },

    flipMindmapBranchSide: (nodeId) => {
      const doc = get().document
      const node = doc.nodes[nodeId]
      if (!node || node.type !== 'mindmap' || node.parentId !== node.rootId) return

      const nextSide: MindmapNode['side'] = node.side === 'left' ? 'right' : 'left'
      const now = Date.now()
      const descendants = getMindmapDescendants(doc.nodes, node.id)
      const targetIds = [node.id, ...descendants]

      const siblingsOnTargetSide = getMindmapChildren(doc.nodes, node.rootId).filter(
        (k) => k.id !== node.id && k.side === nextSide,
      )
      const nextOrder =
        siblingsOnTargetSide.length > 0
          ? Math.max(...siblingsOnTargetSide.map((k) => k.order)) + 1
          : 0

      const flippedNodes: Record<NodeId, MindmapNode> = {}
      for (const id of targetIds) {
        const curr = doc.nodes[id]
        if (curr && curr.type === 'mindmap') {
          flippedNodes[id] = {
            ...curr,
            side: nextSide,
            order: id === node.id ? nextOrder : curr.order,
            isManuallyPositioned: false,
            updatedAt: now,
          }
        }
      }

      const draftNodes: Record<NodeId, BoardNode> = {
        ...doc.nodes,
        ...flippedNodes,
      }
      const layoutUpdates = computeMindmapLayoutUpdates(draftNodes, node.rootId, false)
      get().commitPatch(
        { nodes: { ...flippedNodes, ...layoutUpdates } },
        nextSide === 'left' ? 'Ast nach links verschieben' : 'Ast nach rechts verschieben',
      )
    },

    reorderMindmapSibling: (nodeId, direction) => {
      const doc = get().document
      const node = doc.nodes[nodeId]
      if (!node || node.type !== 'mindmap' || !node.parentId) return

      const siblings = getMindmapChildren(doc.nodes, node.parentId).filter(
        (s) => s.side === node.side,
      )
      const idx = siblings.findIndex((s) => s.id === node.id)
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1
      if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return

      const reordered = [...siblings]
      const [moved] = reordered.splice(idx, 1)
      reordered.splice(swapIdx, 0, moved)

      const now = Date.now()
      const orderUpdates: Record<NodeId, MindmapNode> = {}
      reordered.forEach((sib, i) => {
        if (sib.order !== i) {
          orderUpdates[sib.id] = {
            ...sib,
            order: i,
            isManuallyPositioned: false,
            updatedAt: now,
          }
        }
      })
      if (Object.keys(orderUpdates).length === 0) return

      const draftNodes: Record<NodeId, BoardNode> = {
        ...doc.nodes,
        ...orderUpdates,
      }
      const layoutUpdates = computeMindmapLayoutUpdates(draftNodes, node.rootId, false)
      get().commitPatch(
        { nodes: { ...orderUpdates, ...layoutUpdates } },
        direction === 'up' ? 'Knoten nach oben' : 'Knoten nach unten',
      )
    },

    moveMindmapSiblingToIndex: (nodeId, targetIndex, beforeOverrides) => {
      const state = get()
      const baseNodes: Record<NodeId, BoardNode> = beforeOverrides
        ? { ...state.document.nodes, ...beforeOverrides }
        : state.document.nodes

      const node = baseNodes[nodeId]
      if (!node || node.type !== 'mindmap' || !node.parentId) return false

      const siblings = getMindmapChildren(baseNodes, node.parentId).filter(
        (s) => s.side === node.side,
      )
      const currentIdx = siblings.findIndex((s) => s.id === node.id)
      const clampedTarget = Math.max(0, Math.min(siblings.length - 1, targetIndex))
      if (currentIdx < 0 || currentIdx === clampedTarget) return false

      const reordered = [...siblings]
      const [moved] = reordered.splice(currentIdx, 1)
      reordered.splice(clampedTarget, 0, moved)

      const now = Date.now()
      const orderUpdates: Record<NodeId, MindmapNode> = {}
      reordered.forEach((sib, i) => {
        orderUpdates[sib.id] = {
          ...sib,
          order: i,
          isManuallyPositioned: false,
          updatedAt: now,
        }
      })

      // Also clear manual positioning on moved node's descendants so the branch reflows cleanly
      for (const descId of getMindmapDescendants(baseNodes, node.id)) {
        const desc = baseNodes[descId]
        if (desc && desc.type === 'mindmap' && desc.isManuallyPositioned) {
          orderUpdates[descId] = {
            ...desc,
            isManuallyPositioned: false,
            updatedAt: now,
          }
        }
      }

      const draftNodes: Record<NodeId, BoardNode> = {
        ...baseNodes,
        ...orderUpdates,
      }
      const layoutUpdates = computeMindmapLayoutUpdates(draftNodes, node.rootId, false)
      const combinedAfter: Record<NodeId, BoardNode> = {
        ...orderUpdates,
        ...layoutUpdates,
      }

      const undoNodes: Record<NodeId, BoardNode | null> = {}
      const redoNodes: Record<NodeId, BoardNode> = {}
      const touchedIds = new Set<NodeId>([
        ...Object.keys(combinedAfter),
        ...Object.keys(beforeOverrides ?? {}),
      ])
      for (const id of touchedIds) {
        const prev = baseNodes[id]
        const next = combinedAfter[id] ?? baseNodes[id]
        if (prev && next) {
          undoNodes[id] = prev
          redoNodes[id] = next
        }
      }

      const nextDoc: BoardDocument = {
        ...state.document,
        meta: { ...state.document.meta, updatedAt: now },
        nodes: { ...baseNodes, ...redoNodes },
      }

      set({
        document: nextDoc,
        past: [
          ...state.past.slice(-(MAX_HISTORY - 1)),
          {
            label: 'Reihenfolge ändern',
            undo: { nodes: undoNodes },
            redo: { nodes: redoNodes },
            timestamp: now,
          },
        ],
        future: [],
      })
      broadcastDocumentPatch({ nodes: redoNodes })
      triggerSave(nextDoc)
      return true
    },

    reparentMindmapNode: (nodeId, newParentId, preferredSide, beforeOverrides) => {
      const state = get()
      const baseNodes: Record<NodeId, BoardNode> = beforeOverrides
        ? { ...state.document.nodes, ...beforeOverrides }
        : state.document.nodes

      const node = baseNodes[nodeId]
      const targetParent = baseNodes[newParentId]
      if (
        !node ||
        node.type !== 'mindmap' ||
        !targetParent ||
        targetParent.type !== 'mindmap' ||
        nodeId === newParentId
      ) {
        return false
      }

      const descendants = getMindmapDescendants(baseNodes, nodeId)
      if (descendants.includes(newParentId)) {
        // Prevent cyclic parent-child hierarchy
        return false
      }

      const oldRootId = node.rootId
      const newRootId = targetParent.rootId
      const nextSide: MindmapNode['side'] =
        targetParent.parentId === null
          ? preferredSide ?? 'right'
          : targetParent.side

      if (node.parentId === newParentId && node.side === nextSide && !node.isManuallyPositioned) {
        return false
      }

      const targetSiblings = getMindmapChildren(baseNodes, newParentId).filter(
        (k) => k.id !== nodeId && k.side === nextSide,
      )
      const nextOrder =
        targetSiblings.length > 0
          ? Math.max(...targetSiblings.map((k) => k.order)) + 1
          : 0

      const branchColors: CardColor[] = ['sky', 'mint', 'sand', 'terracotta', 'lavender', 'rose']
      const nextColor: CardColor =
        node.parentId === null && node.color === 'default'
          ? targetParent.parentId === null
            ? branchColors[targetSiblings.length % branchColors.length]
            : targetParent.color
          : node.color

      const now = Date.now()
      const hasNotes = Boolean(node.notes?.trim())
      const structuralUpdates: Record<NodeId, MindmapNode> = {
        [nodeId]: {
          ...node,
          parentId: newParentId,
          rootId: newRootId,
          side: nextSide,
          order: nextOrder,
          color: nextColor,
          height: !hasNotes && node.parentId === null && node.height === 58 ? 46 : node.height,
          isManuallyPositioned: false,
          updatedAt: now,
        },
      }

      for (const descId of descendants) {
        const desc = baseNodes[descId]
        if (desc && desc.type === 'mindmap') {
          structuralUpdates[descId] = {
            ...desc,
            rootId: newRootId,
            side: nextSide,
            isManuallyPositioned: false,
            updatedAt: now,
          }
        }
      }

      // Ensure target parent is expanded locally so the moved node stays visible
      useUIStore.getState().expandMindmapNode(newParentId)

      const draftNodes: Record<NodeId, BoardNode> = {
        ...baseNodes,
        ...structuralUpdates,
      }

      const newTreeLayout = computeMindmapLayoutUpdates(draftNodes, newRootId, false)
      const combinedAfter: Record<NodeId, BoardNode> = {
        ...structuralUpdates,
        ...newTreeLayout,
      }

      if (oldRootId !== newRootId && oldRootId !== nodeId && draftNodes[oldRootId]) {
        const afterNewTree: Record<NodeId, BoardNode> = {
          ...draftNodes,
          ...newTreeLayout,
        }
        const oldTreeLayout = computeMindmapLayoutUpdates(afterNewTree, oldRootId, false)
        Object.assign(combinedAfter, oldTreeLayout)
      }

      const undoNodes: Record<NodeId, BoardNode | null> = {}
      const redoNodes: Record<NodeId, BoardNode> = {}
      const touchedIds = new Set<NodeId>([
        ...Object.keys(combinedAfter),
        ...Object.keys(beforeOverrides ?? {}),
      ])
      for (const id of touchedIds) {
        const prev = baseNodes[id]
        const next = combinedAfter[id] ?? baseNodes[id]
        if (prev && next) {
          undoNodes[id] = prev
          redoNodes[id] = next
        }
      }

      const nextDoc: BoardDocument = {
        ...state.document,
        meta: { ...state.document.meta, updatedAt: now },
        nodes: { ...baseNodes, ...redoNodes },
      }

      set({
        document: nextDoc,
        past: [
          ...state.past.slice(-(MAX_HISTORY - 1)),
          {
            label: 'Knoten neu zuordnen',
            undo: { nodes: undoNodes },
            redo: { nodes: redoNodes },
            timestamp: now,
          },
        ],
        future: [],
      })
      broadcastDocumentPatch({ nodes: redoNodes })
      triggerSave(nextDoc)
      return true
    },

    detachMindmapToRoot: (nodeId, targetPos, beforeOverrides) => {
      const state = get()
      const baseNodes: Record<NodeId, BoardNode> = beforeOverrides
        ? { ...state.document.nodes, ...beforeOverrides }
        : state.document.nodes

      const node = baseNodes[nodeId]
      if (!node || node.type !== 'mindmap' || node.parentId === null) {
        return false
      }

      const oldRootId = node.rootId
      const descendants = getMindmapDescendants(baseNodes, nodeId)
      const now = Date.now()
      const hasNotes = Boolean(node.notes?.trim())

      const nextX = targetPos ? Math.round(targetPos.x) : node.x
      const nextY = targetPos ? Math.round(targetPos.y) : node.y

      const promotedRoot: MindmapNode = {
        ...node,
        parentId: null,
        rootId: node.id,
        order: 0,
        side: 'right',
        isManuallyPositioned: false,
        x: nextX,
        y: nextY,
        width: Math.max(node.width, 190),
        height: hasNotes ? node.height : Math.max(node.height, 58),
        updatedAt: now,
      }

      const structuralUpdates: Record<NodeId, MindmapNode> = {
        [node.id]: promotedRoot,
      }

      for (const descId of descendants) {
        const desc = baseNodes[descId]
        if (desc && desc.type === 'mindmap') {
          structuralUpdates[descId] = {
            ...desc,
            rootId: node.id,
            side: 'right',
            isManuallyPositioned: false,
            updatedAt: now,
          }
        }
      }

      const draftNodes: Record<NodeId, BoardNode> = {
        ...baseNodes,
        ...structuralUpdates,
      }

      const newRootLayout = computeMindmapLayoutUpdates(draftNodes, node.id, false)
      const combinedAfter: Record<NodeId, BoardNode> = {
        ...structuralUpdates,
        ...newRootLayout,
      }

      if (oldRootId && oldRootId !== node.id && draftNodes[oldRootId]) {
        const afterNewRoot: Record<NodeId, BoardNode> = {
          ...draftNodes,
          ...newRootLayout,
        }
        const oldRootLayout = computeMindmapLayoutUpdates(afterNewRoot, oldRootId, false)
        Object.assign(combinedAfter, oldRootLayout)
      }

      const undoNodes: Record<NodeId, BoardNode | null> = {}
      const redoNodes: Record<NodeId, BoardNode> = {}
      const touchedIds = new Set<NodeId>([
        ...Object.keys(combinedAfter),
        ...Object.keys(beforeOverrides ?? {}),
      ])
      for (const id of touchedIds) {
        const prev = baseNodes[id]
        const next = combinedAfter[id] ?? baseNodes[id]
        if (prev && next) {
          undoNodes[id] = prev
          redoNodes[id] = next
        }
      }

      const nextDoc: BoardDocument = {
        ...state.document,
        meta: { ...state.document.meta, updatedAt: now },
        nodes: { ...baseNodes, ...redoNodes },
      }

      set({
        document: nextDoc,
        past: [
          ...state.past.slice(-(MAX_HISTORY - 1)),
          {
            label: 'Als neuen Hauptknoten lösen',
            undo: { nodes: undoNodes },
            redo: { nodes: redoNodes },
            timestamp: now,
          },
        ],
        future: [],
      })
      broadcastDocumentPatch({ nodes: redoNodes })
      triggerSave(nextDoc)
      return true
    },

    convertMindmapToCard: (nodeId) => {
      const doc = get().document
      const node = doc.nodes[nodeId]
      if (!node || node.type !== 'mindmap') return null

      const now = Date.now()
      const cardId = createId('card')
      const card: CardNode = {
        id: cardId,
        type: 'card',
        title: node.text,
        content: node.notes ?? '',
        color: node.color,
        x: node.x,
        y: node.y,
        width: Math.max(node.width, 300),
        height: Math.max(node.height, 180),
        zIndex: Math.max(node.zIndex, getMaxZIndex(doc.nodes) + 1),
        groupId: node.groupId,
        createdAt: now,
        updatedAt: now,
      }

      const patchNodes: Record<NodeId, BoardNode | null> = {
        [node.id]: null,
        [cardId]: card,
      }

      // Re-parent any direct children cleanly to the parent (or promote them to standalone roots)
      const directKids = getMindmapChildren(doc.nodes, node.id)
      for (const kid of directKids) {
        if (node.parentId) {
          patchNodes[kid.id] = {
            ...kid,
            parentId: node.parentId,
            isManuallyPositioned: false,
            updatedAt: now,
          }
        } else {
          // Converting root: promote each direct child into its own root and update descendants' rootId
          patchNodes[kid.id] = {
            ...kid,
            parentId: null,
            rootId: kid.id,
            updatedAt: now,
          }
          for (const descId of getMindmapDescendants(doc.nodes, kid.id)) {
            const desc = doc.nodes[descId]
            if (desc && desc.type === 'mindmap') {
              patchNodes[descId] = { ...desc, rootId: kid.id, updatedAt: now }
            }
          }
        }
      }

      // Remap any explicit edges connected to the mindmap node to point to the new card
      const patchEdges: Record<EdgeId, BoardEdge> = {}
      for (const edge of Object.values(doc.edges)) {
        if (edge.sourceNodeId === node.id || edge.targetNodeId === node.id) {
          patchEdges[edge.id] = {
            ...edge,
            sourceNodeId: edge.sourceNodeId === node.id ? cardId : edge.sourceNodeId,
            targetNodeId: edge.targetNodeId === node.id ? cardId : edge.targetNodeId,
            updatedAt: now,
          }
        }
      }

      // Reflow remaining mindmap if converting a non-root branch
      if (node.parentId) {
        const draftNodes: Record<NodeId, BoardNode> = { ...doc.nodes }
        delete draftNodes[node.id]
        for (const [k, v] of Object.entries(patchNodes)) {
          if (v) draftNodes[k] = v
        }
        const layoutUpdates = computeMindmapLayoutUpdates(draftNodes, node.rootId, false)
        Object.assign(patchNodes, layoutUpdates)
      }

      get().commitPatch(
        {
          nodes: patchNodes,
          ...(Object.keys(patchEdges).length > 0 ? { edges: patchEdges } : {}),
        },
        'Mindmap-Knoten in Karte umwandeln',
      )
      return cardId
    },

    relayoutMindmap: (rootId, resetManual = true) => {
      const doc = get().document
      const updates = computeMindmapLayoutUpdates(doc.nodes, rootId, resetManual)
      if (Object.keys(updates).length === 0) return
      get().commitPatch({ nodes: updates }, 'Mindmap neu anordnen')
    },

    addImageNode: (pos, asset, naturalWidth, naturalHeight) => {
      const doc = get().document
      const now = Date.now()
      const id = createId('image')
      const maxDim = 420
      const ratio = naturalWidth > 0 && naturalHeight > 0 ? naturalWidth / naturalHeight : 1.5
      let width = naturalWidth || 360
      let height = naturalHeight || 240
      if (width > maxDim || height > maxDim) {
        if (ratio >= 1) {
          width = maxDim
          height = Math.round(maxDim / ratio)
        } else {
          height = maxDim
          width = Math.round(maxDim * ratio)
        }
      }
      width = Math.max(120, width)
      height = Math.max(90, height)

      const imgNode: ImageNode = {
        id,
        type: 'image',
        assetId: asset.id,
        alt: asset.name,
        naturalWidth: naturalWidth || width,
        naturalHeight: naturalHeight || height,
        aspectRatioLocked: true,
        x: Math.round(pos.x - width / 2),
        y: Math.round(pos.y - height / 2),
        width,
        height,
        zIndex: getMaxZIndex(doc.nodes) + 1,
        groupId: null,
        createdAt: now,
        updatedAt: now,
      }

      get().commitPatch(
        {
          assets: { [asset.id]: asset },
          nodes: { [id]: imgNode },
        },
        'Bild einfügen',
      )
      return id
    },

    addPdfNode: (pos, asset, pageCount) => {
      const doc = get().document
      const now = Date.now()
      const id = createId('pdf')
      const width = 320
      const height = 430

      const pdfNode: PdfNode = {
        id,
        type: 'pdf',
        assetId: asset.id,
        title: asset.name.replace(/\.pdf$/i, ''),
        displayMode: 'thumbnail',
        pageCount: Math.max(1, pageCount),
        currentPage: 1,
        x: Math.round(pos.x - width / 2),
        y: Math.round(pos.y - height / 2),
        width,
        height,
        zIndex: getMaxZIndex(doc.nodes) + 1,
        groupId: null,
        createdAt: now,
        updatedAt: now,
      }

      get().commitPatch(
        {
          assets: { [asset.id]: asset },
          nodes: { [id]: pdfNode },
        },
        'PDF einfügen',
      )
      return id
    },

    addFileNode: (pos, asset) => {
      const doc = get().document
      const now = Date.now()
      const id = createId('file')
      const width = 286
      const height = 84

      const fileNode: FileNode = {
        id,
        type: 'file',
        assetId: asset.id,
        fileName: asset.name || 'Datei',
        mimeType: asset.mimeType || 'application/octet-stream',
        size: asset.size || 0,
        x: Math.round(pos.x - width / 2),
        y: Math.round(pos.y - height / 2),
        width,
        height,
        zIndex: getMaxZIndex(doc.nodes) + 1,
        groupId: null,
        createdAt: now,
        updatedAt: now,
      }

      get().commitPatch(
        {
          assets: { [asset.id]: asset },
          nodes: { [id]: fileNode },
        },
        'Datei ablegen',
      )
      return id
    },

    updateNode: (id, updater, label = 'Element bearbeiten') => {
      const doc = get().document
      const current = doc.nodes[id]
      if (!current) return
      const updated = { ...updater(current), updatedAt: Date.now() }

      if (
        current.type === 'mindmap' &&
        updated.type === 'mindmap' &&
        (updated.width !== current.width || updated.height !== current.height)
      ) {
        const draftNodes: Record<NodeId, BoardNode> = {
          ...doc.nodes,
          [id]: updated,
        }
        const layoutUpdates = computeMindmapLayoutUpdates(draftNodes, updated.rootId, false)
        get().commitPatch(
          {
            nodes: {
              [id]: layoutUpdates[id] ?? updated,
              ...layoutUpdates,
            },
          },
          label,
        )
        return
      }

      get().commitPatch({ nodes: { [id]: updated } }, label)
    },

    updateNodesColor: (ids, color) => {
      const doc = get().document
      const patchNodes: Record<NodeId, BoardNode> = {}
      const now = Date.now()
      for (const id of ids) {
        const node = doc.nodes[id]
        if (node && (node.type === 'card' || node.type === 'mindmap')) {
          patchNodes[id] = { ...node, color, updatedAt: now }
        }
      }
      if (Object.keys(patchNodes).length === 0) return
      get().commitPatch({ nodes: patchNodes }, 'Farbe ändern')
    },

    deleteElements: (nodeIds, edgeIds) => {
      const doc = get().document
      const toDeleteNodes = new Set<NodeId>(nodeIds)

      // Cascade delete mindmap descendants when a parent mindmap node is deleted
      for (const id of nodeIds) {
        const node = doc.nodes[id]
        if (node?.type === 'mindmap') {
          for (const descId of getMindmapDescendants(doc.nodes, id)) {
            toDeleteNodes.add(descId)
          }
        }
      }

      const toDeleteEdges = new Set<EdgeId>(edgeIds)
      for (const edge of Object.values(doc.edges)) {
        if (toDeleteNodes.has(edge.sourceNodeId) || toDeleteNodes.has(edge.targetNodeId)) {
          toDeleteEdges.add(edge.id)
        }
      }

      if (toDeleteNodes.size === 0 && toDeleteEdges.size === 0) return

      const nodePatch: Record<NodeId, BoardNode | null> = {}
      for (const id of toDeleteNodes) {
        if (doc.nodes[id]) nodePatch[id] = null
      }

      const edgePatch: Record<EdgeId, BoardEdge | null> = {}
      for (const id of toDeleteEdges) {
        if (doc.edges[id]) edgePatch[id] = null
      }

      get().commitPatch(
        {
          nodes: Object.keys(nodePatch).length > 0 ? nodePatch : undefined,
          edges: Object.keys(edgePatch).length > 0 ? edgePatch : undefined,
        },
        'Elemente löschen',
      )
    },

    bringToFront: (nodeIds) => {
      const doc = get().document
      let z = getMaxZIndex(doc.nodes)
      const patchNodes: Record<NodeId, BoardNode> = {}
      for (const id of nodeIds) {
        const n = doc.nodes[id]
        if (n) {
          z += 1
          patchNodes[id] = { ...n, zIndex: z }
        }
      }
      if (Object.keys(patchNodes).length > 0) {
        get().commitPatch({ nodes: patchNodes }, 'In den Vordergrund')
      }
    },

    sendToBack: (nodeIds) => {
      const doc = get().document
      let minZ = Infinity
      for (const n of Object.values(doc.nodes)) {
        if (n.zIndex < minZ) minZ = n.zIndex
      }
      if (!Number.isFinite(minZ)) minZ = 1
      const patchNodes: Record<NodeId, BoardNode> = {}
      for (const id of nodeIds) {
        const n = doc.nodes[id]
        if (n) {
          minZ -= 1
          patchNodes[id] = { ...n, zIndex: minZ }
        }
      }
      if (Object.keys(patchNodes).length > 0) {
        get().commitPatch({ nodes: patchNodes }, 'In den Hintergrund')
      }
    },

    addEdge: (sourceNodeId, targetNodeId, label = '') => {
      if (sourceNodeId === targetNodeId) return null
      const doc = get().document
      if (!doc.nodes[sourceNodeId] || !doc.nodes[targetNodeId]) return null

      // Avoid duplicate identical edges
      const existing = Object.values(doc.edges).find(
        (e) => e.sourceNodeId === sourceNodeId && e.targetNodeId === targetNodeId,
      )
      if (existing) return existing.id

      const now = Date.now()
      const id = createId('edge')
      const edge: BoardEdge = {
        id,
        sourceNodeId,
        targetNodeId,
        label,
        style: 'bezier',
        arrowStart: false,
        arrowEnd: true,
        color: 'default',
        dashed: false,
        createdAt: now,
        updatedAt: now,
      }
      get().commitPatch({ edges: { [id]: edge } }, 'Verbindung erstellen')
      return id
    },

    updateEdge: (id, partial, label = 'Verbindung bearbeiten') => {
      const doc = get().document
      const current = doc.edges[id]
      if (!current) return
      get().commitPatch(
        { edges: { [id]: { ...current, ...partial, updatedAt: Date.now() } } },
        label,
      )
    },

    groupNodes: (nodeIds) => {
      if (nodeIds.length < 2) return null
      const doc = get().document
      const validIds = nodeIds.filter((id) => Boolean(doc.nodes[id]))
      if (validIds.length < 2) return null

      const now = Date.now()
      const groupId = createId('grp')
      const group: BoardGroup = { id: groupId, createdAt: now }
      const patchNodes: Record<NodeId, BoardNode> = {}
      for (const id of validIds) {
        patchNodes[id] = { ...doc.nodes[id], groupId, updatedAt: now }
      }
      get().commitPatch(
        {
          groups: { [groupId]: group },
          nodes: patchNodes,
        },
        'Elemente gruppieren',
      )
      return groupId
    },

    ungroupNodes: (nodeIds) => {
      const doc = get().document
      const groupIdsToClear = new Set<GroupId>()
      for (const id of nodeIds) {
        const gid = doc.nodes[id]?.groupId
        if (gid) groupIdsToClear.add(gid)
      }
      if (groupIdsToClear.size === 0) return

      const now = Date.now()
      const patchNodes: Record<NodeId, BoardNode> = {}
      for (const node of Object.values(doc.nodes)) {
        if (node.groupId && groupIdsToClear.has(node.groupId)) {
          patchNodes[node.id] = { ...node, groupId: null, updatedAt: now }
        }
      }
      const patchGroups: Record<GroupId, BoardGroup | null> = {}
      for (const gid of groupIdsToClear) {
        patchGroups[gid] = null
      }

      get().commitPatch(
        {
          nodes: patchNodes,
          groups: patchGroups,
        },
        'Gruppierung aufheben',
      )
    },

    duplicateNodes: (nodeIds) => {
      const doc = get().document
      const selected = nodeIds
        .map((id) => doc.nodes[id])
        .filter((n): n is BoardNode => Boolean(n))
      if (selected.length === 0) return []

      const selectedSet = new Set(selected.map((n) => n.id))
      const edges = Object.values(doc.edges).filter(
        (e) => selectedSet.has(e.sourceNodeId) && selectedSet.has(e.targetNodeId),
      )

      return get().pasteElements(selected, edges, { x: 36, y: 36 })
    },

    pasteElements: (sourceNodes, sourceEdges, offset = { x: 40, y: 40 }) => {
      if (sourceNodes.length === 0) return []
      const doc = get().document
      const now = Date.now()
      let z = getMaxZIndex(doc.nodes)

      const idMap = new Map<NodeId, NodeId>()
      for (const node of sourceNodes) {
        idMap.set(node.id, createId(node.type))
      }

      const patchNodes: Record<NodeId, BoardNode> = {}
      const createdIds: NodeId[] = []

      for (const node of sourceNodes) {
        const newId = idMap.get(node.id)!
        z += 1
        createdIds.push(newId)
        if (node.type === 'mindmap') {
          const remappedParent = node.parentId ? (idMap.get(node.parentId) ?? null) : null
          const remappedRoot = idMap.get(node.rootId) ?? newId
          patchNodes[newId] = {
            ...node,
            id: newId,
            x: node.x + offset.x,
            y: node.y + offset.y,
            zIndex: z,
            groupId: null,
            rootId: remappedParent ? remappedRoot : newId,
            parentId: remappedParent,
            createdAt: now,
            updatedAt: now,
          }
        } else {
          patchNodes[newId] = {
            ...node,
            id: newId,
            x: node.x + offset.x,
            y: node.y + offset.y,
            zIndex: z,
            groupId: null,
            createdAt: now,
            updatedAt: now,
          }
        }
      }

      const patchEdges: Record<EdgeId, BoardEdge> = {}
      for (const edge of sourceEdges) {
        const s = idMap.get(edge.sourceNodeId)
        const t = idMap.get(edge.targetNodeId)
        if (s && t) {
          const edgeId = createId('edge')
          patchEdges[edgeId] = {
            ...edge,
            id: edgeId,
            sourceNodeId: s,
            targetNodeId: t,
            createdAt: now,
            updatedAt: now,
          }
        }
      }

      get().commitPatch(
        {
          nodes: patchNodes,
          edges: Object.keys(patchEdges).length > 0 ? patchEdges : undefined,
        },
        'Elemente einfügen',
      )
      return createdIds
    },

    saveTemplate: async (template) => {
      await saveCustomTemplate(template)
      const customTemplates = await loadCustomTemplates()
      set({ customTemplates })
    },

    removeCustomTemplate: async (id) => {
      await deleteCustomTemplate(id)
      const customTemplates = await loadCustomTemplates()
      set({ customTemplates })
    },

    refreshTemplates: async () => {
      const customTemplates = await loadCustomTemplates()
      set({ customTemplates })
    },

    insertTemplateAt: async (template, center) => {
      const doc = get().document
      const { nodes, edges, assets } = await instantiateTemplate(
        template,
        center,
        getMaxZIndex(doc.nodes),
      )

      const patchNodes: Record<NodeId, BoardNode> = {}
      for (const n of nodes) patchNodes[n.id] = n

      const patchEdges: Record<EdgeId, BoardEdge> = {}
      for (const e of edges) patchEdges[e.id] = e

      const patchAssets: Record<AssetId, BoardAssetMeta> = {}
      for (const a of assets) patchAssets[a.id] = a

      get().commitPatch(
        {
          nodes: patchNodes,
          edges: Object.keys(patchEdges).length > 0 ? patchEdges : undefined,
          assets: Object.keys(patchAssets).length > 0 ? patchAssets : undefined,
        },
        `Vorlage „${template.name}“ einfügen`,
      )

      return nodes.map((n) => n.id)
    },

    getAllTemplates: () => [...BUILT_IN_TEMPLATES, ...get().customTemplates],
  }
})
