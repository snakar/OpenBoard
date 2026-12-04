import { useEffect, useMemo, useState } from 'react'
import {
  BookmarkPlus,
  Building2,
  Check,
  Globe,
  LayoutTemplate,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { BoardTemplate, TemplateScope, ThemeMode } from '../types/board'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { useAuthStore } from '../store/authStore'
import { getNodesBoundingBox } from '../canvas/geometry'
import { getCardColorStyles } from '../utils/colors'
import {
  canManageTemplate,
  createTemplateFromBoard,
  resolveTemplateScope,
} from '../templates/templateService'

type ScopeFilter = 'all' | 'global' | 'dsn' | 'private'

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

function ScopeBadge({ template }: { template: BoardTemplate }) {
  if (template.isBuiltIn) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-(--ob-accent-soft) px-1.5 py-0.5 text-[10px] font-medium text-(--ob-accent)">
        <Sparkles className="h-2.5 w-2.5" />
        Standard
      </span>
    )
  }

  const scope = resolveTemplateScope(template)
  if (scope === 'global') {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-500/12 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
        <Globe className="h-2.5 w-2.5" />
        Global
      </span>
    )
  }
  if (scope === 'dsn') {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
        <Building2 className="h-2.5 w-2.5" />
        DSN {template.dsn}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-(--ob-surface-subtle) px-1.5 py-0.5 text-[10px] font-medium text-(--ob-text-muted)">
      <Lock className="h-2.5 w-2.5" />
      Privat
    </span>
  )
}

interface EditDraft {
  id: string
  name: string
  category: string
  description: string
  scope: TemplateScope
  dsn: string
  replaceLayout: boolean
}

export function TemplateModal({ getViewportCenterWorld }: TemplateModalProps) {
  const open = useUIStore((s) => s.templateModalOpen)
  const setOpen = useUIStore((s) => s.setTemplateModalOpen)
  const setSaveOpen = useUIStore((s) => s.setSaveTemplateModalOpen)
  const selectNodes = useUIStore((s) => s.selectNodes)
  const selectedNodeIds = useUIStore((s) => s.selectedNodeIds)
  const theme = useUIStore((s) => s.theme)
  const showToast = useUIStore((s) => s.showToast)

  const doc = useBoardStore((s) => s.document)
  const customTemplates = useBoardStore((s) => s.customTemplates)
  const getAllTemplates = useBoardStore((s) => s.getAllTemplates)
  const insertTemplateAt = useBoardStore((s) => s.insertTemplateAt)
  const saveTemplate = useBoardStore((s) => s.saveTemplate)
  const removeCustomTemplate = useBoardStore((s) => s.removeCustomTemplate)
  const refreshTemplates = useBoardStore((s) => s.refreshTemplates)

  const authUser = useAuthStore((s) => s.user)
  const cloudEnabled = useAuthStore((s) => s.cloudEnabled)
  const localBypass = useAuthStore((s) => s.localBypass)
  const refreshServerProfile = useAuthStore((s) => s.refreshServerProfile)

  const isCloud = Boolean(cloudEnabled && authUser && !localBypass)
  const isGlobalAdmin = Boolean(isCloud && authUser?.isGlobalAdmin)
  const isSiteAdmin = Boolean(isCloud && authUser?.isSiteAdmin)
  const userDsn = authUser?.dsn ?? null

  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all')
  const [dsnSubFilter, setDsnSubFilter] = useState<string>('ALL')
  const [query, setQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('Alle')
  const [editing, setEditing] = useState<EditDraft | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      if (isCloud) {
        void refreshServerProfile()
      }
      void refreshTemplates()
    }
  }, [open, isCloud, refreshServerProfile, refreshTemplates])

  // Visible templates filtered by OIDC DSN on client as well (mirrors Postgres RLS)
  const templates = useMemo(() => {
    void customTemplates
    const all = getAllTemplates()
    if (!isCloud) return all
    return all.filter((tpl) => {
      const scope = resolveTemplateScope(tpl)
      if (scope === 'global') return true
      if (scope === 'dsn') {
        if (isGlobalAdmin) return true
        return Boolean(userDsn && tpl.dsn && tpl.dsn === userDsn)
      }
      return !tpl.ownerId || tpl.ownerId === authUser?.id
    })
  }, [customTemplates, getAllTemplates, isCloud, isGlobalAdmin, userDsn, authUser?.id])

  const counts = useMemo(() => {
    let globalCount = 0
    let dsnCount = 0
    let privateCount = 0
    for (const tpl of templates) {
      const s = resolveTemplateScope(tpl)
      if (s === 'global') globalCount += 1
      else if (s === 'dsn') dsnCount += 1
      else privateCount += 1
    }
    return {
      all: templates.length,
      global: globalCount,
      dsn: dsnCount,
      private: privateCount,
    }
  }, [templates])

  // Distinct DSNs visible (useful for Global Admins browsing multiple Studienseminare)
  const availableDsns = useMemo(() => {
    const set = new Set<string>()
    for (const tpl of templates) {
      if (resolveTemplateScope(tpl) === 'dsn' && tpl.dsn) {
        set.add(tpl.dsn)
      }
    }
    return Array.from(set).sort()
  }, [templates])

  const scopeFiltered = useMemo(() => {
    return templates.filter((tpl) => {
      const s = resolveTemplateScope(tpl)
      if (scopeFilter !== 'all' && s !== scopeFilter) return false
      if (
        scopeFilter === 'dsn' &&
        isGlobalAdmin &&
        dsnSubFilter !== 'ALL' &&
        tpl.dsn !== dsnSubFilter
      ) {
        return false
      }
      return true
    })
  }, [templates, scopeFilter, isGlobalAdmin, dsnSubFilter])

  const categories = useMemo(() => {
    const cats = new Set<string>(['Alle'])
    for (const tpl of scopeFiltered) cats.add(tpl.category)
    return Array.from(cats)
  }, [scopeFiltered])

  const activeCategory = categories.includes(selectedCategory) ? selectedCategory : 'Alle'

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return scopeFiltered.filter((tpl) => {
      if (activeCategory !== 'Alle' && tpl.category !== activeCategory) return false
      if (!q) return true
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q) ||
        (tpl.dsn ?? '').toLowerCase().includes(q)
      )
    })
  }, [scopeFiltered, activeCategory, query])

  if (!open) return null

  const boardNodeCount = Object.keys(doc.nodes).length
  const selectedBoardCount = selectedNodeIds.filter((id) => Boolean(doc.nodes[id])).length

  const handleInsert = async (template: BoardTemplate) => {
    const center = getViewportCenterWorld()
    const createdIds = await insertTemplateAt(template, center)
    selectNodes(createdIds)
    setOpen(false)
    showToast(`Vorlage „${template.name}“ eingefügt`, 'success')
  }

  const startEditing = (tpl: BoardTemplate) => {
    setConfirmDeleteId(null)
    setEditing({
      id: tpl.id,
      name: tpl.name,
      category: tpl.category,
      description: tpl.description,
      scope: resolveTemplateScope(tpl),
      dsn: tpl.dsn ?? userDsn ?? '',
      replaceLayout: false,
    })
  }

  const handleSaveEdit = async (orig: BoardTemplate) => {
    if (!editing || savingEdit) return
    const nextName = editing.name.trim()
    if (!nextName) return
    const nextScope: TemplateScope = isCloud ? editing.scope : 'private'
    const nextDsn =
      nextScope === 'dsn'
        ? (isGlobalAdmin ? editing.dsn.trim() : (userDsn ?? orig.dsn ?? '').trim())
        : null
    if (nextScope === 'dsn' && !nextDsn) {
      showToast('Bitte eine Dienststellennummer (DSN) angeben.', 'error')
      return
    }

    setSavingEdit(true)
    try {
      let nextNodes = orig.nodes
      let nextEdges = orig.edges
      let nextAssets = orig.assets

      if (editing.replaceLayout && boardNodeCount > 0) {
        const snapshot = await createTemplateFromBoard(
          doc,
          selectedBoardCount > 0 ? selectedNodeIds : [],
          {
            name: nextName,
            description: editing.description,
            category: editing.category,
          },
        )
        nextNodes = snapshot.nodes
        nextEdges = snapshot.edges
        nextAssets = snapshot.assets
      }

      const updated: BoardTemplate = {
        ...orig,
        name: nextName,
        category: editing.category.trim() || 'Eigene Vorlagen',
        description: editing.description.trim(),
        scope: nextScope,
        dsn: nextDsn,
        nodes: nextNodes,
        edges: nextEdges,
        assets: nextAssets,
        updatedAt: Date.now(),
      }
      await saveTemplate(updated)
      setEditing(null)
      showToast(`Vorlage „${updated.name}“ aktualisiert`, 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Vorlage konnte nicht aktualisiert werden',
        'error',
      )
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDelete = async (tpl: BoardTemplate) => {
    try {
      await removeCustomTemplate(tpl.id)
      setConfirmDeleteId(null)
      if (editing?.id === tpl.id) setEditing(null)
      showToast(`Vorlage „${tpl.name}“ gelöscht`, 'info')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Vorlage konnte nicht gelöscht werden',
        'error',
      )
    }
  }

  return (
    <div
      id="template-gallery-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
    >
      <div className="ob-panel-lg ob-animate-in flex max-h-[88vh] w-[min(920px,95vw)] flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--ob-border) px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-(--ob-accent-soft) text-(--ob-accent)">
              <LayoutTemplate className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold">
                  {isGlobalAdmin || isSiteAdmin
                    ? 'Vorlagen & Verwaltung'
                    : 'Vorlagen-Bibliothek'}
                </h2>

                {isCloud && userDsn && (
                  <span
                    id="template-user-dsn-badge"
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400"
                    title="Über Authentik OIDC übertragene Dienststellennummer (DSN)"
                  >
                    <Building2 className="h-3 w-3" />
                    DSN {userDsn}
                  </span>
                )}

                {isGlobalAdmin && (
                  <span
                    id="template-role-global-admin"
                    className="inline-flex items-center gap-1 rounded-full bg-indigo-500/12 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400"
                    title="Authentik-Gruppe „authentik Admins“ – darf globale & Standort-Vorlagen verwalten"
                  >
                    <Shield className="h-3 w-3" />
                    Global-Admin
                  </span>
                )}

                {isSiteAdmin && !isGlobalAdmin && (
                  <span
                    id="template-role-site-admin"
                    className="inline-flex items-center gap-1 rounded-full bg-(--ob-accent-soft) px-2 py-0.5 text-[10.5px] font-semibold text-(--ob-accent)"
                    title="Authentik-Attribut „openboard-admin“ – darf Vorlagen für die eigene Dienststelle verwalten"
                  >
                    <Shield className="h-3 w-3" />
                    Standort-Admin
                  </span>
                )}
              </div>
              <p className="text-xs text-(--ob-text-muted)">
                {isGlobalAdmin
                  ? 'Globale Vorlagen für alle Standorte sowie Studienseminar-Layouts verwalten und einfügen'
                  : isSiteAdmin
                    ? userDsn
                      ? `Vorlagen für Dienststelle DSN ${userDsn} erstellen, bearbeiten & direkt einfügen`
                      : 'Globale & eigene Vorlagen einfügen (Standort-Verwaltung erfordert hinterlegte DSN)'
                    : 'Globale Layouts, Vorlagen deines Studienseminars und eigene Vorlagen einfügen'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              id="open-save-template-from-gallery"
              type="button"
              onClick={() => {
                setOpen(false)
                setSaveOpen(true)
              }}
              className="ob-btn ob-btn-primary h-8 shrink-0 whitespace-nowrap px-3 text-xs"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              {isGlobalAdmin || (isSiteAdmin && userDsn)
                ? 'Vorlage erstellen'
                : 'Eigene Vorlage speichern'}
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

        {/* Scope Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-(--ob-border) bg-(--ob-surface-subtle)/40 px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Alle (${counts.all})`, icon: null },
                { id: 'global', label: `Global (${counts.global})`, icon: Globe },
                ...(isCloud
                  ? [
                      {
                        id: 'dsn' as const,
                        label: isGlobalAdmin
                          ? `Studienseminare (${counts.dsn})`
                          : userDsn
                            ? `Studienseminar ${userDsn} (${counts.dsn})`
                            : `Studienseminar (${counts.dsn})`,
                        icon: Building2,
                      },
                    ]
                  : []),
                { id: 'private', label: `Privat (${counts.private})`, icon: Lock },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-template-scope-tab={tab.id}
                  onClick={() => {
                    setScopeFilter(tab.id)
                    setSelectedCategory('Alle')
                  }}
                  className={`ob-btn h-7 rounded-full px-3 text-xs ${
                    scopeFilter === tab.id ? 'ob-btn-active' : 'bg-(--ob-surface)'
                  }`}
                >
                  {Icon && <Icon className="h-3 w-3" />}
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-(--ob-text-muted)" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Vorlagen oder DSN suchen …"
              className="h-8 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface) pl-8 pr-3 text-xs outline-none focus:border-(--ob-accent)"
            />
          </div>
        </div>

        {/* Category Chips + optional Global-Admin DSN Filter */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--ob-border) px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`ob-btn h-6 rounded-full px-2.5 text-[11px] ${
                  activeCategory === cat ? 'ob-btn-active' : 'bg-(--ob-surface-subtle)'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {scopeFilter === 'dsn' && isGlobalAdmin && availableDsns.length > 1 && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-(--ob-text-muted)">DSN:</span>
              <select
                value={dsnSubFilter}
                onChange={(e) => setDsnSubFilter(e.target.value)}
                className="h-6 rounded-md border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-2 font-mono text-[11px] outline-none focus:border-(--ob-accent)"
              >
                <option value="ALL">Alle ({availableDsns.length})</option>
                {availableDsns.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Missing DSN hint for Site-Admin on Studienseminar tab */}
        {isCloud && scopeFilter === 'dsn' && !userDsn && !isGlobalAdmin && (
          <div className="mx-5 mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            In deinem Authentik-Profil ist aktuell keine Dienststellennummer (
            <code className="font-mono">dsn</code>) hinterlegt. Sobald deine DSN übermittelt
            wird, erscheinen hier automatisch die Vorlagen deines Studienseminars.
          </div>
        )}

        {/* Grid of Templates */}
        <div className="ob-scroll flex-1 overflow-y-auto p-5">
          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm text-(--ob-text-muted)">
                {scopeFilter === 'dsn' && userDsn
                  ? `Für Dienststelle DSN ${userDsn} sind noch keine Vorlagen angelegt.`
                  : 'Keine passenden Vorlagen gefunden.'}
              </p>
              {scopeFilter === 'dsn' && (isGlobalAdmin || (isSiteAdmin && userDsn)) && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false)
                    setSaveOpen(true)
                  }}
                  className="ob-btn ob-btn-primary mt-3 h-8 px-3.5 text-xs"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  Erste Standort-Vorlage anlegen
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {filtered.map((tpl) => {
                const manageable = canManageTemplate(tpl, authUser, isCloud)
                const isEditingCard = editing?.id === tpl.id
                const isConfirmingDelete = confirmDeleteId === tpl.id
                const tplScope = resolveTemplateScope(tpl)

                if (isEditingCard && editing) {
                  return (
                    <div
                      key={tpl.id}
                      data-template-edit-card={tpl.id}
                      className="flex flex-col gap-2.5 rounded-xl border-2 border-(--ob-accent) bg-(--ob-surface) p-3.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-(--ob-accent)">
                          Vorlage bearbeiten
                        </span>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="ob-btn h-6 w-6"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <input
                        type="text"
                        value={editing.name}
                        onChange={(e) =>
                          setEditing({ ...editing, name: e.target.value })
                        }
                        onKeyDown={(e) => e.stopPropagation()}
                        placeholder="Name der Vorlage"
                        className="h-8 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-2.5 text-xs font-medium outline-none focus:border-(--ob-accent)"
                      />

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={editing.category}
                          onChange={(e) =>
                            setEditing({ ...editing, category: e.target.value })
                          }
                          onKeyDown={(e) => e.stopPropagation()}
                          placeholder="Kategorie"
                          className="h-8 rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-2.5 text-xs outline-none focus:border-(--ob-accent)"
                        />

                        {isCloud && (isGlobalAdmin || (isSiteAdmin && userDsn)) && (
                          <select
                            data-edit-template-scope={tpl.id}
                            value={editing.scope}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                scope: e.target.value as TemplateScope,
                                dsn:
                                  e.target.value === 'dsn'
                                    ? editing.dsn || userDsn || ''
                                    : editing.dsn,
                              })
                            }
                            className="h-8 rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-2 text-xs outline-none focus:border-(--ob-accent)"
                          >
                            {isGlobalAdmin && <option value="global">Global</option>}
                            {(isGlobalAdmin || (isSiteAdmin && userDsn)) && (
                              <option value="dsn">
                                {isGlobalAdmin
                                  ? 'Studienseminar (DSN)'
                                  : `DSN ${userDsn}`}
                              </option>
                            )}
                            {(!tpl.ownerId || tpl.ownerId === authUser?.id) && (
                              <option value="private">Privat</option>
                            )}
                          </select>
                        )}
                      </div>

                      {isCloud && editing.scope === 'dsn' && isGlobalAdmin && (
                        <input
                          type="text"
                          value={editing.dsn}
                          onChange={(e) =>
                            setEditing({ ...editing, dsn: e.target.value })
                          }
                          onKeyDown={(e) => e.stopPropagation()}
                          placeholder="Dienststellennummer (DSN), z. B. 04123"
                          className="h-8 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-2.5 font-mono text-xs outline-none focus:border-(--ob-accent)"
                        />
                      )}

                      <textarea
                        rows={2}
                        value={editing.description}
                        onChange={(e) =>
                          setEditing({ ...editing, description: e.target.value })
                        }
                        onKeyDown={(e) => e.stopPropagation()}
                        placeholder="Kurzbeschreibung (optional)"
                        className="w-full resize-none rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) p-2 text-xs outline-none focus:border-(--ob-accent)"
                      />

                      {boardNodeCount > 0 && (
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-(--ob-surface-subtle) px-2.5 py-1.5 text-[11px] text-(--ob-text-secondary)">
                          <input
                            type="checkbox"
                            checked={editing.replaceLayout}
                            onChange={(e) =>
                              setEditing({ ...editing, replaceLayout: e.target.checked })
                            }
                            className="accent-(--ob-accent)"
                          />
                          <RefreshCw className="h-3 w-3 shrink-0 text-(--ob-accent)" />
                          <span>
                            Inhalt mit{' '}
                            {selectedBoardCount > 0
                              ? `aktueller Auswahl (${selectedBoardCount})`
                              : `aktuellem Board (${boardNodeCount})`}{' '}
                            überschreiben
                          </span>
                        </label>
                      )}

                      <div className="flex justify-end gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="ob-btn h-7 px-2.5 text-xs"
                        >
                          Abbrechen
                        </button>
                        <button
                          type="button"
                          data-save-template-edit={tpl.id}
                          disabled={savingEdit || !editing.name.trim()}
                          onClick={() => void handleSaveEdit(tpl)}
                          className="ob-btn ob-btn-primary h-7 px-3 text-xs"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {savingEdit ? 'Speichere …' : 'Speichern'}
                        </button>
                      </div>
                    </div>
                  )
                }

                return (
                  <div
                    key={tpl.id}
                    data-template-card={tpl.id}
                    className="group flex flex-col justify-between rounded-xl border border-(--ob-border) bg-(--ob-surface) p-3.5 transition-all hover:border-(--ob-accent-border) hover:shadow-md"
                  >
                    <div>
                      <TemplateMiniPreview template={tpl} theme={theme} />
                      <div className="mt-3 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="truncate text-sm font-semibold">{tpl.name}</h3>
                            <ScopeBadge template={tpl} />
                          </div>
                          <span className="block truncate text-[11px] font-medium text-(--ob-text-muted)">
                            {tpl.category} · {tpl.nodes.length} Elemente
                            {tplScope !== 'private' && !tpl.isBuiltIn && tpl.createdByName
                              ? ` · von ${tpl.createdByName}`
                              : ''}
                          </span>
                        </div>

                        {manageable && (
                          <div className="flex shrink-0 items-center gap-1">
                            {isConfirmingDelete ? (
                              <>
                                <button
                                  type="button"
                                  data-confirm-delete-template={tpl.id}
                                  onClick={() => void handleDelete(tpl)}
                                  className="ob-btn h-7 bg-red-600 px-2 text-[11px] font-semibold text-white hover:bg-red-700"
                                >
                                  Löschen
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="ob-btn h-7 px-1.5 text-[11px]"
                                >
                                  Abbruch
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  data-edit-template={tpl.id}
                                  title="Vorlage bearbeiten / aktualisieren"
                                  onClick={() => startEditing(tpl)}
                                  className="ob-btn h-7 w-7"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  data-delete-template={tpl.id}
                                  title="Vorlage löschen"
                                  onClick={() => setConfirmDeleteId(tpl.id)}
                                  className="ob-btn ob-btn-danger h-7 w-7"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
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
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
