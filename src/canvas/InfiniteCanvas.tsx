import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { UploadCloud } from 'lucide-react'
import type { BoardNode, GroupId, NodeId, Point, Rect } from '../types/board'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import {
  getNodesBoundingBox,
  normalizeRect,
  rectsIntersect,
  screenToWorld,
  snapValue,
} from './geometry'
import { getHiddenMindmapNodeIds, getMindmapDescendants } from '../mindmap/layout'
import { EdgeLayer, type DraftConnection } from './EdgeLayer'
import { NodeFrame, type ResizeHandle } from './NodeFrame'
import { MiniMap } from './MiniMap'
import { RemoteCursors } from './RemoteCursors'
import { importMediaFiles } from '../utils/fileImport'
import { updateLocalPresence } from '../services/realtimeService'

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
  const openPdfModal = useUIStore((s) => s.openPdfModal)
  const gridEnabled = useUIStore((s) => s.gridEnabled)
  const snapToGrid = useUIStore((s) => s.snapToGrid)
  const gridSize = useUIStore((s) => s.gridSize)
  const showMiniMap = useUIStore((s) => s.showMiniMap)
  const theme = useUIStore((s) => s.theme)
  const readOnlyMode = useUIStore((s) => s.readOnlyMode)
  const showToast = useUIStore((s) => s.showToast)

  const [spacePressed, setSpacePressed] = useState(false)
  const [marquee, setMarquee] = useState<Rect | null>(null)
  const [draftConnection, setDraftConnection] = useState<DraftConnection | null>(null)
  const [connectHoverNodeId, setConnectHoverNodeId] = useState<NodeId | null>(null)
  const [isFileDragOver, setIsFileDragOver] = useState(false)
  const [canvasSize, setCanvasSize] = useState({ width: 1200, height: 800 })

  const connectHoverRef = useRef<NodeId | null>(null)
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

  // Non-passive wheel listener for smooth zoom-to-cursor & 2-finger trackpad pan
  useEffect(() => {
    const el = canvasContainerRef.current
    if (!el) return

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const state = useUIStore.getState()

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
        rectsIntersect(n, vpRect),
    )
  }, [allVisibleNodes, viewport, canvasSize, selectedNodeSet, editingNodeId])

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
    [panBy],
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

      // Include descendants for dragged mindmap roots or locally collapsed mindmap nodes
      const localCollapsed = useUIStore.getState().collapsedMindmapIds
      const idsToMove = new Set<NodeId>(dragSelection)
      for (const id of dragSelection) {
        const n = currentNodes[id]
        if (n?.type === 'mindmap' && (n.parentId === null || Boolean(localCollapsed[n.id]))) {
          for (const descId of getMindmapDescendants(currentNodes, id)) {
            idsToMove.add(descId)
          }
        }
      }

      const startClientX = e.clientX
      const startClientY = e.clientY
      const beforeSnapshot: Record<NodeId, BoardNode> = {}
      for (const id of idsToMove) {
        if (currentNodes[id]) beforeSnapshot[id] = currentNodes[id]
      }

      let latestUpdates: Record<NodeId, BoardNode> | null = null
      let didMove = false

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
      }

      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        if (didMove && latestUpdates) {
          commitNodeTransaction(beforeSnapshot, latestUpdates, 'Elemente verschieben')
        }
      }

      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [
      activeTool,
      commitNodeTransaction,
      editingNodeId,
      handleStartConnect,
      previewNodeUpdates,
      readOnlyMode,
      selectNodes,
      setEditingNodeId,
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

      const minW = node.type === 'mindmap' ? 120 : node.type === 'pdf' ? 240 : 140
      const minH = node.type === 'mindmap' ? 38 : node.type === 'pdf' ? 260 : 80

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
      className="relative h-full w-full overflow-hidden select-none"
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
              activeTool={activeTool}
              theme={theme}
              onNodeMouseDown={handleNodeMouseDown}
              onNodeDoubleClick={handleNodeDoubleClick}
              onResizeStart={handleResizeStart}
              onStartConnect={handleStartConnect}
              onConnectHoverChange={handleConnectHoverChange}
            />
          ))}
        </div>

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
              ziehe Bilder &amp; PDFs direkt hierher.
            </p>
          </div>
        </div>
      )}

      {/* Drag & Drop File Overlay */}
      {isFileDragOver && (
        <div className="pointer-events-none absolute inset-4 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-(--ob-accent) bg-(--ob-accent-soft) backdrop-blur-xs">
          <div className="ob-panel flex flex-col items-center gap-2 rounded-2xl px-8 py-6">
            <UploadCloud className="h-9 w-9 text-(--ob-accent)" />
            <p className="text-sm font-semibold">Bilder oder PDFs hier ablegen</p>
            <p className="text-xs text-(--ob-text-muted)">
              Werden lokal im Browser (IndexedDB) gespeichert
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
