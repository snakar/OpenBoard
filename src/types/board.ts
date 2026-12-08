/**
 * OpenBoard Flat CRDT-Ready Data Model
 *
 * All persisted board entities live in flat Record maps (`nodes`, `edges`,
 * `assets`, `groups`) so they map 1:1 to `Y.Map` instances in a future Yjs
 * integration without changing UI or canvas components.
 */

export type NodeId = string
export type EdgeId = string
export type AssetId = string
export type GroupId = string
export type BoardId = string
export type TemplateId = string

export type CardColor =
  | 'default'
  | 'sand'
  | 'sky'
  | 'mint'
  | 'rose'
  | 'terracotta'
  | 'lavender'
  | 'slate'

export type NodeType = 'card' | 'mindmap' | 'image' | 'pdf' | 'file'

export interface BaseNode {
  id: NodeId
  type: NodeType
  x: number
  y: number
  width: number
  height: number
  zIndex: number
  groupId: GroupId | null
  createdAt: number
  updatedAt: number
}

export interface CardNode extends BaseNode {
  type: 'card'
  title: string
  content: string // Markdown (GFM checklists, headings, lists, bold/italic)
  color: CardColor
}

export type MindmapSide = 'right' | 'left'

export interface MindmapNode extends BaseNode {
  type: 'mindmap'
  text: string
  /** Optional rich multi-line Markdown notes (bullet lists, numbered lists, checklists) */
  notes?: string
  color: CardColor
  rootId: NodeId
  parentId: NodeId | null
  order: number
  collapsed: boolean
  side: MindmapSide
  isManuallyPositioned: boolean
}

export interface ImageNode extends BaseNode {
  type: 'image'
  assetId: AssetId
  alt: string
  naturalWidth: number
  naturalHeight: number
  aspectRatioLocked: boolean
}

export type PdfDisplayMode = 'inline' | 'thumbnail'

export interface PdfNode extends BaseNode {
  type: 'pdf'
  assetId: AssetId
  title: string
  displayMode: PdfDisplayMode
  pageCount: number
  currentPage: number
}

export interface FileNode extends BaseNode {
  type: 'file'
  assetId: AssetId
  fileName: string
  mimeType: string
  size: number
}

export type BoardNode = CardNode | MindmapNode | ImageNode | PdfNode | FileNode

export type EdgeStyle = 'bezier' | 'straight'

export interface BoardEdge {
  id: EdgeId
  sourceNodeId: NodeId
  targetNodeId: NodeId
  label: string
  style: EdgeStyle
  arrowStart: boolean
  arrowEnd: boolean
  color: CardColor
  dashed: boolean
  createdAt: number
  updatedAt: number
}

/**
 * Lightweight metadata persisted inside the board document (Yjs-safe).
 * Binary payloads (Blobs) live separately in IndexedDB's `assets` store.
 */
export interface BoardAssetMeta {
  id: AssetId
  name: string
  mimeType: string
  size: number
  width?: number
  height?: number
  pageCount?: number
  createdAt: number
}

export interface BoardGroup {
  id: GroupId
  label?: string
  createdAt: number
}

export interface BoardMeta {
  id: BoardId
  title: string
  ownerId?: string
  isShared?: boolean
  createdAt: number
  updatedAt: number
}

export interface BoardDocument {
  schemaVersion: 1
  meta: BoardMeta
  nodes: Record<NodeId, BoardNode>
  edges: Record<EdgeId, BoardEdge>
  assets: Record<AssetId, BoardAssetMeta>
  groups: Record<GroupId, BoardGroup>
}

export interface BoardSummary {
  id: BoardId
  title: string
  nodeCount: number
  ownerId?: string
  isShared?: boolean
  createdAt: number
  updatedAt: number
}

export interface RemoteCollaborator {
  clientId: string
  userId: string
  name: string
  color: string
  cursor: Point | null
  selectedNodeIds: NodeId[]
  lastSeen: number
}

export type ShareAccessLevel = 'view' | 'edit'

export interface BoardShareLink {
  id: string
  token: string
  boardId: BoardId
  boardTitle?: string
  ownerId: string
  label: string
  accessLevel: ShareAccessLevel
  requireAuth: boolean
  expiresAt: number | null // null = unbegrenzt gültig
  createdAt: number
  lastAccessedAt: number | null
}

export type TemplateScope = 'global' | 'dsn' | 'private'

export interface SharedTemplateSummary {
  id: TemplateId
  name: string
  category: string
  description: string
  scope: TemplateScope
  dsn: string | null
  isShared: boolean
  nodeCount: number
  createdAt: number
}

export interface ActiveShareSession {
  token: string
  boardId: BoardId
  label: string
  accessLevel: ShareAccessLevel
  requireAuth: boolean
  expiresAt: number | null
}

export interface EmbeddedAsset {
  meta: BoardAssetMeta
  dataUrl: string
}

export interface BoardTemplate {
  id: TemplateId
  name: string
  description: string
  category: string
  isBuiltIn: boolean
  scope?: TemplateScope
  dsn?: string | null
  ownerId?: string
  createdByName?: string
  nodes: BoardNode[]
  edges: BoardEdge[]
  assets?: EmbeddedAsset[]
  createdAt: number
  updatedAt?: number
}

export interface BoardExportBundle {
  format: 'openboard-export'
  schemaVersion: 1
  exportedAt: number
  document: BoardDocument
  embeddedAssets: Record<AssetId, string> // assetId -> dataURL
}

/** Ephemeral UI & Viewport state (future Yjs Awareness) */
export type ToolType = 'select' | 'pan' | 'card' | 'mindmap' | 'connect'

export type ThemeMode = 'light' | 'dark'

export interface ViewportState {
  x: number
  y: number
  zoom: number
}

export interface Point {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface ClipboardData {
  nodes: BoardNode[]
  edges: BoardEdge[]
}

export interface PdfModalState {
  nodeId: NodeId
  assetId: AssetId
  title: string
  initialPage: number
}

/** Atomic document patch for invertible Undo/Redo (mirrors future Y.Transaction) */
export interface DocumentPatch {
  nodes?: Record<NodeId, BoardNode | null>
  edges?: Record<EdgeId, BoardEdge | null>
  assets?: Record<AssetId, BoardAssetMeta | null>
  groups?: Record<GroupId, BoardGroup | null>
  title?: string
}

export interface HistoryEntry {
  label: string
  undo: DocumentPatch
  redo: DocumentPatch
  timestamp: number
}
