import {
  AlignLeft,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpToLine,
  BookmarkPlus,
  BookOpen,
  Copy,
  Download,
  GitBranchPlus,
  Group,
  Lock,
  Maximize2,
  Minus,
  Plus,
  ScrollText,
  Sparkles,
  Spline,
  StickyNote,
  Tag,
  Trash2,
  Ungroup,
  Unlink2,
  Unlock,
} from 'lucide-react'
import type { BoardNode } from '../types/board'
import { CARD_COLORS } from '../utils/colors'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { getMindmapChildren } from '../mindmap/layout'
import { downloadAssetFile, formatFileSize, getFilePresentation } from '../utils/fileMeta'

export function PropertyBar() {
  const doc = useBoardStore((s) => s.document)
  const updateNode = useBoardStore((s) => s.updateNode)
  const updateNodesColor = useBoardStore((s) => s.updateNodesColor)
  const updateEdge = useBoardStore((s) => s.updateEdge)
  const deleteElements = useBoardStore((s) => s.deleteElements)
  const duplicateNodes = useBoardStore((s) => s.duplicateNodes)
  const groupNodes = useBoardStore((s) => s.groupNodes)
  const ungroupNodes = useBoardStore((s) => s.ungroupNodes)
  const bringToFront = useBoardStore((s) => s.bringToFront)
  const sendToBack = useBoardStore((s) => s.sendToBack)
  const addMindmapChild = useBoardStore((s) => s.addMindmapChild)
  const addMindmapSibling = useBoardStore((s) => s.addMindmapSibling)
  const toggleMindmapCollapse = useBoardStore((s) => s.toggleMindmapCollapse)
  const flipMindmapBranchSide = useBoardStore((s) => s.flipMindmapBranchSide)
  const reorderMindmapSibling = useBoardStore((s) => s.reorderMindmapSibling)
  const detachMindmapToRoot = useBoardStore((s) => s.detachMindmapToRoot)
  const convertMindmapToCard = useBoardStore((s) => s.convertMindmapToCard)
  const relayoutMindmap = useBoardStore((s) => s.relayoutMindmap)

  const selectedNodeIds = useUIStore((s) => s.selectedNodeIds)
  const selectedEdgeIds = useUIStore((s) => s.selectedEdgeIds)
  const selectNodes = useUIStore((s) => s.selectNodes)
  const clearSelection = useUIStore((s) => s.clearSelection)
  const setEditingNodeId = useUIStore((s) => s.setEditingNodeId)
  const setMindmapNotesEditingNodeId = useUIStore((s) => s.setMindmapNotesEditingNodeId)
  const collapsedMindmapIds = useUIStore((s) => s.collapsedMindmapIds)
  const setEditingEdgeId = useUIStore((s) => s.setEditingEdgeId)
  const openPdfModal = useUIStore((s) => s.openPdfModal)
  const setSaveTemplateModalOpen = useUIStore((s) => s.setSaveTemplateModalOpen)
  const searchOpen = useUIStore((s) => s.searchOpen)
  const showToast = useUIStore((s) => s.showToast)

  const selectedNodes = selectedNodeIds
    .map((id) => doc.nodes[id])
    .filter((n): n is BoardNode => Boolean(n))

  const selectedEdge =
    selectedEdgeIds.length === 1 ? doc.edges[selectedEdgeIds[0]] : undefined

  if (selectedNodes.length === 0 && !selectedEdge) return null

  const barTopClass = searchOpen ? 'top-[7.25rem]' : 'top-16'

  // Edge contextual property bar
  if (selectedNodes.length === 0 && selectedEdge) {
    return (
      <div
        id="property-bar"
        className={`ob-panel ob-animate-in fixed left-1/2 ${barTopClass} z-30 flex w-max max-w-[94vw] -translate-x-1/2 items-center gap-1.5 rounded-xl px-2.5 py-1.5`}
      >
        {/* Edge colors */}
        <div className="flex items-center gap-1">
          {CARD_COLORS.slice(0, 6).map((c) => (
            <button
              key={c.id}
              type="button"
              title={`Farbe: ${c.label}`}
              onClick={() => updateEdge(selectedEdge.id, { color: c.id }, 'Verbindungsfarbe ändern')}
              className="flex h-5 w-5 items-center justify-center rounded-full transition-transform hover:scale-110"
              style={{
                border:
                  selectedEdge.color === c.id
                    ? '2px solid var(--ob-accent)'
                    : '1px solid var(--ob-border-strong)',
              }}
            >
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: c.swatch }}
              />
            </button>
          ))}
        </div>

        <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />

        <button
          type="button"
          className="ob-btn h-7 px-2 text-xs"
          title="Beschriftung bearbeiten"
          onClick={() => setEditingEdgeId(selectedEdge.id)}
        >
          <Tag className="h-3.5 w-3.5" />
          Label
        </button>

        <button
          type="button"
          className={`ob-btn h-7 px-2 text-xs ${
            selectedEdge.style === 'bezier' ? 'ob-btn-active' : ''
          }`}
          title="Geschwungen / Gerade umschalten"
          onClick={() =>
            updateEdge(
              selectedEdge.id,
              { style: selectedEdge.style === 'bezier' ? 'straight' : 'bezier' },
              'Linienstil ändern',
            )
          }
        >
          <Spline className="h-3.5 w-3.5" />
          {selectedEdge.style === 'bezier' ? 'Kurve' : 'Gerade'}
        </button>

        <button
          type="button"
          className={`ob-btn h-7 px-2 text-xs ${selectedEdge.dashed ? 'ob-btn-active' : ''}`}
          title="Gestrichelte Linie"
          onClick={() =>
            updateEdge(selectedEdge.id, { dashed: !selectedEdge.dashed }, 'Strichelung umschalten')
          }
        >
          <Minus className="h-3.5 w-3.5" />
          Gestrichelt
        </button>

        <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />

        <button
          type="button"
          className="ob-btn ob-btn-danger h-7 w-7"
          title="Verbindung löschen (Entf)"
          onClick={() => {
            deleteElements([], [selectedEdge.id])
            clearSelection()
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    )
  }

  const singleNode = selectedNodes.length === 1 ? selectedNodes[0] : null
  const hasColorable = selectedNodes.some(
    (n) => n.type === 'card' || n.type === 'mindmap',
  )
  const activeColor =
    singleNode && (singleNode.type === 'card' || singleNode.type === 'mindmap')
      ? singleNode.color
      : null
  const hasGrouped = selectedNodes.some((n) => Boolean(n.groupId))
  const mindmapChildCount =
    singleNode?.type === 'mindmap'
      ? getMindmapChildren(doc.nodes, singleNode.id).length
      : 0

  return (
    <div
      id="property-bar"
      className={`ob-panel ob-animate-in fixed left-1/2 ${barTopClass} z-30 flex w-max max-w-[94vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-xl px-2.5 py-1.5`}
    >
      {/* Color Picker for Cards & Mindmaps */}
      {hasColorable && (
        <>
          <div className="flex items-center gap-1">
            {CARD_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={`Farbe: ${c.label}`}
                onClick={() => updateNodesColor(selectedNodeIds, c.id)}
                className="flex h-5 w-5 items-center justify-center rounded-full transition-transform hover:scale-110"
                style={{
                  border:
                    activeColor === c.id
                      ? '2px solid var(--ob-accent)'
                      : '1px solid var(--ob-border-strong)',
                }}
              >
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: c.swatch }}
                />
              </button>
            ))}
          </div>
          <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />
        </>
      )}

      {/* Mindmap-specific controls */}
      {singleNode?.type === 'mindmap' && (
        <>
          <button
            id="mindmap-notes-btn"
            type="button"
            className={`ob-btn h-7 px-2 text-xs ${
              singleNode.notes?.trim() ? 'ob-btn-active' : ''
            }`}
            title="Mehr Text, Aufzählungen & Checklisten im Knoten bearbeiten (Alt+Enter)"
            onClick={() => {
              if (singleNode.width < 360 || singleNode.height < 260) {
                updateNode(
                  singleNode.id,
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
              selectNodes([singleNode.id])
              setMindmapNotesEditingNodeId(singleNode.id)
            }}
          >
            <AlignLeft className="h-3.5 w-3.5" />
            Text / Notiz
          </button>
          <button
            type="button"
            className="ob-btn h-7 px-2 text-xs"
            title="Unterknoten hinzufügen (Tab)"
            onClick={() => {
              const id = addMindmapChild(singleNode.id)
              if (id) {
                selectNodes([id])
                setEditingNodeId(id)
              }
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Unterknoten
          </button>
          <button
            type="button"
            className="ob-btn h-7 px-2 text-xs"
            title="Geschwisterknoten hinzufügen (Enter darunter · Shift+Enter oben drüber)"
            onClick={() => {
              const id = addMindmapSibling(singleNode.id)
              if (id) {
                selectNodes([id])
                setEditingNodeId(id)
              }
            }}
          >
            <GitBranchPlus className="h-3.5 w-3.5" />
            Geschwister
          </button>
          {mindmapChildCount > 0 && (
            <button
              type="button"
              className="ob-btn h-7 px-2 text-xs"
              title="Nur für deine eigene Ansicht ein- oder ausklappen"
              onClick={() => toggleMindmapCollapse(singleNode.id)}
            >
              {collapsedMindmapIds[singleNode.id] ? 'Ausklappen' : 'Einklappen'}
            </button>
          )}
          {singleNode.parentId === singleNode.rootId && (
            <button
              id="mindmap-flip-side-btn"
              type="button"
              className="ob-btn h-7 px-2 text-xs"
              title="Ast auf die andere Seite (Links ↔ Rechts) klappen"
              onClick={() => {
                flipMindmapBranchSide(singleNode.id)
                showToast(
                  singleNode.side === 'left'
                    ? 'Ast nach rechts verschoben'
                    : 'Ast nach links verschoben',
                  'info',
                )
              }}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              {singleNode.side === 'left' ? 'Nach rechts' : 'Nach links'}
            </button>
          )}
          {singleNode.parentId !== null && (
            <div className="flex items-center gap-0.5">
              <button
                id="mindmap-move-up-btn"
                type="button"
                className="ob-btn h-7 w-7"
                title="Geschwisterknoten nach oben (Alt+↑)"
                onClick={() => reorderMindmapSibling(singleNode.id, 'up')}
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                id="mindmap-move-down-btn"
                type="button"
                className="ob-btn h-7 w-7"
                title="Geschwisterknoten nach unten (Alt+↓)"
                onClick={() => reorderMindmapSibling(singleNode.id, 'down')}
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {singleNode.parentId !== null && (
            <button
              id="mindmap-detach-root-btn"
              type="button"
              className="ob-btn h-7 px-2 text-xs"
              title="Ast lösen und als neuen eigenständigen Hauptknoten erstellen"
              onClick={() => {
                if (detachMindmapToRoot(singleNode.id)) {
                  showToast('Als neuen Hauptknoten erstellt', 'success')
                }
              }}
            >
              <Unlink2 className="h-3.5 w-3.5" />
              Als Hauptknoten
            </button>
          )}
          <button
            id="mindmap-to-card-btn"
            type="button"
            className="ob-btn h-7 px-2 text-xs"
            title="Mindmap-Knoten in eine freie Karte umwandeln"
            onClick={() => {
              const cardId = convertMindmapToCard(singleNode.id)
              if (cardId) {
                selectNodes([cardId])
                showToast('In freie Karte umgewandelt', 'success')
              }
            }}
          >
            <StickyNote className="h-3.5 w-3.5" />
            Als Karte
          </button>
          <button
            type="button"
            className="ob-btn h-7 px-2 text-xs"
            title="Mindmap automatisch sauber anordnen"
            onClick={() => {
              relayoutMindmap(singleNode.rootId, true)
              showToast('Mindmap neu angeordnet', 'info')
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Layout
          </button>
          <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />
        </>
      )}

      {/* Image-specific controls */}
      {singleNode?.type === 'image' && (
        <>
          <button
            type="button"
            className={`ob-btn h-7 px-2 text-xs ${
              singleNode.aspectRatioLocked ? 'ob-btn-active' : ''
            }`}
            title="Seitenverhältnis beim Skalieren sperren/entsperren"
            onClick={() =>
              updateNode(
                singleNode.id,
                (curr) =>
                  curr.type === 'image'
                    ? { ...curr, aspectRatioLocked: !curr.aspectRatioLocked }
                    : curr,
                'Seitenverhältnis-Lock umschalten',
              )
            }
          >
            {singleNode.aspectRatioLocked ? (
              <>
                <Lock className="h-3.5 w-3.5" />
                Seitenverhältnis fix
              </>
            ) : (
              <>
                <Unlock className="h-3.5 w-3.5" />
                Frei skalieren
              </>
            )}
          </button>
          <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />
        </>
      )}

      {/* PDF-specific controls (Switch between both PDF modes + Open modal) */}
      {singleNode?.type === 'pdf' && (
        <>
          <div className="flex items-center rounded-lg bg-(--ob-surface-subtle) p-0.5">
            <button
              type="button"
              className={`ob-btn h-6 rounded-md px-2 text-xs ${
                singleNode.displayMode === 'thumbnail' ? 'ob-btn-active' : ''
              }`}
              onClick={() =>
                updateNode(
                  singleNode.id,
                  (curr) =>
                    curr.type === 'pdf'
                      ? {
                          ...curr,
                          displayMode: 'thumbnail',
                          width: Math.min(curr.width, 320),
                          height: Math.min(curr.height, 420),
                        }
                      : curr,
                  'PDF Startseiten-Modus',
                )
              }
            >
              <BookOpen className="h-3 w-3" />
              Startseite
            </button>
            <button
              type="button"
              className={`ob-btn h-6 rounded-md px-2 text-xs ${
                singleNode.displayMode === 'inline' ? 'ob-btn-active' : ''
              }`}
              onClick={() =>
                updateNode(
                  singleNode.id,
                  (curr) =>
                    curr.type === 'pdf'
                      ? {
                          ...curr,
                          displayMode: 'inline',
                          width: Math.max(curr.width, 420),
                          height: Math.max(curr.height, 540),
                        }
                      : curr,
                  'PDF Seitenmodus',
                )
              }
            >
              <ScrollText className="h-3 w-3" />
              Seitenmodus
            </button>
          </div>
          <button
            type="button"
            className="ob-btn ob-btn-primary h-7 px-2.5 text-xs"
            onClick={() =>
              openPdfModal({
                nodeId: singleNode.id,
                assetId: singleNode.assetId,
                title: singleNode.title,
                initialPage: singleNode.currentPage || 1,
              })
            }
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Lesemodus
          </button>
          <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />
        </>
      )}

      {/* File-specific controls (1-click download + type/size info) */}
      {singleNode?.type === 'file' && (
        <>
          <span className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-(--ob-surface-subtle) px-2.5 text-[11px] font-medium text-(--ob-text-secondary)">
            <span className="font-mono font-semibold text-(--ob-text)">
              {getFilePresentation(singleNode.fileName, singleNode.mimeType).extLabel}
            </span>
            <span>·</span>
            <span className="tabular-nums">{formatFileSize(singleNode.size)}</span>
          </span>
          <button
            type="button"
            className="ob-btn ob-btn-primary h-7 px-2.5 text-xs"
            title={`„${singleNode.fileName}“ herunterladen`}
            onClick={() => void downloadAssetFile(singleNode.assetId, singleNode.fileName)}
          >
            <Download className="h-3.5 w-3.5" />
            Herunterladen
          </button>
          <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />
        </>
      )}

      {/* Group / Ungroup */}
      {selectedNodes.length >= 2 && (
        <button
          type="button"
          className="ob-btn h-7 px-2 text-xs"
          title="Gruppieren (Strg+G)"
          onClick={() => {
            groupNodes(selectedNodeIds)
            showToast(`${selectedNodes.length} Elemente gruppiert`, 'success')
          }}
        >
          <Group className="h-3.5 w-3.5" />
          Gruppieren
        </button>
      )}
      {hasGrouped && (
        <button
          type="button"
          className="ob-btn h-7 px-2 text-xs"
          title="Gruppierung aufheben (Strg+Shift+G)"
          onClick={() => {
            ungroupNodes(selectedNodeIds)
            showToast('Gruppierung aufgehoben', 'info')
          }}
        >
          <Ungroup className="h-3.5 w-3.5" />
          Entgruppieren
        </button>
      )}

      {/* Layer order, Template, Duplicate, Delete */}
      <button
        type="button"
        className="ob-btn h-7 w-7"
        title="In den Vordergrund"
        onClick={() => bringToFront(selectedNodeIds)}
      >
        <ArrowUpToLine className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        className="ob-btn h-7 w-7"
        title="In den Hintergrund"
        onClick={() => sendToBack(selectedNodeIds)}
      >
        <ArrowDownToLine className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        className="ob-btn h-7 w-7"
        title="Auswahl als Vorlage speichern"
        onClick={() => setSaveTemplateModalOpen(true)}
      >
        <BookmarkPlus className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        className="ob-btn h-7 w-7"
        title="Duplizieren (Strg+D)"
        onClick={() => {
          const created = duplicateNodes(selectedNodeIds)
          if (created.length > 0) selectNodes(created)
        }}
      >
        <Copy className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        className="ob-btn ob-btn-danger h-7 w-7"
        title="Löschen (Entf)"
        onClick={() => {
          deleteElements(selectedNodeIds, selectedEdgeIds)
          clearSelection()
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
