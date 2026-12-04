import { useEffect, useMemo, useState } from 'react'
import {
  Building2,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  LayoutTemplate,
  Link2,
  Lock,
  Pencil,
  Search,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import type { BoardShareLink, SharedTemplateSummary } from '../types/board'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { useAuthStore } from '../store/authStore'
import {
  buildShareUrl,
  deleteBoardShareLink,
  isShareLinkExpired,
  listAllMyShareLinks,
  listMyOwnedTemplates,
  setBoardTeamShared,
  updateBoardShareLink,
} from '../services/shareService'
import {
  formatDateTimeDE,
  fromDateTimeLocalValue,
  getExpiryStatus,
  toDateTimeLocalValue,
} from '../utils/dateFormat'

type OverviewTab = 'all' | 'links' | 'boards' | 'templates'
type LinkStatusFilter = 'all' | 'active' | 'expired'

interface SharedOverviewModalProps {
  onZoomToFit: () => void
}

export function SharedOverviewModal({ onZoomToFit }: SharedOverviewModalProps) {
  const open = useUIStore((s) => s.sharedOverviewOpen)
  if (!open) return null
  return <SharedOverviewDialog onZoomToFit={onZoomToFit} />
}

function SharedOverviewDialog({ onZoomToFit }: SharedOverviewModalProps) {
  const boards = useBoardStore((s) => s.boards)
  const switchBoard = useBoardStore((s) => s.switchBoard)
  const refreshBoardsList = useBoardStore((s) => s.refreshBoardsList)

  const setOpen = useUIStore((s) => s.setSharedOverviewOpen)
  const setTemplateModalOpen = useUIStore((s) => s.setTemplateModalOpen)
  const setLastBoardId = useUIStore((s) => s.setLastBoardId)
  const clearSelection = useUIStore((s) => s.clearSelection)
  const showToast = useUIStore((s) => s.showToast)

  const authUser = useAuthStore((s) => s.user)
  const cloudEnabled = useAuthStore((s) => s.cloudEnabled)
  const localBypass = useAuthStore((s) => s.localBypass)

  const isCloud = Boolean(cloudEnabled && authUser && !localBypass)

  const [tab, setTab] = useState<OverviewTab>('all')
  const [statusFilter, setStatusFilter] = useState<LinkStatusFilter>('all')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(isCloud)
  const [error, setError] = useState<string | null>(null)

  const [links, setLinks] = useState<BoardShareLink[]>([])
  const [templates, setTemplates] = useState<SharedTemplateSummary[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null)
  const [editingDateStr, setEditingDateStr] = useState('')

  useEffect(() => {
    if (!isCloud || !authUser) return
    let alive = true
    Promise.all([
      listAllMyShareLinks(authUser.id),
      listMyOwnedTemplates(authUser.id),
      refreshBoardsList(),
    ])
      .then(([fetchedLinks, fetchedTemplates]) => {
        if (!alive) return
        setLinks(fetchedLinks)
        setTemplates(fetchedTemplates)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setError(
          err instanceof Error
            ? err.message
            : 'Freigabe-Übersicht konnte nicht geladen werden.',
        )
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [authUser, isCloud, refreshBoardsList])

  const sharedTeamBoards = useMemo(
    () =>
      boards.filter(
        (b) => b.isShared && (!authUser || !b.ownerId || b.ownerId === authUser.id),
      ),
    [boards, authUser],
  )

  const activeLinksCount = useMemo(
    () => links.filter((l) => !isShareLinkExpired(l)).length,
    [links],
  )
  const expiredLinksCount = links.length - activeLinksCount
  const sharedTemplatesCount = useMemo(
    () => templates.filter((t) => t.isShared).length,
    [templates],
  )

  const q = query.trim().toLowerCase()

  const filteredLinks = useMemo(() => {
    return links.filter((l) => {
      const expired = isShareLinkExpired(l)
      if (statusFilter === 'active' && expired) return false
      if (statusFilter === 'expired' && !expired) return false
      if (!q) return true
      return (
        (l.boardTitle ?? '').toLowerCase().includes(q) ||
        l.label.toLowerCase().includes(q)
      )
    })
  }, [links, statusFilter, q])

  const filteredTeamBoards = useMemo(() => {
    if (!q) return sharedTeamBoards
    return sharedTeamBoards.filter((b) => b.title.toLowerCase().includes(q))
  }, [sharedTeamBoards, q])

  const filteredTemplates = useMemo(() => {
    if (!q) return templates
    return templates.filter(
      (t) =>
        t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q),
    )
  }, [templates, q])

  const handleOpenBoard = async (boardId: string) => {
    await switchBoard(boardId)
    setLastBoardId(boardId)
    clearSelection()
    setOpen(false)
    requestAnimationFrame(onZoomToFit)
  }

  const handleCopyLink = async (link: BoardShareLink) => {
    try {
      await navigator.clipboard.writeText(buildShareUrl(link.token))
      setCopiedId(link.id)
      showToast('Freigabe-Link kopiert', 'success')
      window.setTimeout(() => setCopiedId((c) => (c === link.id ? null : c)), 1800)
    } catch {
      showToast('Link konnte nicht kopiert werden', 'error')
    }
  }

  const handleDeleteLink = async (linkId: string) => {
    try {
      await deleteBoardShareLink(linkId)
      setLinks((prev) => prev.filter((l) => l.id !== linkId))
      showToast('Freigabe-Link entfernt', 'info')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.')
    }
  }

  const handleCleanupExpired = async () => {
    const expired = links.filter(isShareLinkExpired)
    for (const item of expired) {
      await deleteBoardShareLink(item.id)
    }
    setLinks((prev) => prev.filter((l) => !isShareLinkExpired(l)))
    showToast(`${expired.length} abgelaufene Links entfernt`, 'success')
  }

  const handleUpdateExpiry = async (linkId: string, nextExpiresAt: number | null) => {
    if (nextExpiresAt !== null && nextExpiresAt <= Date.now()) {
      setError('Das neue Ablaufdatum muss in der Zukunft liegen.')
      return
    }
    try {
      const updated = await updateBoardShareLink(linkId, { expiresAt: nextExpiresAt })
      setLinks((prev) => prev.map((l) => (l.id === linkId ? updated : l)))
      setEditingLinkId(null)
      setError(null)
      showToast('Ablaufdatum aktualisiert', 'success')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.')
    }
  }

  const handleRevokeTeamBoard = async (boardId: string) => {
    try {
      await setBoardTeamShared(boardId, false)
      await refreshBoardsList()
      showToast('Team-Freigabe beendet', 'info')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Freigabe konnte nicht geändert werden.')
    }
  }

  return (
    <div
      id="shared-overview-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
    >
      <div className="ob-panel-lg ob-animate-in flex max-h-[88vh] w-[min(900px,95vw)] flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-(--ob-border) px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-(--ob-accent-soft) text-(--ob-accent)">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold">Meine geteilten Inhalte</h2>
              <p className="text-xs text-(--ob-text-muted)">
                Zentrale Übersicht über alle Linkfreigaben, Ablaufdaten, Team-Boards &amp; geteilten Vorlagen
              </p>
            </div>
          </div>
          <button
            type="button"
            className="ob-btn h-8 w-8"
            onClick={() => setOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isCloud ? (
          <div className="p-8 text-center text-sm text-(--ob-text-muted)">
            Melde dich über Authentik SSO (Supabase Cloud) an, um Linkfreigaben und
            geteilte Inhalte zu verwalten.
          </div>
        ) : (
          <>
            {/* Compact KPI Overview Strip */}
            <div className="grid grid-cols-2 gap-2.5 border-b border-(--ob-border) bg-(--ob-surface-subtle)/40 px-5 py-3 sm:grid-cols-4">
              <div className="rounded-xl border border-(--ob-border) bg-(--ob-surface) px-3 py-2">
                <div className="text-[11px] text-(--ob-text-muted)">Aktive Links</div>
                <div className="mt-0.5 text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {activeLinksCount}
                </div>
              </div>
              <div className="rounded-xl border border-(--ob-border) bg-(--ob-surface) px-3 py-2">
                <div className="text-[11px] text-(--ob-text-muted)">Abgelaufen</div>
                <div className="mt-0.5 text-lg font-bold text-red-600 dark:text-red-400">
                  {expiredLinksCount}
                </div>
              </div>
              <div className="rounded-xl border border-(--ob-border) bg-(--ob-surface) px-3 py-2">
                <div className="text-[11px] text-(--ob-text-muted)">Team-Boards</div>
                <div className="mt-0.5 text-lg font-bold text-(--ob-accent)">
                  {sharedTeamBoards.length}
                </div>
              </div>
              <div className="rounded-xl border border-(--ob-border) bg-(--ob-surface) px-3 py-2">
                <div className="text-[11px] text-(--ob-text-muted)">Geteilte Vorlagen</div>
                <div className="mt-0.5 text-lg font-bold text-(--ob-text)">
                  {sharedTemplatesCount}
                </div>
              </div>
            </div>

            {/* Filter Tabs & Search */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-(--ob-border) px-5 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Alle' },
                    { id: 'links', label: `Linkfreigaben (${links.length})` },
                    { id: 'boards', label: `Team-Boards (${sharedTeamBoards.length})` },
                    { id: 'templates', label: `Vorlagen (${templates.length})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`ob-btn h-7 rounded-full px-3 text-xs ${
                      tab === item.id ? 'ob-btn-active' : 'bg-(--ob-surface-subtle)'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-(--ob-text-muted)" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  placeholder="Nach Titel oder Label suchen …"
                  className="h-8 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) pl-8 pr-3 text-xs outline-none focus:border-(--ob-accent)"
                />
              </div>
            </div>

            {/* Main Content */}
            <div className="ob-scroll flex-1 space-y-6 overflow-y-auto p-5">
              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
                  {error}
                </div>
              )}

              {loading ? (
                <div className="py-12 text-center text-sm text-(--ob-text-muted)">
                  Lade deine geteilten Inhalte …
                </div>
              ) : (
                <>
                  {/* Section 1: Linkfreigaben */}
                  {(tab === 'all' || tab === 'links') && (
                    <section>
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Link2 className="h-4 w-4 text-(--ob-accent)" />
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-(--ob-text-muted)">
                            Linkfreigaben ({filteredLinks.length})
                          </h3>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <div className="flex items-center rounded-lg bg-(--ob-surface-subtle) p-0.5">
                            {(
                              [
                                { id: 'all', label: 'Alle' },
                                { id: 'active', label: 'Aktiv' },
                                { id: 'expired', label: 'Abgelaufen' },
                              ] as const
                            ).map((sf) => (
                              <button
                                key={sf.id}
                                type="button"
                                onClick={() => setStatusFilter(sf.id)}
                                className={`ob-btn h-6 rounded-md px-2 text-[11px] ${
                                  statusFilter === sf.id ? 'ob-btn-active' : ''
                                }`}
                              >
                                {sf.label}
                              </button>
                            ))}
                          </div>

                          {expiredLinksCount > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleCleanupExpired()}
                              className="ob-btn ob-btn-danger h-7 px-2 text-[11px]"
                            >
                              <Trash2 className="h-3 w-3" />
                              Abgelaufene entfernen
                            </button>
                          )}
                        </div>
                      </div>

                      {filteredLinks.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-(--ob-border-strong) py-6 text-center text-xs text-(--ob-text-muted)">
                          Keine passenden Linkfreigaben vorhanden. Über „Teilen“ in der oberen
                          Leiste kannst du neue Links mit Ablaufdatum anlegen.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {filteredLinks.map((link) => {
                            const status = getExpiryStatus(link.expiresAt)
                            const isEditing = editingLinkId === link.id
                            return (
                              <div
                                key={link.id}
                                className="rounded-xl border border-(--ob-border) bg-(--ob-surface) p-3.5 transition-colors hover:border-(--ob-border-strong)"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => void handleOpenBoard(link.boardId)}
                                        className="inline-flex items-center gap-1 text-sm font-semibold text-(--ob-text) hover:text-(--ob-accent)"
                                      >
                                        <span className="truncate">
                                          {link.boardTitle || 'Board'}
                                        </span>
                                        <ExternalLink className="h-3 w-3 opacity-60" />
                                      </button>

                                      {link.label && (
                                        <span className="rounded-md bg-(--ob-accent-soft) px-2 py-0.5 text-[11px] font-medium text-(--ob-accent)">
                                          {link.label}
                                        </span>
                                      )}

                                      <span className="inline-flex items-center gap-1 rounded-full bg-(--ob-surface-subtle) px-2 py-0.5 text-[10.5px] font-medium text-(--ob-text-secondary)">
                                        {link.accessLevel === 'edit' ? (
                                          <>
                                            <Pencil className="h-2.5 w-2.5" />
                                            Bearbeiten
                                          </>
                                        ) : (
                                          <>
                                            <Eye className="h-2.5 w-2.5" />
                                            Nur Lesen
                                          </>
                                        )}
                                      </span>

                                      <span className="inline-flex items-center gap-1 rounded-full bg-(--ob-surface-subtle) px-2 py-0.5 text-[10.5px] font-medium text-(--ob-text-secondary)">
                                        {link.requireAuth ? (
                                          <>
                                            <Shield className="h-2.5 w-2.5" />
                                            Authentik-Login
                                          </>
                                        ) : (
                                          <>
                                            <Globe className="h-2.5 w-2.5" />
                                            Gast-Link
                                          </>
                                        )}
                                      </span>
                                    </div>

                                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-(--ob-text-muted)">
                                      {status === 'unlimited' && (
                                        <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                                          <Clock className="h-3 w-3" />
                                          Unbegrenzt gültig
                                        </span>
                                      )}
                                      {status === 'active' && link.expiresAt && (
                                        <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                                          <Calendar className="h-3 w-3" />
                                          Gültig bis {formatDateTimeDE(link.expiresAt)}
                                        </span>
                                      )}
                                      {status === 'expiring_soon' && link.expiresAt && (
                                        <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                                          <Clock className="h-3 w-3" />
                                          Läuft bald ab: {formatDateTimeDE(link.expiresAt)}
                                        </span>
                                      )}
                                      {status === 'expired' && link.expiresAt && (
                                        <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
                                          <Clock className="h-3 w-3" />
                                          Abgelaufen am {formatDateTimeDE(link.expiresAt)}
                                        </span>
                                      )}
                                      <span>
                                        Erstellt: {formatDateTimeDE(link.createdAt)}
                                      </span>
                                      {link.lastAccessedAt && (
                                        <span>
                                          Letzter Zugriff: {formatDateTimeDE(link.lastAccessedAt)}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={status === 'expired'}
                                      onClick={() => void handleCopyLink(link)}
                                      className="ob-btn h-7 px-2.5 text-xs"
                                    >
                                      {copiedId === link.id ? (
                                        <>
                                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                                          Kopiert
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3.5 w-3.5" />
                                          Kopieren
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      title="Ablaufdatum ändern"
                                      onClick={() => {
                                        if (isEditing) {
                                          setEditingLinkId(null)
                                        } else {
                                          setEditingLinkId(link.id)
                                          setEditingDateStr(
                                            toDateTimeLocalValue(
                                              link.expiresAt && link.expiresAt > Date.now()
                                                ? link.expiresAt
                                                : Date.now() + 7 * 24 * 60 * 60 * 1000,
                                            ),
                                          )
                                        }
                                      }}
                                      className={`ob-btn h-7 px-2 text-xs ${
                                        isEditing ? 'ob-btn-active' : ''
                                      }`}
                                    >
                                      <Calendar className="h-3.5 w-3.5" />
                                      Datum
                                    </button>
                                    <button
                                      type="button"
                                      title="Link unwiderruflich entfernen"
                                      onClick={() => void handleDeleteLink(link.id)}
                                      className="ob-btn ob-btn-danger h-7 px-2 text-xs"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                      Entfernen
                                    </button>
                                  </div>
                                </div>

                                {isEditing && (
                                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-(--ob-border) pt-3">
                                    <span className="text-[11px] font-medium text-(--ob-text-secondary)">
                                      Neues Ablaufdatum:
                                    </span>
                                    <input
                                      type="datetime-local"
                                      value={editingDateStr}
                                      onChange={(e) => setEditingDateStr(e.target.value)}
                                      onKeyDown={(e) => e.stopPropagation()}
                                      className="h-7 rounded-md border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-2 text-xs outline-none focus:border-(--ob-accent)"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleUpdateExpiry(
                                          link.id,
                                          fromDateTimeLocalValue(editingDateStr),
                                        )
                                      }
                                      className="ob-btn ob-btn-primary h-7 px-3 text-xs"
                                    >
                                      Übernehmen
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleUpdateExpiry(link.id, null)}
                                      className="ob-btn h-7 px-2.5 text-xs"
                                    >
                                      Unbegrenzt
                                    </button>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Section 2: Team-Boards */}
                  {(tab === 'all' || tab === 'boards') && (
                    <section>
                      <div className="mb-2.5 flex items-center gap-2">
                        <Users className="h-4 w-4 text-(--ob-accent)" />
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-(--ob-text-muted)">
                          Im Authentik-Team geteilte Boards ({filteredTeamBoards.length})
                        </h3>
                      </div>

                      {filteredTeamBoards.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-(--ob-border-strong) py-5 text-center text-xs text-(--ob-text-muted)">
                          Aktuell keine Boards global fürs Authentik-Team freigegeben.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {filteredTeamBoards.map((board) => (
                            <div
                              key={board.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--ob-border) bg-(--ob-surface) px-3.5 py-2.5"
                            >
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => void handleOpenBoard(board.id)}
                                  className="inline-flex items-center gap-1.5 text-sm font-semibold hover:text-(--ob-accent)"
                                >
                                  <span className="truncate">{board.title}</span>
                                  <ExternalLink className="h-3 w-3 opacity-60" />
                                </button>
                                <div className="text-[11px] text-(--ob-text-muted)">
                                  {board.nodeCount} Elemente · Aktualisiert:{' '}
                                  {formatDateTimeDE(board.updatedAt)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleRevokeTeamBoard(board.id)}
                                className="ob-btn ob-btn-danger h-7 px-2.5 text-xs"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Team-Freigabe beenden
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Section 3: Eigene & Geteilte Vorlagen */}
                  {(tab === 'all' || tab === 'templates') && (
                    <section>
                      <div className="mb-2.5 flex items-center gap-2">
                        <LayoutTemplate className="h-4 w-4 text-(--ob-accent)" />
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-(--ob-text-muted)">
                          Eigene Vorlagen &amp; Freigabestatus ({filteredTemplates.length})
                        </h3>
                      </div>

                      {filteredTemplates.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-(--ob-border-strong) py-5 text-center text-xs text-(--ob-text-muted)">
                          Noch keine eigenen Vorlagen gespeichert.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {filteredTemplates.map((tpl) => (
                            <div
                              key={tpl.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--ob-border) bg-(--ob-surface) px-3.5 py-2.5"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-sm font-semibold">
                                    {tpl.name}
                                  </span>
                                  <span className="rounded-full bg-(--ob-surface-subtle) px-2 py-0.5 text-[10px] font-medium text-(--ob-text-secondary)">
                                    {tpl.category}
                                  </span>
                                </div>
                                <div className="text-[11px] text-(--ob-text-muted)">
                                  {tpl.nodeCount} Elemente · Erstellt:{' '}
                                  {formatDateTimeDE(tpl.createdAt)}
                                </div>
                              </div>

                                <div className="flex items-center gap-2">
                                  {tpl.scope === 'global' ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/12 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                                      <Globe className="h-3 w-3" />
                                      Global
                                    </span>
                                  ) : tpl.scope === 'dsn' ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                      <Building2 className="h-3 w-3" />
                                      DSN {tpl.dsn}
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-(--ob-surface-subtle) px-2.5 py-1 text-[11px] font-medium text-(--ob-text-muted)">
                                      <Lock className="h-3 w-3" />
                                      Nur privat
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpen(false)
                                      setTemplateModalOpen(true)
                                    }}
                                    className="ob-btn h-7 border border-(--ob-border-strong) px-2.5 text-xs"
                                  >
                                    Verwalten
                                  </button>
                                </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
