import type {
  AssetId,
  BoardAssetMeta,
  BoardDocument,
  BoardEdge,
  BoardNode,
  BoardTemplate,
  EmbeddedAsset,
  NodeId,
  Point,
  TemplateScope,
} from '../types/board'
import type { AuthUser } from '../store/authStore'
import { getNodesBoundingBox } from '../canvas/geometry'
import {
  blobToDataUrl,
  dataUrlToBlob,
  loadAssetBlob,
  saveAssetBlob,
} from '../store/persistence'
import { createId } from '../utils/ids'
import { PDR_PLUS_TEMPLATE } from './pdrPlus'
import { LESSON_PLAN_TEMPLATE } from './lessonPlan'
import { LESSON_CHAPTER_MINDMAP_TEMPLATE } from './lessonChapterMindmap'

export const BUILT_IN_TEMPLATES: BoardTemplate[] = [
  { ...PDR_PLUS_TEMPLATE, scope: 'global', dsn: null },
  { ...LESSON_PLAN_TEMPLATE, scope: 'global', dsn: null },
  { ...LESSON_CHAPTER_MINDMAP_TEMPLATE, scope: 'global', dsn: null },
]

export function resolveTemplateScope(template: BoardTemplate): TemplateScope {
  if (template.isBuiltIn) return 'global'
  if (template.scope === 'global' || template.scope === 'dsn' || template.scope === 'private') {
    return template.scope
  }
  return 'private'
}

/**
 * Checks whether the current user is allowed to edit/update/delete a template.
 * Mirrors the exact Supabase Postgres RLS rules in 004_template_scopes_dsn.sql:
 * - Built-in standard templates are read-only
 * - Global templates: only Authentik group "authentik Admins" (isGlobalAdmin)
 * - Standort/DSN templates: "openboard-admin" with matching DSN, or Global Admin
 * - Private templates: only the template owner (or local offline mode)
 */
export function canManageTemplate(
  template: BoardTemplate,
  user: AuthUser | null,
  isCloudSession: boolean,
): boolean {
  if (template.isBuiltIn) return false
  if (!isCloudSession) return true
  if (!user) return false

  const scope = resolveTemplateScope(template)
  if (scope === 'global') {
    return user.isGlobalAdmin
  }
  if (scope === 'dsn') {
    if (user.isGlobalAdmin) return true
    return Boolean(
      user.isSiteAdmin && user.dsn && template.dsn && template.dsn === user.dsn,
    )
  }
  return !template.ownerId || template.ownerId === user.id
}

/**
 * Extracts a normalized BoardTemplate (coordinates starting at 0,0)
 * from a set of selected nodes (or the entire board), embedding any referenced assets.
 */
export async function createTemplateFromBoard(
  doc: BoardDocument,
  selectedNodeIds: NodeId[],
  info: {
    name: string
    description: string
    category: string
    scope?: TemplateScope
    dsn?: string | null
    ownerId?: string
    createdByName?: string
  },
): Promise<BoardTemplate> {
  const sourceNodes =
    selectedNodeIds.length > 0
      ? selectedNodeIds
          .map((id) => doc.nodes[id])
          .filter((n): n is BoardNode => Boolean(n))
      : Object.values(doc.nodes)

  if (sourceNodes.length === 0) {
    throw new Error('Keine Elemente zum Speichern als Vorlage vorhanden.')
  }

  const nodeIdSet = new Set(sourceNodes.map((n) => n.id))
  const bounds = getNodesBoundingBox(sourceNodes)!

  const normalizedNodes: BoardNode[] = sourceNodes.map((node) => ({
    ...node,
    x: Math.round(node.x - bounds.x),
    y: Math.round(node.y - bounds.y),
    groupId: null,
  }))

  const includedEdges: BoardEdge[] = Object.values(doc.edges)
    .filter((edge) => nodeIdSet.has(edge.sourceNodeId) && nodeIdSet.has(edge.targetNodeId))
    .map((edge) => ({ ...edge }))

  const embeddedAssets: EmbeddedAsset[] = []
  const seenAssets = new Set<AssetId>()
  for (const node of normalizedNodes) {
    if (
      (node.type === 'image' || node.type === 'pdf' || node.type === 'file') &&
      !seenAssets.has(node.assetId)
    ) {
      seenAssets.add(node.assetId)
      const meta = doc.assets[node.assetId]
      const blob = await loadAssetBlob(node.assetId)
      if (meta && blob) {
        const dataUrl = await blobToDataUrl(blob)
        embeddedAssets.push({ meta: { ...meta }, dataUrl })
      }
    }
  }

  const scope: TemplateScope = info.scope ?? 'private'
  const normalizedDsn = scope === 'dsn' ? (info.dsn?.trim() || null) : null
  const now = Date.now()

  return {
    id: createId('tpl'),
    name: info.name.trim() || 'Eigene Vorlage',
    description: info.description.trim(),
    category: info.category.trim() || 'Eigene Vorlagen',
    isBuiltIn: false,
    scope,
    dsn: normalizedDsn,
    ownerId: info.ownerId,
    createdByName: info.createdByName,
    nodes: normalizedNodes,
    edges: includedEdges,
    assets: embeddedAssets.length > 0 ? embeddedAssets : undefined,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Instantiates a template centered around `anchorCenter` with fresh IDs
 * for nodes, edges, mindmap parentId/rootId links, and embedded assets.
 */
export async function instantiateTemplate(
  template: BoardTemplate,
  anchorCenter: Point,
  baseZIndex: number,
): Promise<{
  nodes: BoardNode[]
  edges: BoardEdge[]
  assets: BoardAssetMeta[]
}> {
  const now = Date.now()
  const bounds = getNodesBoundingBox(template.nodes) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  }

  const offsetX = Math.round(anchorCenter.x - (bounds.x + bounds.width / 2))
  const offsetY = Math.round(anchorCenter.y - (bounds.y + bounds.height / 2))

  // Remap asset IDs and persist embedded blobs into IndexedDB
  const assetIdMap = new Map<AssetId, AssetId>()
  const createdAssets: BoardAssetMeta[] = []
  for (const embedded of template.assets ?? []) {
    const newAssetId = createId('asset')
    assetIdMap.set(embedded.meta.id, newAssetId)
    const blob = await dataUrlToBlob(embedded.dataUrl)
    await saveAssetBlob(newAssetId, blob, embedded.meta.name)
    createdAssets.push({ ...embedded.meta, id: newAssetId, createdAt: now })
  }

  // First pass: map all node IDs
  const nodeIdMap = new Map<NodeId, NodeId>()
  for (const node of template.nodes) {
    nodeIdMap.set(node.id, createId(node.type))
  }

  // Second pass: rebuild nodes with remapped IDs & shifted positions
  const createdNodes: BoardNode[] = template.nodes.map((node, index) => {
    const newId = nodeIdMap.get(node.id)!
    const base = {
      ...node,
      id: newId,
      x: node.x + offsetX,
      y: node.y + offsetY,
      zIndex: baseZIndex + index + 1,
      groupId: null,
      createdAt: now,
      updatedAt: now,
    }

    if (base.type === 'mindmap') {
      return {
        ...base,
        rootId: nodeIdMap.get(base.rootId) ?? newId,
        parentId: base.parentId ? (nodeIdMap.get(base.parentId) ?? null) : null,
      }
    }

    if (base.type === 'image' || base.type === 'pdf' || base.type === 'file') {
      return {
        ...base,
        assetId: assetIdMap.get(base.assetId) ?? base.assetId,
      }
    }

    return base
  })

  const createdEdges: BoardEdge[] = template.edges
    .filter(
      (edge) =>
        nodeIdMap.has(edge.sourceNodeId) && nodeIdMap.has(edge.targetNodeId),
    )
    .map((edge) => ({
      ...edge,
      id: createId('edge'),
      sourceNodeId: nodeIdMap.get(edge.sourceNodeId)!,
      targetNodeId: nodeIdMap.get(edge.targetNodeId)!,
      createdAt: now,
      updatedAt: now,
    }))

  return {
    nodes: createdNodes,
    edges: createdEdges,
    assets: createdAssets,
  }
}
