import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { UploadCloud } from 'lucide-react'
import type {
  BoardNode,
  GroupId,
  MindmapNode,
  MindmapSide,
  NodeId,
  Point,
  Rect,
  ViewportState,
} from '../types/board'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import {
  clampZoom,
  getNodesBoundingBox,
  normalizeRect,
  rectsIntersect,
  screenToWorld,
  snapValue,
} from './geometry'
import {
  getHiddenMindmapNodeIds,
  getMindmapChildren,
  getMindmapDescendants,
} from '../mindmap/layout'
import { EdgeLayer, type DraftConnection } from './EdgeLayer'
import { NodeFrame, type NodeRemotePeerBadge, type ResizeHandle } from './NodeFrame'
import { MiniMap } from './MiniMap'
import { RemoteCursors } from './RemoteCursors'
import { importMediaFiles } from '../utils/fileImport'
import { downloadAssetFile } from '../utils/fileMeta'
import { updateLocalPresence, useRealtimeStore } from '../services/realtimeService'

interface MindmapDragFeedback {
  draggedId: NodeId
  mode: 'reparent' | 'reorder' | 'detach'
  targetId: NodeId | null
  targetSide: MindmapSide
  reorderIndex?: number
  reorderLine?: { x: number; y: number; width: number }
}

function isSameMindmapDragFeedback(
  a: MindmapDragFeedback | null,
  b: MindmapDragFeedback | null,
): boolean {
  return (
    a?.draggedId === b?.draggedId &&
    a?.mode === b?.mode &&
    a?.targetId === b?.targetId &&
    a?.targetSide === b?.targetSide &&
    a?.reorderIndex === b?.reorderIndex &&
    a?.reorderLine?.y === b?.reorderLine?.y
  )
}

function pointToRectDistance(px: number, py: number, rect: Rect): number {
  const dx = Math.max(rect.x - px, 0, px - (rect.x + rect.width))
  const dy = Math.max(rect.y - py, 0, py - (rect.y + rect.height))
  return Math.hypot(dx, dy)
}

function computeMindmapDragFeedback(
  draggedOrig: MindmapNode,
  movedRect: Rect,
  pointerWorld: Point,
  excludedIds: Set<NodeId>,
  allNodes: Record<NodeId, BoardNode>,
  hiddenIds: Set<NodeId>,
  altKey: boolean,
): MindmapDragFeedback | null {
  // 1. Reparenting: require pointerWorld inside a tighter inset core rect of the target node
  let bestTarget: MindmapNode | null = null
  let bestDist = Infinity

  for (const candidate of Object.values(allNodes)) {
    if (
      candidate.type !== 'mindmap' ||
      excludedIds.has(candidate.id) ||
      hiddenIds.has(candidate.id)
    ) {
      continue
    }
    const insetX = Math.min(10, candidate.width * 0.08)
    const insetY = Math.min(10, candidate.height * 0.22)
    const coreLeft = candidate.x + insetX
    const coreRight = candidate.x + candidate.width - insetX
    const coreTop = candidate.y + insetY
    const coreBottom = candidate.y + candidate.height - insetY

    if (
      pointerWorld.x >= coreLeft &&
      pointerWorld.x <= coreRight &&
      pointerWorld.y >= coreTop &&
      pointerWorld.y <= coreBottom
    ) {
      const candCx = candidate.x + candidate.width / 2
      const candCy = candidate.y + candidate.height / 2
      const dist = Math.hypot(pointerWorld.x - candCx, pointerWorld.y - candCy)
      if (dist < bestDist) {
        bestDist = dist
        bestTarget = candidate
      }
    }
  }

  if (bestTarget) {
    const targetCx = bestTarget.x + bestTarget.width / 2
    const targetSide: MindmapSide =
      bestTarget.parentId === null
        ? pointerWorld.x < targetCx
          ? 'left'
          : 'right'
        : bestTarget.side
    if (bestTarget.id === draggedOrig.parentId && targetSide === draggedOrig.side) {
      return null
    }
    return {
      draggedId: draggedOrig.id,
      mode: 'reparent',
      targetId: bestTarget.id,
      targetSide,
    }
  }

  // 2. Sibling drag-to-reorder within the same parent & side column
  if (draggedOrig.parentId !== null && !altKey) {
    const siblings = getMindmapChildren(allNodes, draggedOrig.parentId).filter(
      (s) => s.side === draggedOrig.side && !hiddenIds.has(s.id),
    )
    if (siblings.length >= 2) {
      let minX = Infinity
      let maxX = -Infinity
      let minY = Infinity
      let maxY = -Infinity
      for (const s of siblings) {
        minX = Math.min(minX, s.x)
        maxX = Math.max(maxX, s.x + s.width)
        minY = Math.min(minY, s.y)
        maxY = Math.max(maxY, s.y + s.height)
      }

      const inSiblingBand =
        pointerWorld.x >= minX - 80 &&
        pointerWorld.x <= maxX + 80 &&
        pointerWorld.y >= minY - 60 &&
        pointerWorld.y <= maxY + 60

      if (inSiblingBand) {
        const currentIdx = siblings.findIndex((s) => s.id === draggedOrig.id)
        const others = siblings.filter((s) => s.id !== draggedOrig.id)
        let targetIndex = 0
        for (const s of others) {
          if (s.y + s.height / 2 < pointerWorld.y) {
            targetIndex += 1
          }
        }
        if (targetIndex !== currentIdx) {
          let lineY: number
          if (targetIndex === 0) {
            lineY = others[0].y - 9
          } else if (targetIndex >= others.length) {
            const last = others[others.length - 1]
            lineY = last.y + last.height + 9
          } else {
            const prev = others[targetIndex - 1]
            const next = others[targetIndex]
            lineY = (prev.y + prev.height + next.y) / 2
          }
          return {
            draggedId: draggedOrig.id,
            mode: 'reorder',
            targetId: null,
            targetSide: draggedOrig.side,
            reorderIndex: targetIndex,
            reorderLine: {
              x: minX,
              y: Math.round(lineY),
              width: Math.max(168, maxX - minX),
            },
          }
        }
        // Stay neutral while hovering at the current slot inside the sibling column
        return null
      }
    }

    // 3. Detach to new root: only when dragged clearly outside the entire remaining tree
    const remainingTreeNodes = Object.values(allNodes).filter(
      (n) =>
        n.type === 'mindmap' &&
        n.rootId === draggedOrig.rootId &&
        !excludedIds.has(n.id) &&
        !hiddenIds.has(n.id),
    )
    const treeBox = getNodesBoundingBox(remainingTreeNodes)
    const distFromStart = Math.hypot(
      movedRect.x - draggedOrig.x,
      movedRect.y - draggedOrig.y,
    )
    const distFromTree = treeBox
      ? pointToRectDistance(pointerWorld.x, pointerWorld.y, treeBox)
      : Infinity

    if (distFromTree > 150 && distFromStart > 160) {
      return {
        draggedId: draggedOrig.id,
        mode: 'detach',
        targetId: null,
        targetSide: 'right',
      }
    }
  }

  return null
}

interface InfiniteCanvasProps {
  canvasContainerRef: React.RefObject<HTMLDivElement | null>
}

export function InfiniteCanvas({ canvasContainerRef }: InfiniteCanvasProps) {
  const doc = useBoardStore((s) => s.document)
  const addCard = useBoardStore((s) => s.addCard)
  const addMindmapRoot = useBoardStore((s) => s.addMindmapRoot)
  const addEdge = useBoardStore((s) => s.addEdge)
  const previewNodeUpdates = useBoardStore((s) => s.previewNodeUpdates)
  const commitNodeTransaction = useBoardStore((s) => s.commitNodeTransaction)
  const reparentMindmapNode = useBoardStore((s) => s.reparentMindmapNode)
  const moveMindmapSiblingToIndex = useBoardStore((s) => s.moveMindmapSiblingToIndex)
  const detachMindmapToRoot = useBoardStore((s) => s.detachMindmapToRoot)

  const viewport = useUIStore((s) => s.viewport)
  const setViewport = useUIStore((s) => s.setViewport)
  const panBy = useUIStore((s) => s.panBy)
  const activeTool = useUIStore((s) => s.activeTool)
  const setActiveTool = useUIStore((s) => s.setActiveTool)
  const selectedNodeIds = useUIStore((s) => s.selectedNodeIds)
  const selectedEdgeIds = useUIStore((s) => s.selectedEdgeIds)
  const selectNodes = useUIStore((s) => s.selectNodes)
  const clearSelection = useUIStore((s) => s.clearSelection)
  const editingNodeId = useUIStore((s) => s.editingNodeId)
  const editingEdgeId = useUIStore((s) => s.editingEdgeId)
  const setEditingNodeId = useUIStore((s) => s.setEditingNodeId)
  const collapsedMindmapIds = useUIStore((s) => s.collapsedMindmapIds)
  const searchHighlightNodeId = useUIStore((s) => s.searchHighlightNodeId)
  const openPdfModal = useUIStore((s) => s.openPdfModal)
  const gridEnabled = useUIStore((s) => s.gridEnabled)
  const snapToGrid = useUIStore((s) => s.snapToGrid)
  const gridSize = useUIStore((s) => s.gridSize)
  const showMiniMap = useUIStore((s) => s.showMiniMap)
  const theme = useUIStore((s) => s.theme)
  const readOnlyMode = useUIStore((s) => s.readOnlyMode)
  const showToast = useUIStore((s) => s.showToast)

  const peerActivities = useRealtimeStore((s) => s.peerActivities)

  const [spacePressed, setSpacePressed] = useState(false)
  const [marquee, setMarquee] = useState<Rect | null>(null)
  const [draftConnection, setDraftConnection] = useState<DraftConnection | null>(null)
  const [connectHoverNodeId, setConnectHoverNodeId] = useState<NodeId | null>(null)
  const [mindmapDragFeedback, setMindmapDragFeedback] = useState<MindmapDragFeedback | null>(null)
  const [isFileDragOver, setIsFileDragOver] = useState(false)
  const [canvasSize, setCanvasSize] = useState({ width: 1200, height: 800 })

  const connectHoverRef = useRef<NodeId | null>(null)
  const mindmapDragFeedbackRef = useRef<MindmapDragFeedback | null>(null)
  const handleConnectHoverChange = useCallback((nodeId: NodeId | null) => {
    connectHoverRef.current = nodeId
    setConnectHoverNodeId(nodeId)
  }, [])

  // Track container dimensions for viewport culling & MiniMap
  useEffect(() => {
    const el = canvasContainerRef.current
    if (!el) return
    const updateSize = () => {
      setCanvasSize({ width: el.clientWidth, height: el.clientHeight })
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [canvasContainerRef])

  // Spacebar temporary pan mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA') return
        setSpacePressed(true)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false)
    }
    const onBlur = () => setSpacePressed(false)

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // Cancel Follow Mode whenever the local user manually moves or zooms the canvas
  const cancelFollowMode = useCallback(() => {
    const ui = useUIStore.getState()
    if (ui.followingClientId) {
      ui.setFollowingClientId(null)
    }
  }, [])

  // Non-passive wheel listener for smooth zoom-to-cursor & 2-finger trackpad pan
  useEffect(() => {
    const el = canvasContainerRef.current
    if (!el) return

    const onWheel = (e: WheelEvent) => {
      const state = useUIStore.getState()

      // Let native scrolling happen inside scrollable cards, editors, mindmap notes, and inline PDFs
      // (React's onWheel runs at #root, after this native listener, so we must check here.)
      if (!e.ctrlKey && !e.metaKey) {
        const rawTarget = e.target as Node | null
        let curr: HTMLElement | null =
          rawTarget instanceof HTMLElement ? rawTarget : (rawTarget?.parentElement ?? null)

        while (curr && curr !== el) {
          const style = window.getComputedStyle(curr)
          const overflowY = style.overflowY
          const overflowX = style.overflowX
          const hasScrollY =
            (overflowY === 'auto' || overflowY === 'scroll') &&
            curr.scrollHeight > curr.clientHeight + 1
          const hasScrollX =
            (overflowX === 'auto' || overflowX === 'scroll') &&
            curr.scrollWidth > curr.clientWidth + 1

          if (hasScrollY || hasScrollX) {
            const canScrollDown =
              e.deltaY > 0 && curr.scrollTop + curr.clientHeight < curr.scrollHeight - 1
            const canScrollUp = e.deltaY < 0 && curr.scrollTop > 1
            const canScrollRight =
              e.deltaX > 0 && curr.scrollLeft + curr.clientWidth < curr.scrollWidth - 1
            const canScrollLeft = e.deltaX < 0 && curr.scrollLeft > 1
            const isInsideEditingNode = Boolean(
              state.editingNodeId && curr.closest(`[data-node-id="${state.editingNodeId}"]`),
            )

            if (
              (hasScrollY && (canScrollDown || canScrollUp)) ||
              (hasScrollX && (canScrollRight || canScrollLeft)) ||
              isInsideEditingNode
            ) {
              return
            }
          }
          curr = curr.parentElement
        }
      }

      e.preventDefault()
      const rect = el.getBoundingClientRect()
      if (state.followingClientId) state.setFollowingClientId(null)

      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.0028)
        const nextZoom = state.viewport.zoom * factor
        state.zoomAt(nextZoom, e.clientX - rect.left, e.clientY - rect.top)
      } else {
        // Trackpad pan or mouse wheel scroll
        state.panBy(-e.deltaX, -e.deltaY)
      }
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [canvasContainerRef])

  const hiddenMindmapIds = useMemo(
    () => getHiddenMindmapNodeIds(doc.nodes, collapsedMindmapIds),
    [doc.nodes, collapsedMindmapIds],
  )

  const selectedNodeSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds])

  // Map remote collaborators' selected / actively edited nodes for live focus rings & name badges
  const remotePeerByNodeId = useMemo(() => {
    const map: Record<NodeId, NodeRemotePeerBadge> = {}
    const activities = Object.values(peerActivities)
    for (const act of activities) {
      for (const nid of act.selectedNodeIds) {
        if (!map[nid]) {
          map[nid] = { name: act.name, color: act.color, isEditing: false }
        }
      }
    }
    // Active editing always takes visual precedence over passive selection
    for (const act of activities) {
      if (act.editingNodeId) {
        map[act.editingNodeId] = {
          name: act.name,
          color: act.color,
          isEditing: true,
        }
      }
    }
    return map
  }, [peerActivities])

  // Viewport culling with generous buffer for crisp pan performance
  const allVisibleNodes = useMemo(
    () => Object.values(doc.nodes).filter((n) => !hiddenMindmapIds.has(n.id)),
    [doc.nodes, hiddenMindmapIds],
  )

  const culledNodes = useMemo(() => {
    const buffer = 360 / viewport.zoom
    const vpRect: Rect = {
      x: -viewport.x / viewport.zoom - buffer,
      y: -viewport.y / viewport.zoom - buffer,
      width: canvasSize.width / viewport.zoom + buffer * 2,
      height: canvasSize.height / viewport.zoom + buffer * 2,
    }
    return allVisibleNodes.filter(
      (n) =>
        selectedNodeSet.has(n.id) ||
        editingNodeId === n.id ||
        searchHighlightNodeId === n.id ||
        rectsIntersect(n, vpRect),
    )
  }, [
    allVisibleNodes,
    viewport,
    canvasSize,
    selectedNodeSet,
    editingNodeId,
    searchHighlightNodeId,
  ])

  // Visual group frames around grouped nodes
  const groupBoxes = useMemo(() => {
    const grouped = new Map<GroupId, BoardNode[]>()
    for (const node of allVisibleNodes) {
      if (node.groupId) {
        const list = grouped.get(node.groupId) ?? []
        list.push(node)
        grouped.set(node.groupId, list)
      }
    }
    const boxes: Array<{ id: GroupId; rect: Rect; selected: boolean }> = []
    for (const [gid, members] of grouped.entries()) {
      if (members.length < 2) continue
      const bounds = getNodesBoundingBox(members)
      if (!bounds) continue
      boxes.push({
        id: gid,
        rect: {
          x: bounds.x - 14,
          y: bounds.y - 14,
          width: bounds.width + 28,
          height: bounds.height + 28,
        },
        selected: members.some((m) => selectedNodeSet.has(m.id)),
      })
    }
    return boxes
  }, [allVisibleNodes, selectedNodeSet])

  const startPanning = useCallback(
    (startX: number, startY: number) => {
      cancelFollowMode()
      let lastX = startX
      let lastY = startY
      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - lastX
        const dy = ev.clientY - lastY
        lastX = ev.clientX
        lastY = ev.clientY
        panBy(dx, dy)
      }
      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [cancelFollowMode, panBy],
  )

  const handleStartConnect = useCallback(
    (e: React.MouseEvent, sourceId: NodeId) => {
      const container = canvasContainerRef.current
      if (!container) return
      const rect = container.getBoundingClientRect()
      const vp = useUIStore.getState().viewport
      const startWorld = screenToWorld(e.clientX, e.clientY, vp, rect)
      setDraftConnection({ sourceNodeId: sourceId, targetPoint: startWorld })

      const onMove = (ev: MouseEvent) => {
        const currentVp = useUIStore.getState().viewport
        const pt = screenToWorld(ev.clientX, ev.clientY, currentVp, rect)
        setDraftConnection({ sourceNodeId: sourceId, targetPoint: pt })
      }

      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        const targetId = connectHoverRef.current
        setDraftConnection(null)
        if (targetId && targetId !== sourceId) {
          const edgeId = addEdge(sourceId, targetId)
          if (edgeId) {
            useUIStore.getState().selectEdges([edgeId])
            showToast('Verbindung erstellt – Doppelklick zum Beschriften', 'success')
          }
          if (useUIStore.getState().activeTool === 'connect') {
            setActiveTool('select')
          }
        }
      }

      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [addEdge, canvasContainerRef, setActiveTool, showToast],
  )

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const container = canvasContainerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()

    // Middle mouse button, Pan tool, Spacebar, or Read-Only mode -> pan canvas freely
    if (e.button === 1 || activeTool === 'pan' || spacePressed || readOnlyMode) {
      e.preventDefault()
      startPanning(e.clientX, e.clientY)
      return
    }

    if (e.button !== 0) return

    const worldPt = screenToWorld(e.clientX, e.clientY, viewport, rect)
    const snappedPt: Point = {
      x: snapValue(worldPt.x, gridSize, snapToGrid),
      y: snapValue(worldPt.y, gridSize, snapToGrid),
    }

    // Create Card tool
    if (activeTool === 'card') {
      const id = addCard(snappedPt)
      selectNodes([id])
      setEditingNodeId(id)
      setActiveTool('select')
      return
    }

    // Create Mindmap root tool
    if (activeTool === 'mindmap') {
      const id = addMindmapRoot(snappedPt)
      selectNodes([id])
      setEditingNodeId(id)
      setActiveTool('select')
      return
    }

    // Empty canvas click -> clear selection & start Marquee selection box
    if (!e.shiftKey) {
      clearSelection()
    }

    const startWorld = worldPt
    const onMove = (ev: MouseEvent) => {
      const currWorld = screenToWorld(
        ev.clientX,
        ev.clientY,
        useUIStore.getState().viewport,
        rect,
      )
      const box = normalizeRect(startWorld, currWorld)
      if (box.width > 4 || box.height > 4) {
        setMarquee(box)
        const currentNodes = useBoardStore.getState().document.nodes
        const hidden = getHiddenMindmapNodeIds(currentNodes)
        const hits: NodeId[] = []
        for (const n of Object.values(currentNodes)) {
          if (!hidden.has(n.id) && rectsIntersect(n, box)) {
            hits.push(n.id)
          }
        }
        selectNodes(hits, ev.shiftKey)
      }
    }

    const onUp = () => {
      setMarquee(null)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleNodeMouseDown = useCallback(
    (e: React.MouseEvent, node: BoardNode) => {
      if (e.button === 1 || activeTool === 'pan' || spacePressed || readOnlyMode) {
        return
      }
      e.stopPropagation()

      if (editingNodeId === node.id) {
        return
      }

      if (activeTool === 'connect') {
        handleStartConnect(e, node.id)
        return
      }

      if (e.button !== 0) return

      // Close previous editing state when clicking another node
      if (editingNodeId && editingNodeId !== node.id) {
        setEditingNodeId(null)
      }

      const currentNodes = useBoardStore.getState().document.nodes
      const currentSelected = useUIStore.getState().selectedNodeIds

      // Expand selection to include group members (unless Alt-clicking a single member)
      let clickedIds: NodeId[] = [node.id]
      if (node.groupId && !e.altKey) {
        clickedIds = Object.values(currentNodes)
          .filter((n) => n.groupId === node.groupId)
          .map((n) => n.id)
      }

      let dragSelection: NodeId[]
      if (e.shiftKey) {
        const nextSet = new Set(currentSelected)
        const allPresent = clickedIds.every((id) => nextSet.has(id))
        if (allPresent) {
          for (const id of clickedIds) nextSet.delete(id)
        } else {
          for (const id of clickedIds) nextSet.add(id)
        }
        dragSelection = Array.from(nextSet)
        selectNodes(dragSelection)
      } else if (currentSelected.includes(node.id)) {
        dragSelection = currentSelected
      } else {
        dragSelection = clickedIds
        selectNodes(dragSelection)
      }

      // Include descendants for dragged mindmap roots, collapsed branches, or single-dragged mindmap branches
      const localCollapsed = useUIStore.getState().collapsedMindmapIds
      const isSingleMindmapDrag = dragSelection.length === 1 && node.type === 'mindmap'
      const idsToMove = new Set<NodeId>(dragSelection)
      for (const id of dragSelection) {
        const n = currentNodes[id]
        if (
          n?.type === 'mindmap' &&
          (isSingleMindmapDrag || n.parentId === null || Boolean(localCollapsed[n.id]))
        ) {
          for (const descId of getMindmapDescendants(currentNodes, id)) {
            idsToMove.add(descId)
          }
        }
      }

      const hiddenForDrop = getHiddenMindmapNodeIds(currentNodes, localCollapsed)
      const startClientX = e.clientX
      const startClientY = e.clientY
      const beforeSnapshot: Record<NodeId, BoardNode> = {}
      for (const id of idsToMove) {
        if (currentNodes[id]) beforeSnapshot[id] = currentNodes[id]
      }

      let latestUpdates: Record<NodeId, BoardNode> | null = null
      let didMove = false

      const setFeedback = (next: MindmapDragFeedback | null) => {
        if (isSameMindmapDragFeedback(mindmapDragFeedbackRef.current, next)) {
          return
        }
        mindmapDragFeedbackRef.current = next
        setMindmapDragFeedback(next)
      }

      const onMove = (ev: MouseEvent) => {
        const dist = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY)
        if (!didMove && dist < 3) return
        didMove = true

        const ui = useUIStore.getState()
        const rawDx = (ev.clientX - startClientX) / ui.viewport.zoom
        const rawDy = (ev.clientY - startClientY) / ui.viewport.zoom

        const anchorBefore = beforeSnapshot[node.id]
        let dx = rawDx
        let dy = rawDy
        if (ui.snapToGrid && anchorBefore && !ev.altKey) {
          const snappedX = snapValue(anchorBefore.x + rawDx, ui.gridSize, true)
          const snappedY = snapValue(anchorBefore.y + rawDy, ui.gridSize, true)
          dx = snappedX - anchorBefore.x
          dy = snappedY - anchorBefore.y
        }

        const updates: Record<NodeId, BoardNode> = {}
        const now = Date.now()
        for (const [id, orig] of Object.entries(beforeSnapshot)) {
          const moved: BoardNode = {
            ...orig,
            x: Math.round(orig.x + dx),
            y: Math.round(orig.y + dy),
            updatedAt: now,
          }
          // Mark individually moved non-root mindmap node as manually positioned
          if (
            moved.type === 'mindmap' &&
            moved.parentId !== null &&
            dragSelection.includes(id) &&
            !dragSelection.includes(moved.rootId)
          ) {
            moved.isManuallyPositioned = true
          }
          updates[id] = moved
        }

        latestUpdates = updates
        previewNodeUpdates(updates)

        if (isSingleMindmapDrag && anchorBefore?.type === 'mindmap') {
          const movedAnchor = updates[node.id]
          if (movedAnchor) {
            const containerRect = canvasContainerRef.current?.getBoundingClientRect()
            const pointerWorld: Point = containerRect
              ? screenToWorld(ev.clientX, ev.clientY, ui.viewport, containerRect)
              : {
                  x: movedAnchor.x + movedAnchor.width / 2,
                  y: movedAnchor.y + movedAnchor.height / 2,
                }
            const fb = computeMindmapDragFeedback(
              anchorBefore,
              movedAnchor,
              pointerWorld,
              idsToMove,
              currentNodes,
              hiddenForDrop,
              ev.altKey,
            )
            setFeedback(fb)
          }
        }
      }

      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        const activeFeedback = mindmapDragFeedbackRef.current
        setFeedback(null)

        if (didMove && latestUpdates) {
          if (
            isSingleMindmapDrag &&
            activeFeedback?.mode === 'reparent' &&
            activeFeedback.targetId
          ) {
            const ok = reparentMindmapNode(
              node.id,
              activeFeedback.targetId,
              activeFeedback.targetSide,
              beforeSnapshot,
            )
            if (ok) {
              showToast('Als Unterknoten angehängt', 'success')
              return
            }
          }
          if (
            isSingleMindmapDrag &&
            activeFeedback?.mode === 'reorder' &&
            activeFeedback.reorderIndex !== undefined
          ) {
            const ok = moveMindmapSiblingToIndex(
              node.id,
              activeFeedback.reorderIndex,
              beforeSnapshot,
            )
            if (ok) {
              showToast('Reihenfolge geändert', 'success')
              return
            }
          }
          if (isSingleMindmapDrag && activeFeedback?.mode === 'detach') {
            const movedAnchor = latestUpdates[node.id]
            const ok = detachMindmapToRoot(
              node.id,
              movedAnchor ? { x: movedAnchor.x, y: movedAnchor.y } : undefined,
              beforeSnapshot,
            )
            if (ok) {
              showToast('Als neuen Hauptknoten erstellt', 'success')
              return
            }
          }
          commitNodeTransaction(beforeSnapshot, latestUpdates, 'Elemente verschieben')
        }
      }

      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [
      activeTool,
      canvasContainerRef,
      commitNodeTransaction,
      detachMindmapToRoot,
      editingNodeId,
      handleStartConnect,
      moveMindmapSiblingToIndex,
      previewNodeUpdates,
      readOnlyMode,
      reparentMindmapNode,
      selectNodes,
      setEditingNodeId,
      showToast,
      spacePressed,
    ],
  )

  const handleNodeDoubleClick = useCallback(
    (e: React.MouseEvent, node: BoardNode) => {
      e.stopPropagation()
      if (node.type === 'pdf') {
        openPdfModal({
          nodeId: node.id,
          assetId: node.assetId,
          title: node.title,
          initialPage: node.currentPage || 1,
        })
        return
      }
      if (node.type === 'file') {
        void downloadAssetFile(node.assetId, node.fileName)
        return
      }
      if (readOnlyMode) return
      if (node.type === 'card') {
        selectNodes([node.id])
        setEditingNodeId(node.id)
      } else if (node.type === 'mindmap') {
        if (node.notes?.trim() && (node.width < 360 || node.height < 260)) {
          useBoardStore.getState().updateNode(
            node.id,
            (curr) =>
              curr.type === 'mindmap'
                ? {
                    ...curr,
                    width: Math.max(curr.width, 360),
                    height: Math.max(curr.height, 260),
                  }
                : curr,
            'Mindmap-Notiz bearbeiten',
          )
        }
        selectNodes([node.id])
        setEditingNodeId(node.id)
      }
    },
    [openPdfModal, readOnlyMode, selectNodes, setEditingNodeId],
  )

  const handleResizeStart = useCallback(
    (e: React.MouseEvent, node: BoardNode, handle: ResizeHandle) => {
      if (readOnlyMode) return
      e.stopPropagation()
      const startX = e.clientX
      const startY = e.clientY
      const orig = { ...node }
      const ratio =
        node.type === 'image' && node.naturalWidth > 0 && node.naturalHeight > 0
          ? node.naturalWidth / node.naturalHeight
          : orig.width / Math.max(1, orig.height)

      const minW =
        node.type === 'mindmap'
          ? 120
          : node.type === 'pdf'
            ? 240
            : node.type === 'file'
              ? 200
              : 140
      const minH =
        node.type === 'mindmap'
          ? 38
          : node.type === 'pdf'
            ? 260
            : node.type === 'file'
              ? 72
              : 80

      let latest: BoardNode | null = null

      const onMove = (ev: MouseEvent) => {
        const ui = useUIStore.getState()
        const dx = (ev.clientX - startX) / ui.viewport.zoom
        const dy = (ev.clientY - startY) / ui.viewport.zoom

        let x = orig.x
        let y = orig.y
        let w = orig.width
        let h = orig.height

        const lockRatio =
          (node.type === 'image' && node.aspectRatioLocked && handle.length === 2) ||
          (ev.shiftKey && handle.length === 2)

        if (handle.includes('e')) w = orig.width + dx
        if (handle.includes('s')) h = orig.height + dy
        if (handle.includes('w')) {
          w = orig.width - dx
          x = orig.x + dx
        }
        if (handle.includes('n')) {
          h = orig.height - dy
          y = orig.y + dy
        }

        if (ui.snapToGrid && !ev.altKey) {
          w = snapValue(w, ui.gridSize, true)
          if (!lockRatio) h = snapValue(h, ui.gridSize, true)
          if (handle.includes('w')) x = orig.x + (orig.width - w)
          if (handle.includes('n') && !lockRatio) y = orig.y + (orig.height - h)
        }

        if (lockRatio) {
          w = Math.max(minW, w)
          h = Math.max(minH, Math.round(w / ratio))
          if (handle.includes('w')) x = orig.x + (orig.width - w)
          if (handle.includes('n')) y = orig.y + (orig.height - h)
        } else {
          if (w < minW) {
            if (handle.includes('w')) x = orig.x + orig.width - minW
            w = minW
          }
          if (h < minH) {
            if (handle.includes('n')) y = orig.y + orig.height - minH
            h = minH
          }
        }

        const updated: BoardNode = {
          ...orig,
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(w),
          height: Math.round(h),
          updatedAt: Date.now(),
        }
        latest = updated
        previewNodeUpdates({ [orig.id]: updated })
      }

      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        if (latest) {
          commitNodeTransaction({ [orig.id]: orig }, { [orig.id]: latest }, 'Größe ändern')
        }
      }

      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [commitNodeTransaction, previewNodeUpdates, readOnlyMode],
  )

  /* ------------------------------------------------------------------------ */
  /* Touch, iPad & Smartboard Gesture Handlers (Pinch-to-Zoom, Pan, Drag)     */
  /* ------------------------------------------------------------------------ */
  const canvasTouchRef = useRef<
    | {
        mode: 'pan'
        startX: number
        startY: number
        lastX: number
        lastY: number
        moved: boolean
      }
    | {
        mode: 'pinch'
        startDist: number
        startViewport: ViewportState
        worldMid: Point
      }
    | null
  >(null)

  const lastNodeTapRef = useRef<{ nodeId: NodeId; time: number; x: number; y: number } | null>(
    null,
  )

  const openNodeForEdit = useCallback(
    (node: BoardNode) => {
      if (node.type === 'pdf') {
        openPdfModal({
          nodeId: node.id,
          assetId: node.assetId,
          title: node.title,
          initialPage: node.currentPage || 1,
        })
        return
      }
      if (node.type === 'file') {
        void downloadAssetFile(node.assetId, node.fileName)
        return
      }
      if (readOnlyMode) return
      if (node.type === 'card') {
        selectNodes([node.id])
        setEditingNodeId(node.id)
      } else if (node.type === 'mindmap') {
        if (node.notes?.trim() && (node.width < 360 || node.height < 260)) {
          useBoardStore.getState().updateNode(
            node.id,
            (curr) =>
              curr.type === 'mindmap'
                ? {
                    ...curr,
                    width: Math.max(curr.width, 360),
                    height: Math.max(curr.height, 260),
                  }
                : curr,
            'Mindmap-Notiz bearbeiten',
          )
        }
        selectNodes([node.id])
        setEditingNodeId(node.id)
      }
    },
    [openPdfModal, readOnlyMode, selectNodes, setEditingNodeId],
  )

  const startPinchGesture = useCallback(
    (t1: React.Touch, t2: React.Touch, rect: DOMRect) => {
      cancelFollowMode()
      const vp = useUIStore.getState().viewport
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left
      const midY = (t1.clientY + t2.clientY) / 2 - rect.top
      canvasTouchRef.current = {
        mode: 'pinch',
        startDist: Math.max(12, dist),
        startViewport: vp,
        worldMid: {
          x: (midX - vp.x) / vp.zoom,
          y: (midY - vp.y) / vp.zoom,
        },
      }
    },
    [cancelFollowMode],
  )

  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const container = canvasContainerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()

    if (e.touches.length === 2) {
      startPinchGesture(e.touches[0], e.touches[1], rect)
      return
    }

    if (e.touches.length !== 1) return
    const t = e.touches[0]

    // Place card or mindmap on empty-canvas tap when creation tool is active
    if (!readOnlyMode && (activeTool === 'card' || activeTool === 'mindmap')) {
      const worldPt = screenToWorld(t.clientX, t.clientY, viewport, rect)
      const snappedPt: Point = {
        x: snapValue(worldPt.x, gridSize, snapToGrid),
        y: snapValue(worldPt.y, gridSize, snapToGrid),
      }
      const id = activeTool === 'card' ? addCard(snappedPt) : addMindmapRoot(snappedPt)
      selectNodes([id])
      setEditingNodeId(id)
      setActiveTool('select')
      canvasTouchRef.current = null
      return
    }

    canvasTouchRef.current = {
      mode: 'pan',
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      lastY: t.clientY,
      moved: false,
    }
  }

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const container = canvasContainerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()

    if (e.touches.length === 2) {
      const state = canvasTouchRef.current
      if (!state || state.mode !== 'pinch') {
        startPinchGesture(e.touches[0], e.touches[1], rect)
        return
      }
      const t1 = e.touches[0]
      const t2 = e.touches[1]
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left
      const midY = (t1.clientY + t2.clientY) / 2 - rect.top
      const nextZoom = clampZoom(state.startViewport.zoom * (dist / state.startDist))
      setViewport({
        zoom: nextZoom,
        x: midX - state.worldMid.x * nextZoom,
        y: midY - state.worldMid.y * nextZoom,
      })
      return
    }

    const state = canvasTouchRef.current
    if (e.touches.length === 1 && state?.mode === 'pan') {
      const t = e.touches[0]
      const dx = t.clientX - state.lastX
      const dy = t.clientY - state.lastY
      if (!state.moved && Math.hypot(t.clientX - state.startX, t.clientY - state.startY) >= 4) {
        state.moved = true
        cancelFollowMode()
      }
      if (state.moved) {
        state.lastX = t.clientX
        state.lastY = t.clientY
        panBy(dx, dy)
      }
    }
  }

  const handleCanvasTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = canvasTouchRef.current
    if (e.touches.length === 0) {
      if (state?.mode === 'pan' && !state.moved) {
        // Plain tap on empty canvas clears selection
        clearSelection()
      }
      canvasTouchRef.current = null
    } else if (e.touches.length === 1 && state?.mode === 'pinch') {
      // Transition cleanly from 2-finger pinch to 1-finger pan
      const t = e.touches[0]
      canvasTouchRef.current = {
        mode: 'pan',
        startX: t.clientX,
        startY: t.clientY,
        lastX: t.clientX,
        lastY: t.clientY,
        moved: true,
      }
    }
  }

  const handleNodeTouchStart = useCallback(
    (e: React.TouchEvent, node: BoardNode) => {
      // Let 2-finger pinch bubble to canvas
      if (e.touches.length >= 2) return
      if (activeTool === 'pan' || spacePressed || readOnlyMode) return
      if (editingNodeId === node.id) return

      e.stopPropagation()

      const touch = e.touches[0]
      if (!touch) return
      const now = Date.now()
      const lastTap = lastNodeTapRef.current

      // Double-tap opens edit mode or PDF reader
      if (
        lastTap &&
        lastTap.nodeId === node.id &&
        now - lastTap.time < 320 &&
        Math.hypot(touch.clientX - lastTap.x, touch.clientY - lastTap.y) < 28
      ) {
        lastNodeTapRef.current = null
        openNodeForEdit(node)
        return
      }
      lastNodeTapRef.current = {
        nodeId: node.id,
        time: now,
        x: touch.clientX,
        y: touch.clientY,
      }

      if (editingNodeId && editingNodeId !== node.id) {
        setEditingNodeId(null)
      }

      const currentNodes = useBoardStore.getState().document.nodes
      const currentSelected = useUIStore.getState().selectedNodeIds
      let clickedIds: NodeId[] = [node.id]
      if (node.groupId) {
        clickedIds = Object.values(currentNodes)
          .filter((n) => n.groupId === node.groupId)
          .map((n) => n.id)
      }

      const dragSelection = currentSelected.includes(node.id) ? currentSelected : clickedIds
      if (!currentSelected.includes(node.id)) {
        selectNodes(dragSelection)
      }

      const localCollapsed = useUIStore.getState().collapsedMindmapIds
      const isSingleMindmapDrag = dragSelection.length === 1 && node.type === 'mindmap'
      const idsToMove = new Set<NodeId>(dragSelection)
      for (const id of dragSelection) {
        const n = currentNodes[id]
        if (
          n?.type === 'mindmap' &&
          (isSingleMindmapDrag || n.parentId === null || Boolean(localCollapsed[n.id]))
        ) {
          for (const descId of getMindmapDescendants(currentNodes, id)) {
            idsToMove.add(descId)
          }
        }
      }

      const hiddenForDrop = getHiddenMindmapNodeIds(currentNodes, localCollapsed)
      const touchId = touch.identifier
      const startClientX = touch.clientX
      const startClientY = touch.clientY
      const beforeSnapshot: Record<NodeId, BoardNode> = {}
      for (const id of idsToMove) {
        if (currentNodes[id]) beforeSnapshot[id] = currentNodes[id]
      }

      let latestUpdates: Record<NodeId, BoardNode> | null = null
      let didMove = false

      const setFeedback = (next: MindmapDragFeedback | null) => {
        if (isSameMindmapDragFeedback(mindmapDragFeedbackRef.current, next)) {
          return
        }
        mindmapDragFeedbackRef.current = next
        setMindmapDragFeedback(next)
      }

      const cleanup = () => {
        window.removeEventListener('touchmove', onMove)
        window.removeEventListener('touchend', onEnd)
        window.removeEventListener('touchcancel', onEnd)
      }

      const onMove = (ev: TouchEvent) => {
        // Abort 1-finger node drag if a second finger enters (switch to pinch)
        if (ev.touches.length > 1) {
          cleanup()
          setFeedback(null)
          if (didMove && latestUpdates) {
            commitNodeTransaction(beforeSnapshot, latestUpdates, 'Elemente verschieben')
          }
          return
        }
        const activeTouch = Array.from(ev.touches).find((item) => item.identifier === touchId)
        if (!activeTouch) return
        const dist = Math.hypot(
          activeTouch.clientX - startClientX,
          activeTouch.clientY - startClientY,
        )
        if (!didMove && dist < 6) return
        didMove = true
        lastNodeTapRef.current = null
        ev.preventDefault()

        const ui = useUIStore.getState()
        const rawDx = (activeTouch.clientX - startClientX) / ui.viewport.zoom
        const rawDy = (activeTouch.clientY - startClientY) / ui.viewport.zoom

        const anchorBefore = beforeSnapshot[node.id]
        let dx = rawDx
        let dy = rawDy
        if (ui.snapToGrid && anchorBefore) {
          const snappedX = snapValue(anchorBefore.x + rawDx, ui.gridSize, true)
          const snappedY = snapValue(anchorBefore.y + rawDy, ui.gridSize, true)
          dx = snappedX - anchorBefore.x
          dy = snappedY - anchorBefore.y
        }

        const updates: Record<NodeId, BoardNode> = {}
        const ts = Date.now()
        for (const [id, orig] of Object.entries(beforeSnapshot)) {
          const moved: BoardNode = {
            ...orig,
            x: Math.round(orig.x + dx),
            y: Math.round(orig.y + dy),
            updatedAt: ts,
          }
          if (
            moved.type === 'mindmap' &&
            moved.parentId !== null &&
            dragSelection.includes(id) &&
            !dragSelection.includes(moved.rootId)
          ) {
            moved.isManuallyPositioned = true
          }
          updates[id] = moved
        }

        latestUpdates = updates
        previewNodeUpdates(updates)

        if (isSingleMindmapDrag && anchorBefore?.type === 'mindmap') {
          const movedAnchor = updates[node.id]
          if (movedAnchor) {
            const containerRect = canvasContainerRef.current?.getBoundingClientRect()
            const pointerWorld: Point = containerRect
              ? screenToWorld(activeTouch.clientX, activeTouch.clientY, ui.viewport, containerRect)
              : {
                  x: movedAnchor.x + movedAnchor.width / 2,
                  y: movedAnchor.y + movedAnchor.height / 2,
                }
            const fb = computeMindmapDragFeedback(
              anchorBefore,
              movedAnchor,
              pointerWorld,
              idsToMove,
              currentNodes,
              hiddenForDrop,
              false,
            )
            setFeedback(fb)
          }
        }
      }

      const onEnd = () => {
        cleanup()
        const activeFeedback = mindmapDragFeedbackRef.current
        setFeedback(null)

        if (didMove && latestUpdates) {
          if (
            isSingleMindmapDrag &&
            activeFeedback?.mode === 'reparent' &&
            activeFeedback.targetId
          ) {
            const ok = reparentMindmapNode(
              node.id,
              activeFeedback.targetId,
              activeFeedback.targetSide,
              beforeSnapshot,
            )
            if (ok) {
              showToast('Als Unterknoten angehängt', 'success')
              return
            }
          }
          if (
            isSingleMindmapDrag &&
            activeFeedback?.mode === 'reorder' &&
            activeFeedback.reorderIndex !== undefined
          ) {
            const ok = moveMindmapSiblingToIndex(
              node.id,
              activeFeedback.reorderIndex,
              beforeSnapshot,
            )
            if (ok) {
              showToast('Reihenfolge geändert', 'success')
              return
            }
          }
          if (isSingleMindmapDrag && activeFeedback?.mode === 'detach') {
            const movedAnchor = latestUpdates[node.id]
            const ok = detachMindmapToRoot(
              node.id,
              movedAnchor ? { x: movedAnchor.x, y: movedAnchor.y } : undefined,
              beforeSnapshot,
            )
            if (ok) {
              showToast('Als neuen Hauptknoten erstellt', 'success')
              return
            }
          }
          commitNodeTransaction(beforeSnapshot, latestUpdates, 'Elemente verschieben')
        }
      }

      window.addEventListener('touchmove', onMove, { passive: false })
      window.addEventListener('touchend', onEnd)
      window.addEventListener('touchcancel', onEnd)
    },
    [
      activeTool,
      canvasContainerRef,
      commitNodeTransaction,
      detachMindmapToRoot,
      editingNodeId,
      moveMindmapSiblingToIndex,
      openNodeForEdit,
      previewNodeUpdates,
      readOnlyMode,
      reparentMindmapNode,
      selectNodes,
      setEditingNodeId,
      showToast,
      spacePressed,
    ],
  )

  const handleResizeTouchStart = useCallback(
    (e: React.TouchEvent, node: BoardNode, handle: ResizeHandle) => {
      if (readOnlyMode || e.touches.length !== 1) return
      e.stopPropagation()
      const touch = e.touches[0]
      const touchId = touch.identifier
      const startX = touch.clientX
      const startY = touch.clientY
      const orig = { ...node }
      const ratio =
        node.type === 'image' && node.naturalWidth > 0 && node.naturalHeight > 0
          ? node.naturalWidth / node.naturalHeight
          : orig.width / Math.max(1, orig.height)

      const minW =
        node.type === 'mindmap'
          ? 120
          : node.type === 'pdf'
            ? 240
            : node.type === 'file'
              ? 200
              : 140
      const minH =
        node.type === 'mindmap'
          ? 38
          : node.type === 'pdf'
            ? 260
            : node.type === 'file'
              ? 72
              : 80

      let latest: BoardNode | null = null

      const onMove = (ev: TouchEvent) => {
        const activeTouch = Array.from(ev.touches).find((item) => item.identifier === touchId)
        if (!activeTouch) return
        ev.preventDefault()

        const ui = useUIStore.getState()
        const dx = (activeTouch.clientX - startX) / ui.viewport.zoom
        const dy = (activeTouch.clientY - startY) / ui.viewport.zoom

        let x = orig.x
        let y = orig.y
        let w = orig.width
        let h = orig.height

        const lockRatio = node.type === 'image' && node.aspectRatioLocked && handle.length === 2

        if (handle.includes('e')) w = orig.width + dx
        if (handle.includes('s')) h = orig.height + dy
        if (handle.includes('w')) {
          w = orig.width - dx
          x = orig.x + dx
        }
        if (handle.includes('n')) {
          h = orig.height - dy
          y = orig.y + dy
        }

        if (ui.snapToGrid) {
          w = snapValue(w, ui.gridSize, true)
          if (!lockRatio) h = snapValue(h, ui.gridSize, true)
          if (handle.includes('w')) x = orig.x + (orig.width - w)
          if (handle.includes('n') && !lockRatio) y = orig.y + (orig.height - h)
        }

        if (lockRatio) {
          w = Math.max(minW, w)
          h = Math.max(minH, Math.round(w / ratio))
          if (handle.includes('w')) x = orig.x + (orig.width - w)
          if (handle.includes('n')) y = orig.y + (orig.height - h)
        } else {
          if (w < minW) {
            if (handle.includes('w')) x = orig.x + orig.width - minW
            w = minW
          }
          if (h < minH) {
            if (handle.includes('n')) y = orig.y + orig.height - minH
            h = minH
          }
        }

        const updated: BoardNode = {
          ...orig,
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(w),
          height: Math.round(h),
          updatedAt: Date.now(),
        }
        latest = updated
        previewNodeUpdates({ [orig.id]: updated })
      }

      const onEnd = () => {
        window.removeEventListener('touchmove', onMove)
        window.removeEventListener('touchend', onEnd)
        window.removeEventListener('touchcancel', onEnd)
        if (latest) {
          commitNodeTransaction({ [orig.id]: orig }, { [orig.id]: latest }, 'Größe ändern')
        }
      }

      window.addEventListener('touchmove', onMove, { passive: false })
      window.addEventListener('touchend', onEnd)
      window.addEventListener('touchcancel', onEnd)
    },
    [commitNodeTransaction, previewNodeUpdates, readOnlyMode],
  )

  // Drag & Drop images / PDFs directly onto the board
  const handleDragOver = (e: React.DragEvent) => {
    if (readOnlyMode) return
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      if (!isFileDragOver) setIsFileDragOver(true)
    }
  }

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    setIsFileDragOver(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsFileDragOver(false)
    if (readOnlyMode) return
    const files = Array.from(e.dataTransfer.files)
    if (files.length === 0) return
    const container = canvasContainerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    const worldPt = screenToWorld(e.clientX, e.clientY, viewport, rect)
    void importMediaFiles(files, worldPt)
  }

  // Scaled dot grid pattern synced to viewport transform
  const scaledGridStep = gridSize * viewport.zoom
  const showDots = gridEnabled && scaledGridStep >= 8
  const dotRadius = Math.max(0.85, Math.min(1.6, viewport.zoom * 1.15))

  const canvasCursor =
    activeTool === 'pan' || spacePressed
      ? 'grab'
      : activeTool === 'card' || activeTool === 'mindmap' || activeTool === 'connect'
        ? 'crosshair'
        : 'default'

  return (
    <div
      ref={canvasContainerRef}
      id="openboard-canvas"
      className="relative h-full w-full touch-none overflow-hidden select-none"
      style={{
        cursor: canvasCursor,
        backgroundColor: 'var(--ob-canvas-bg)',
        backgroundImage: showDots
          ? `radial-gradient(circle, var(--ob-grid-dot) ${dotRadius}px, transparent ${dotRadius}px)`
          : undefined,
        backgroundSize: showDots ? `${scaledGridStep}px ${scaledGridStep}px` : undefined,
        backgroundPosition: showDots
          ? `${viewport.x % scaledGridStep}px ${viewport.y % scaledGridStep}px`
          : undefined,
      }}
      onMouseDown={handleCanvasMouseDown}
      onTouchStart={handleCanvasTouchStart}
      onTouchMove={handleCanvasTouchMove}
      onTouchEnd={handleCanvasTouchEnd}
      onTouchCancel={handleCanvasTouchEnd}
      onMouseMove={(e) => {
        const container = canvasContainerRef.current
        if (!container) return
        const pt = screenToWorld(e.clientX, e.clientY, viewport, container.getBoundingClientRect())
        updateLocalPresence({ x: Math.round(pt.x), y: Math.round(pt.y) }, selectedNodeIds)
      }}
      onMouseLeave={() => updateLocalPresence(null, selectedNodeIds)}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Transformed World Space */}
      <div
        className="pointer-events-none absolute left-0 top-0 origin-top-left"
        style={{
          transform: `translate3d(${viewport.x}px, ${viewport.y}px, 0) scale(${viewport.zoom})`,
          willChange: 'transform',
        }}
      >
        {/* Subtle Group Boundary Frames */}
        {groupBoxes.map((grp) => (
          <div
            key={grp.id}
            className="pointer-events-none absolute rounded-2xl"
            style={{
              left: grp.rect.x,
              top: grp.rect.y,
              width: grp.rect.width,
              height: grp.rect.height,
              border: `1.5px dashed ${
                grp.selected ? 'var(--ob-accent)' : 'var(--ob-group-border)'
              }`,
              backgroundColor: 'var(--ob-group-bg)',
              zIndex: 0,
            }}
          />
        ))}

        {/* SVG Edges & Mindmap Curves */}
        <EdgeLayer
          nodes={doc.nodes}
          edges={doc.edges}
          hiddenNodeIds={hiddenMindmapIds}
          selectedEdgeIds={selectedEdgeIds}
          editingEdgeId={editingEdgeId}
          draftConnection={draftConnection}
          theme={theme}
        />

        {/* Nodes Layer */}
        <div className="pointer-events-auto">
          {culledNodes.map((node) => (
            <NodeFrame
              key={node.id}
              node={node}
              isSelected={selectedNodeSet.has(node.id)}
              isSingleSelected={selectedNodeIds.length === 1}
              isEditing={editingNodeId === node.id}
              isConnectHover={
                Boolean(draftConnection) &&
                connectHoverNodeId === node.id &&
                draftConnection?.sourceNodeId !== node.id
              }
              isSearchHighlighted={searchHighlightNodeId === node.id}
              reparentDropSide={
                mindmapDragFeedback?.mode === 'reparent' &&
                mindmapDragFeedback.targetId === node.id
                  ? mindmapDragFeedback.targetSide
                  : null
              }
              isDetachingToRoot={
                Boolean(
                  mindmapDragFeedback?.mode === 'detach' &&
                    mindmapDragFeedback.draggedId === node.id,
                )
              }
              remotePeer={remotePeerByNodeId[node.id] ?? null}
              activeTool={activeTool}
              theme={theme}
              onNodeMouseDown={handleNodeMouseDown}
              onNodeTouchStart={handleNodeTouchStart}
              onNodeDoubleClick={handleNodeDoubleClick}
              onResizeStart={handleResizeStart}
              onResizeTouchStart={handleResizeTouchStart}
              onStartConnect={handleStartConnect}
              onConnectHoverChange={handleConnectHoverChange}
            />
          ))}
        </div>

        {/* Mindmap Sibling Reorder Insertion Line */}
        {mindmapDragFeedback?.mode === 'reorder' && mindmapDragFeedback.reorderLine && (
          <div
            data-reorder-line="true"
            className="pointer-events-none absolute flex items-center"
            style={{
              left: mindmapDragFeedback.reorderLine.x - 6,
              top: mindmapDragFeedback.reorderLine.y - 5,
              width: mindmapDragFeedback.reorderLine.width + 12,
              height: 10,
              zIndex: 2500,
            }}
          >
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-white shadow-sm"
              style={{ backgroundColor: 'var(--ob-accent)' }}
            />
            <span
              className="h-[3px] flex-1 rounded-full shadow-xs"
              style={{ backgroundColor: 'var(--ob-accent)' }}
            />
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-white shadow-sm"
              style={{ backgroundColor: 'var(--ob-accent)' }}
            />
          </div>
        )}

        {/* Live Collaborator Cursors */}
        <RemoteCursors />

        {/* Marquee Selection Box */}
        {marquee && (
          <div
            className="pointer-events-none absolute rounded-md"
            style={{
              left: marquee.x,
              top: marquee.y,
              width: marquee.width,
              height: marquee.height,
              backgroundColor: 'var(--ob-selection-bg)',
              border: '1.5px solid var(--ob-selection-border)',
              zIndex: 2000,
            }}
          />
        )}
      </div>

      {/* Empty Board Hint */}
      {allVisibleNodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-2xl border border-dashed border-(--ob-border-strong) bg-(--ob-surface)/85 px-6 py-5 text-center backdrop-blur-xs">
            <p className="text-sm font-semibold text-(--ob-text)">
              Leeres Board – bereit für deine Ideen
            </p>
            <p className="mt-1 text-xs text-(--ob-text-muted)">
              Erstelle eine Karte oder Mindmap über die Toolbar links, öffne eine Vorlage oder
              ziehe Dateien, Bilder &amp; PDFs direkt hierher.
            </p>
          </div>
        </div>
      )}

      {/* Drag & Drop File Overlay */}
      {isFileDragOver && (
        <div className="pointer-events-none absolute inset-4 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-(--ob-accent) bg-(--ob-accent-soft) backdrop-blur-xs">
          <div className="ob-panel flex flex-col items-center gap-2 rounded-2xl px-8 py-6">
            <UploadCloud className="h-9 w-9 text-(--ob-accent)" />
            <p className="text-sm font-semibold">Dateien, Bilder oder PDFs hier ablegen</p>
            <p className="text-xs text-(--ob-text-muted)">
              Bilder &amp; PDFs mit Vorschau · andere Dateien direkt zum Herunterladen
            </p>
          </div>
        </div>
      )}

      {/* Interactive Mini-Map (bottom-right) */}
      {showMiniMap && (
        <div className="absolute bottom-16 right-4 z-20 hidden sm:block">
          <MiniMap
            nodes={allVisibleNodes}
            selectedNodeIds={selectedNodeIds}
            viewport={viewport}
            canvasWidth={canvasSize.width}
            canvasHeight={canvasSize.height}
            theme={theme}
            onJumpToWorld={(wx, wy) => {
              cancelFollowMode()
              setViewport({
                ...viewport,
                x: canvasSize.width / 2 - wx * viewport.zoom,
                y: canvasSize.height / 2 - wy * viewport.zoom,
              })
            }}
          />
        </div>
      )}
    </div>
  )
}

