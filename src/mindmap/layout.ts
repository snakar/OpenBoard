import type { BoardNode, MindmapNode, NodeId } from '../types/board'

const HORIZONTAL_GAP = 72
const VERTICAL_GAP = 20

export function isMindmapNode(node: BoardNode | undefined): node is MindmapNode {
  return Boolean(node && node.type === 'mindmap')
}

export function getMindmapChildren(
  nodes: Record<NodeId, BoardNode>,
  parentId: NodeId,
): MindmapNode[] {
  const children: MindmapNode[] = []
  for (const node of Object.values(nodes)) {
    if (node.type === 'mindmap' && node.parentId === parentId) {
      children.push(node)
    }
  }
  children.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
  return children
}

export function getMindmapDescendants(
  nodes: Record<NodeId, BoardNode>,
  nodeId: NodeId,
): NodeId[] {
  const result: NodeId[] = []
  const queue = getMindmapChildren(nodes, nodeId).map((c) => c.id)
  const visited = new Set<NodeId>([nodeId])

  while (queue.length > 0) {
    const id = queue.shift()!
    if (visited.has(id)) continue
    visited.add(id)
    result.push(id)
    for (const child of getMindmapChildren(nodes, id)) {
      if (!visited.has(child.id)) {
        queue.push(child.id)
      }
    }
  }

  return result
}

export function getHiddenMindmapNodeIds(
  nodes: Record<NodeId, BoardNode>,
  collapsedIds?: Readonly<Record<NodeId, true>>,
): Set<NodeId> {
  const hidden = new Set<NodeId>()
  if (!collapsedIds) return hidden
  for (const nodeId of Object.keys(collapsedIds)) {
    const node = nodes[nodeId]
    if (node && node.type === 'mindmap') {
      for (const descId of getMindmapDescendants(nodes, node.id)) {
        hidden.add(descId)
      }
    }
  }
  return hidden
}

export function getHiddenDescendantCount(
  nodes: Record<NodeId, BoardNode>,
  nodeId: NodeId,
  collapsedIds?: Readonly<Record<NodeId, true>>,
): number {
  const node = nodes[nodeId]
  if (!node || node.type !== 'mindmap' || !collapsedIds?.[nodeId]) return 0
  return getMindmapDescendants(nodes, nodeId).length
}

/**
 * Computes clean, collision-free horizontal tree positions for a mindmap root.
 * Preserves nodes marked with `isManuallyPositioned` unless `resetManual` is true.
 * Layout is computed over the full tree (independent of any user's local collapse state)
 * so collapsing a branch never shifts shared coordinates for other collaborators.
 */
export function computeMindmapLayoutUpdates(
  nodes: Record<NodeId, BoardNode>,
  rootId: NodeId,
  resetManual = false,
): Record<NodeId, MindmapNode> {
  const root = nodes[rootId]
  if (!isMindmapNode(root)) return {}

  const childrenMap = new Map<NodeId, MindmapNode[]>()
  for (const node of Object.values(nodes)) {
    if (node.type === 'mindmap' && node.rootId === rootId && node.parentId) {
      const list = childrenMap.get(node.parentId) ?? []
      list.push(node)
      childrenMap.set(node.parentId, list)
    }
  }
  for (const list of childrenMap.values()) {
    list.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
  }

  const heightCache = new Map<NodeId, number>()
  const visitedHeight = new Set<NodeId>()

  function getSubtreeHeight(id: NodeId): number {
    const cached = heightCache.get(id)
    if (cached !== undefined) return cached
    if (visitedHeight.has(id)) return 48
    visitedHeight.add(id)

    const node = nodes[id]
    if (!isMindmapNode(node)) return 48

    const kids = childrenMap.get(id) ?? []
    if (kids.length === 0) {
      heightCache.set(id, node.height)
      return node.height
    }

    let total = 0
    for (let i = 0; i < kids.length; i++) {
      total += getSubtreeHeight(kids[i].id)
      if (i > 0) total += VERTICAL_GAP
    }
    const result = Math.max(node.height, total)
    heightCache.set(id, result)
    return result
  }

  const updates: Record<NodeId, MindmapNode> = {}
  const now = Date.now()

  function placeChildren(parent: MindmapNode, side: 'right' | 'left', kids: MindmapNode[]) {
    if (kids.length === 0) return

    let totalHeight = 0
    for (let i = 0; i < kids.length; i++) {
      totalHeight += getSubtreeHeight(kids[i].id)
      if (i > 0) totalHeight += VERTICAL_GAP
    }

    const parentCenterY = parent.y + parent.height / 2
    let cursorY = parentCenterY - totalHeight / 2

    for (const child of kids) {
      const subH = getSubtreeHeight(child.id)
      const targetX =
        side === 'right'
          ? Math.round(parent.x + parent.width + HORIZONTAL_GAP)
          : Math.round(parent.x - HORIZONTAL_GAP - child.width)
      const targetY = Math.round(cursorY + subH / 2 - child.height / 2)

      let placedChild = child
      if (resetManual || !child.isManuallyPositioned) {
        if (
          child.x !== targetX ||
          child.y !== targetY ||
          (resetManual && child.isManuallyPositioned)
        ) {
          placedChild = {
            ...child,
            x: targetX,
            y: targetY,
            side,
            isManuallyPositioned: false,
            updatedAt: now,
          }
          updates[child.id] = placedChild
        }
      }

      const grandKids = childrenMap.get(child.id) ?? []
      placeChildren(placedChild, side, grandKids)
      cursorY += subH + VERTICAL_GAP
    }
  }

  const rootKids = childrenMap.get(rootId) ?? []
  const rightKids = rootKids.filter((k) => k.side !== 'left')
  const leftKids = rootKids.filter((k) => k.side === 'left')

  placeChildren(root, 'right', rightKids)
  placeChildren(root, 'left', leftKids)

  return updates
}
