import { useMemo, useState } from 'react'
import {
  BookmarkPlus,
  LayoutTemplate,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { BoardTemplate, ThemeMode } from '../types/board'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { getNodesBoundingBox } from '../canvas/geometry'
import { getCardColorStyles } from '../utils/colors'

interface TemplateModalProps {
  getViewportCenterWorld: () => { x: number; y: number }
}

function TemplateMiniPreview({
  template,
  theme,
}: {
  template: BoardTemplate
  theme: ThemeMode
}) {
  const bounds = getNodesBoundingBox(template.nodes)
  if (!bounds) {
    return (
      <div className="flex h-28 items-center justify-center rounded-lg bg-(--ob-canvas-bg) text-xs text-(--ob-text-muted)">
        Leere Vorlage
      </div>
    )
  }

  const W = 280
  const H = 116
  const PAD = 14
  const scale = Math.min(
    (W - PAD * 2) / Math.max(1, bounds.width),
    (H - PAD * 2) / Math.max(1, bounds.height),
  )
  const ox = (W - bounds.width * scale) / 2 - bounds.x * scale
  const oy = (H - bounds.height * scale) / 2 - bounds.y * scale

  const nodeMap = new Map(template.nodes.map((n) => [n.id, n]))

  return (
    <div className="overflow-hidden rounded-lg border border-(--ob-border) bg-(--ob-canvas-bg)">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-28 w-full">
        {/* Mindmap branch curves */}
        {template.nodes.map((node) => {
          if (node.type !== 'mindmap' || !node.parentId) return null
          const parent = nodeMap.get(node.parentId)
          if (!parent) return null
          const pCx = parent.x + parent.width / 2
          const cCx = node.x + node.width / 2
          const goesRight = cCx >= pCx
          const sx = (goesRight ? parent.x + parent.width : parent.x) * scale + ox
          const sy = (parent.y + parent.height / 2) * scale + oy
          const ex = (goesRight ? node.x : node.x + node.width) * scale + ox
          const ey = (node.y + node.height / 2) * scale + oy
          const span = Math.max(8, Math.abs(ex - sx) * 0.52)
          const dir = goesRight ? 1 : -1
          const c = getCardColorStyles(node.color, theme)
          return (
            <path
              key={`mm_${parent.id}_${node.id}`}
              d={`M ${sx} ${sy} C ${sx + dir * span} ${sy}, ${ex - dir * span} ${ey}, ${ex} ${ey}`}
              fill="none"
              stroke={c.accent}
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          )
        })}

        {/* Standard Edges */}
        {template.edges.map((edge) => {
          const s = nodeMap.get(edge.sourceNodeId)
          const t = nodeMap.get(edge.targetNodeId)
          if (!s || !t) return null
          const sx = (s.x + s.width / 2) * scale + ox
          const sy = (s.y + s.height / 2) * scale + oy
          const tx = (t.x + t.width / 2) * scale + ox
          const ty = (t.y + t.height / 2) * scale + oy
          return (
            <line
              key={edge.id}
              x1={sx}
              y1={sy}
              x2={tx}
              y2={ty}
              stroke="var(--ob-text-muted)"
              strokeWidth={1.4}
              strokeDasharray={edge.dashed ? '3 3' : undefined}
              opacity={0.7}
            />
          )
        })}

        {/* Nodes */}
        {template.nodes.map((node) => {
          const x = node.x * scale + ox
          const y = node.y * scale + oy
          const w = Math.max(10, node.width * scale)
          const h = Math.max(8, node.height * scale)

          if (node.type === 'mindmap') {
            const c = getCardColorStyles(node.color, theme)
            const isRoot = node.parentId === null
            return (
              <rect
                key={node.id}
                x={x}
                y={y}
                width={w}
                height={h}
                rx={isRoot ? Math.min(8, h / 2) : 3.5}
                fill={isRoot ? c.mindmapRootBg : c.mindmapBg}
                stroke={isRoot ? c.mindmapRootBg : c.border}
                strokeWidth={1.2}
              />
            )
          }

          if (node.type === 'card') {
            const c = getCardColorStyles(node.color, theme)
            return (
              <g key={node.id}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={3.5}
                  fill={c.bg}
                  stroke={c.border}
                  strokeWidth={1.2}
                />
                <rect
                  x={x + 1}
                  y={y + 1}
                  width={Math.max(4, w - 2)}
                  height={Math.min(7, h * 0.28)}
                  rx={2.5}
                  fill={c.headerBg}
                />
                <circle cx={x + 5.5} cy={y + 4.5} r={1.6} fill={c.accent} />
              </g>
            )
          }

          return (
            <rect
              key={node.id}
              x={x}
              y={y}
              width={w}
              height={h}
              rx={3}
              fill="var(--ob-surface)"
              stroke="var(--ob-border-strong)"
              strokeWidth={1.1}
            />
          )
        })}
      </svg>
    </div>
  )
}

export function TemplateModal({ getViewportCenterWorld }: TemplateModalProps) {
  const open = useUIStore((s) => s.templateModalOpen)
  const setOpen = useUIStore((s) => s.setTemplateModalOpen)
  const setSaveOpen = useUIStore((s) => s.setSaveTemplateModalOpen)
  const selectNodes = useUIStore((s) => s.selectNodes)
  const theme = useUIStore((s) => s.theme)
  const showToast = useUIStore((s) => s.showToast)

  const customTemplates = useBoardStore((s) => s.customTemplates)
  const getAllTemplates = useBoardStore((s) => s.getAllTemplates)
  const insertTemplateAt = useBoardStore((s) => s.insertTemplateAt)
  const removeCustomTemplate = useBoardStore((s) => s.removeCustomTemplate)

  const [query, setQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('Alle')

  const templates = useMemo(() => {
    void customTemplates
    return getAllTemplates()
  }, [customTemplates, getAllTemplates])

  const categories = useMemo(() => {
    const cats = new Set<string>(['Alle'])
    for (const tpl of templates) cats.add(tpl.category)
    return Array.from(cats)
  }, [templates])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return templates.filter((tpl) => {
      if (selectedCategory !== 'Alle' && tpl.category !== selectedCategory) return false
      if (!q) return true
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q)
      )
    })
  }, [templates, selectedCategory, query])

  if (!open) return null

  const handleInsert = async (template: BoardTemplate) => {
    const center = getViewportCenterWorld()
    const createdIds = await insertTemplateAt(template, center)
    selectNodes(createdIds)
    setOpen(false)
    showToast(`Vorlage „${template.name}“ eingefügt`, 'success')
  }

  return (
    <div
      id="template-gallery-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
    >
      <div className="ob-panel-lg ob-animate-in flex max-h-[86vh] w-[min(860px,94vw)] flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-(--ob-border) px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-(--ob-accent-soft) text-(--ob-accent)">
              <LayoutTemplate className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold">Vorlagen-Bibliothek</h2>
              <p className="text-xs text-(--ob-text-muted)">
                Standard-Layouts und eigene gespeicherte Vorlagen direkt an der aktuellen Position einfügen
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setSaveOpen(true)
              }}
              className="ob-btn ob-btn-primary h-8 shrink-0 whitespace-nowrap px-3 text-xs"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              Eigene Vorlage speichern
            </button>
            <button
              type="button"
              className="ob-btn h-8 w-8"
              onClick={() => setOpen(false)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--ob-border) px-5 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`ob-btn h-7 rounded-full px-3 text-xs ${
                  selectedCategory === cat ? 'ob-btn-active' : 'bg-(--ob-surface-subtle)'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-(--ob-text-muted)" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Vorlagen suchen …"
              className="h-8 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) pl-8 pr-3 text-xs outline-none focus:border-(--ob-accent)"
            />
          </div>
        </div>

        {/* Grid of Templates */}
        <div className="ob-scroll flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-(--ob-text-muted)">
              Keine passenden Vorlagen gefunden.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {filtered.map((tpl) => (
                <div
                  key={tpl.id}
                  className="group flex flex-col justify-between rounded-xl border border-(--ob-border) bg-(--ob-surface) p-3.5 transition-all hover:border-(--ob-accent-border) hover:shadow-md"
                >
                  <div>
                    <TemplateMiniPreview template={tpl} theme={theme} />
                    <div className="mt-3 flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h3 className="text-sm font-semibold">{tpl.name}</h3>
                          {tpl.isBuiltIn && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-(--ob-accent-soft) px-1.5 py-0.5 text-[10px] font-medium text-(--ob-accent)">
                              <Sparkles className="h-2.5 w-2.5" />
                              Standard
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-medium text-(--ob-text-muted)">
                          {tpl.category} · {tpl.nodes.length} Elemente
                        </span>
                      </div>

                      {!tpl.isBuiltIn && (
                        <button
                          type="button"
                          title="Eigene Vorlage löschen"
                          onClick={async () => {
                            await removeCustomTemplate(tpl.id)
                            showToast(`Vorlage „${tpl.name}“ gelöscht`, 'info')
                          }}
                          className="ob-btn ob-btn-danger h-7 w-7"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {tpl.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-(--ob-text-secondary)">
                        {tpl.description}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    data-insert-template={tpl.id}
                    onClick={() => void handleInsert(tpl)}
                    className="ob-btn ob-btn-primary mt-3.5 h-8 w-full text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Auf dem Board einfügen
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
