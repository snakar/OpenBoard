import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Copy,
  Eye,
  Globe,
  Link2,
  Pencil,
  Plus,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import type { BoardShareLink, ShareAccessLevel } from '../types/board'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { useAuthStore } from '../store/authStore'
import {
  buildShareUrl,
  createBoardShareLink,
  deleteBoardShareLink,
  listBoardShareLinks,
  updateBoardShareLink,
} from '../services/shareService'
import {
  formatDateTimeDE,
  fromDateTimeLocalValue,
  getExpiryStatus,
  toDateTimeLocalValue,
} from '../utils/dateFormat'

type ExpiryPreset = 'never' | '24h' | '7d' | '30d' | 'custom'

export function ShareModal() {
  const open = useUIStore((s) => s.shareModalOpen)
  if (!open) return null
  return <ShareModalDialog />
}

function ShareModalDialog() {
  const doc = useBoardStore((s) => s.document)
  const toggleBoardShared = useBoardStore((s) => s.toggleBoardShared)
  const setOpen = useUIStore((s) => s.setShareModalOpen)
  const setSharedOverviewOpen = useUIStore((s) => s.setSharedOverviewOpen)
  const showToast = useUIStore((s) => s.showToast)
  const authUser = useAuthStore((s) => s.user)
  const cloudEnabled = useAuthStore((s) => s.cloudEnabled)
  const localBypass = useAuthStore((s) => s.localBypass)

  const isCloud = Boolean(cloudEnabled && authUser && !localBypass)
  const isOwner = !authUser || !doc.meta.ownerId || doc.meta.ownerId === authUser.id

  const [links, setLinks] = useState<BoardShareLink[]>([])
  const [loading, setLoading] = useState(isCloud)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // New link form state
  const [label, setLabel] = useState('')
  const [accessLevel, setAccessLevel] = useState<ShareAccessLevel>('edit')
  const [requireAuth, setRequireAuth] = useState(true)
  const [preset, setPreset] = useState<ExpiryPreset>('7d')
  const [customDateStr, setCustomDateStr] = useState(() =>
    toDateTimeLocalValue(Date.now() + 7 * 24 * 60 * 60 * 1000),
  )
  const [minDateStr] = useState(() =>
    toDateTimeLocalValue(Date.now() + 5 * 60 * 1000),
  )

  // Inline expiry edit state
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null)
  const [editingDateStr, setEditingDateStr] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    if (!isCloud || !isOwner) return
    let alive = true
    listBoardShareLinks(doc.meta.id)
      .then((list) => {
        if (!alive) return
        setLinks(list)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setError(
          err instanceof Error
            ? err.message
            : 'Freigabe-Links konnten nicht geladen werden. Wurde SQL-Migration 002 ausgeführt?',
        )
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [doc.meta.id, isCloud, isOwner])

  const computeExpiresAt = (): number | null => {
    const now = Date.now()
    if (preset === 'never') return null
    if (preset === '24h') return now + 24 * 60 * 60 * 1000
    if (preset === '7d') return now + 7 * 24 * 60 * 60 * 1000
    if (preset === '30d') return now + 30 * 24 * 60 * 60 * 1000
    return fromDateTimeLocalValue(customDateStr)
  }

  const copyLink = async (link: BoardShareLink) => {
    try {
      await navigator.clipboard.writeText(buildShareUrl(link.token))
      setCopiedId(link.id)
      showToast('Freigabe-Link in die Zwischenablage kopiert', 'success')
      window.setTimeout(() => setCopiedId((cur) => (cur === link.id ? null : cur)), 1800)
    } catch {
      showToast('Link konnte nicht automatisch kopiert werden', 'error')
    }
  }

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!authUser || creating) return

    const expiresAt = computeExpiresAt()
    if (preset === 'custom' && (!expiresAt || expiresAt <= Date.now())) {
      setError('Bitte wähle ein festes Ablaufdatum in der Zukunft.')
      return
    }

    setCreating(true)
    setError(null)
    try {
      const created = await createBoardShareLink({
        boardId: doc.meta.id,
        ownerId: authUser.id,
        label,
        accessLevel,
        requireAuth,
        expiresAt,
      })
      setLinks((prev) => [created, ...prev])
      setLabel('')
      await copyLink(created)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Link konnte nicht erstellt werden.',
      )
    } finally {
      setCreating(false)
    }
  }

  const handleSaveExpiry = async (linkId: string, nextExpiresAt: number | null) => {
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
      setError(err instanceof Error ? err.message : 'Aktualisierung fehlgeschlagen.')
    }
  }

  const handleDeleteLink = async (linkId: string) => {
    try {
      await deleteBoardShareLink(linkId)
      setLinks((prev) => prev.filter((l) => l.id !== linkId))
      showToast('Freigabe-Link entfernt – Zugriff sofort gesperrt', 'info')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Link konnte nicht entfernt werden.')
    }
  }

  return (
    <div
      id="share-board-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
    >
      <div className="ob-panel-lg ob-animate-in flex max-h-[90vh] w-[min(620px,95vw)] flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-(--ob-border) px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-(--ob-accent-soft) text-(--ob-accent)">
              <Link2 className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold">
                Board teilen: {doc.meta.title}
              </h2>
              <p className="text-xs text-(--ob-text-muted)">
                Zeitlich begrenzte Freigabe-Links erstellen, anpassen oder jederzeit entfernen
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

        <div className="ob-scroll flex-1 space-y-5 overflow-y-auto p-5">
          {!isCloud ? (
            <div className="rounded-xl border border-(--ob-border-strong) bg-(--ob-surface-subtle) p-4 text-xs text-(--ob-text-secondary)">
              Linkfreigaben mit Ablaufdatum stehen zur Verfügung, sobald OpenBoard mit
              Supabase &amp; Authentik verbunden ist. Im lokalen Modus kannst du dein Board
              über den JSON-Export teilen.
            </div>
          ) : !isOwner ? (
            <div className="rounded-xl border border-(--ob-border-strong) bg-(--ob-surface-subtle) p-4 text-xs text-(--ob-text-secondary)">
              Nur die Eigentümerin / der Eigentümer dieses Boards kann neue Freigabe-Links
              erstellen oder bestehende Links entfernen.
            </div>
          ) : (
            <>
              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-400">
                  {error}
                </div>
              )}

              {/* Create New Share Link Form */}
              <form
                onSubmit={(e) => void handleCreateLink(e)}
                className="space-y-3.5 rounded-xl border border-(--ob-border) bg-(--ob-surface-subtle)/60 p-4"
              >
                <div className="text-xs font-semibold text-(--ob-text)">
                  Neuen Freigabe-Link erstellen
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-(--ob-text-secondary)">
                    Bezeichnung (optional)
                  </label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    onKeyDown={(e) => e.stopPropagation()}
                    placeholder="z. B. Kurs Q1, Fachgruppe oder Gast-Zugang"
                    className="h-8 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface) px-2.5 text-xs outline-none focus:border-(--ob-accent)"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* Permission */}
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-(--ob-text-secondary)">
                      Berechtigung
                    </label>
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-(--ob-surface) p-0.5 ring-1 ring-(--ob-border)">
                      <button
                        type="button"
                        onClick={() => setAccessLevel('edit')}
                        className={`ob-btn h-7 rounded-md text-xs ${
                          accessLevel === 'edit' ? 'ob-btn-active' : ''
                        }`}
                      >
                        <Pencil className="h-3 w-3" />
                        Bearbeiten
                      </button>
                      <button
                        type="button"
                        onClick={() => setAccessLevel('view')}
                        className={`ob-btn h-7 rounded-md text-xs ${
                          accessLevel === 'view' ? 'ob-btn-active' : ''
                        }`}
                      >
                        <Eye className="h-3 w-3" />
                        Nur Lesen
                      </button>
                    </div>
                  </div>

                  {/* Auth requirement */}
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-(--ob-text-secondary)">
                      Zugang
                    </label>
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-(--ob-surface) p-0.5 ring-1 ring-(--ob-border)">
                      <button
                        type="button"
                        onClick={() => setRequireAuth(true)}
                        className={`ob-btn h-7 rounded-md text-xs ${
                          requireAuth ? 'ob-btn-active' : ''
                        }`}
                      >
                        <Shield className="h-3 w-3" />
                        Authentik
                      </button>
                      <button
                        type="button"
                        onClick={() => setRequireAuth(false)}
                        className={`ob-btn h-7 rounded-md text-xs ${
                          !requireAuth ? 'ob-btn-active' : ''
                        }`}
                      >
                        <Globe className="h-3 w-3" />
                        Gast-Link
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expiration presets + custom fixed date */}
                <div>
                  <label className="mb-1.5 block text-[11px] font-medium text-(--ob-text-secondary)">
                    Gültigkeit / Ablaufdatum
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'never', label: 'Unbegrenzt' },
                        { id: '24h', label: '24 Stunden' },
                        { id: '7d', label: '7 Tage' },
                        { id: '30d', label: '30 Tage' },
                        { id: 'custom', label: 'Festes Datum …' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPreset(opt.id)}
                        className={`ob-btn h-7 rounded-full border px-2.5 text-[11px] ${
                          preset === opt.id
                            ? 'ob-btn-active'
                            : 'border-(--ob-border-strong) bg-(--ob-surface)'
                        }`}
                      >
                        {opt.id === 'custom' && <Calendar className="h-3 w-3" />}
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {preset === 'custom' && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <Calendar className="h-4 w-4 shrink-0 text-(--ob-accent)" />
                      <input
                        id="share-custom-expiry-input"
                        type="datetime-local"
                        value={customDateStr}
                        min={minDateStr}
                        onChange={(e) => setCustomDateStr(e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="h-8 flex-1 rounded-lg border border-(--ob-border-strong) bg-(--ob-surface) px-2.5 text-xs outline-none focus:border-(--ob-accent)"
                      />
                    </div>
                  )}
                </div>

                <button
                  id="create-share-link-btn"
                  type="submit"
                  disabled={creating}
                  className="ob-btn ob-btn-primary h-9 w-full rounded-lg text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {creating ? 'Erstelle Link …' : 'Freigabe-Link erstellen & kopieren'}
                </button>
              </form>

              {/* Existing Links for this Board */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    Aktive &amp; bestehende Links für dieses Board ({links.length})
                  </span>
                </div>

                {loading ? (
                  <p className="py-4 text-center text-xs text-(--ob-text-muted)">
                    Links werden geladen …
                  </p>
                ) : links.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-(--ob-border-strong) py-5 text-center text-xs text-(--ob-text-muted)">
                    Noch keine individuellen Freigabe-Links für dieses Board erstellt.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {links.map((link) => {
                      const status = getExpiryStatus(link.expiresAt)
                      const isEditingExpiry = editingLinkId === link.id
                      return (
                        <div
                          key={link.id}
                          className="rounded-xl border border-(--ob-border) bg-(--ob-surface) p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-xs font-semibold">
                                  {link.label || 'Freigabe-Link'}
                                </span>
                                <span className="rounded-full bg-(--ob-surface-subtle) px-2 py-0.5 text-[10px] font-medium text-(--ob-text-secondary)">
                                  {link.accessLevel === 'edit' ? 'Bearbeiten' : 'Nur Lesen'}
                                </span>
                                <span className="rounded-full bg-(--ob-surface-subtle) px-2 py-0.5 text-[10px] font-medium text-(--ob-text-secondary)">
                                  {link.requireAuth ? 'Authentik-Login' : 'Gast-Link'}
                                </span>
                              </div>

                              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                                {status === 'unlimited' && (
                                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                    <Clock className="h-3 w-3" />
                                    Unbegrenzt gültig
                                  </span>
                                )}
                                {status === 'active' && link.expiresAt && (
                                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                    <Calendar className="h-3 w-3" />
                                    Gültig bis {formatDateTimeDE(link.expiresAt)}
                                  </span>
                                )}
                                {status === 'expiring_soon' && link.expiresAt && (
                                  <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400">
                                    <Clock className="h-3 w-3" />
                                    Läuft bald ab: {formatDateTimeDE(link.expiresAt)}
                                  </span>
                                )}
                                {status === 'expired' && link.expiresAt && (
                                  <span className="inline-flex items-center gap-1 font-medium text-red-600 dark:text-red-400">
                                    <Clock className="h-3 w-3" />
                                    Abgelaufen am {formatDateTimeDE(link.expiresAt)}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                title="Link kopieren"
                                disabled={status === 'expired'}
                                onClick={() => void copyLink(link)}
                                className="ob-btn h-7 px-2 text-xs"
                              >
                                {copiedId === link.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                title="Ablaufdatum ändern"
                                onClick={() => {
                                  if (isEditingExpiry) {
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
                                className={`ob-btn h-7 w-7 ${
                                  isEditingExpiry ? 'ob-btn-active' : ''
                                }`}
                              >
                                <Calendar className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Link entfernen (Zugriff sofort widerrufen)"
                                onClick={() => void handleDeleteLink(link.id)}
                                className="ob-btn ob-btn-danger h-7 w-7"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Inline Expiry Date Editor */}
                          {isEditingExpiry && (
                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-(--ob-border) pt-2.5">
                              <input
                                type="datetime-local"
                                value={editingDateStr}
                                onChange={(e) => setEditingDateStr(e.target.value)}
                                onKeyDown={(e) => e.stopPropagation()}
                                className="h-7 min-w-[180px] flex-1 rounded-md border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-2 text-xs outline-none focus:border-(--ob-accent)"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSaveExpiry(
                                    link.id,
                                    fromDateTimeLocalValue(editingDateStr),
                                  )
                                }
                                className="ob-btn ob-btn-primary h-7 px-2.5 text-xs"
                              >
                                Speichern
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveExpiry(link.id, null)}
                                className="ob-btn h-7 px-2 text-xs"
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
              </div>

              {/* Team-wide workspace visibility toggle */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-(--ob-border) bg-(--ob-surface-subtle)/50 px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <Users className="h-4 w-4 shrink-0 text-(--ob-accent)" />
                  <div>
                    <div className="text-xs font-semibold">
                      Für alle Authentik-Nutzer im Team sichtbar
                    </div>
                    <div className="text-[11px] text-(--ob-text-muted)">
                      Erscheint direkt in der Board-Liste aller angemeldeten Teammitglieder
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await toggleBoardShared()
                    showToast(
                      next
                        ? 'Board für alle Authentik-Nutzer freigegeben'
                        : 'Team-Freigabe aufgehoben',
                      'info',
                    )
                  }}
                  className={`ob-btn h-7 shrink-0 px-3 text-xs ${
                    doc.meta.isShared ? 'ob-btn-active' : 'border border-(--ob-border-strong)'
                  }`}
                >
                  {doc.meta.isShared ? 'Aktiv' : 'Aus'}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Footer: Jump to full Shared Content Overview */}
        {isCloud && (
          <div className="flex items-center justify-between border-t border-(--ob-border) bg-(--ob-surface-subtle)/40 px-5 py-3">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setSharedOverviewOpen(true)
              }}
              className="ob-btn h-7 px-2 text-xs text-(--ob-accent)"
            >
              <span>Alle meine geteilten Inhalte verwalten</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="ob-btn h-7 px-3 text-xs"
            >
              Schließen
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
