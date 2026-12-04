import { useRef, useState } from 'react'
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Download,
  Eye,
  FolderKanban,
  HelpCircle,
  LayoutTemplate,
  Link2,
  LogOut,
  Moon,
  Navigation,
  Plus,
  Redo2,
  Search,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Users,
  X,
} from 'lucide-react'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { useAuthStore } from '../store/authStore'
import { useRealtimeStore } from '../services/realtimeService'
import { importBoardFromBundle } from '../store/persistence'
import { formatDateTimeDE } from '../utils/dateFormat'

interface TopBarProps {
  onZoomToFit: () => void
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'U'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function TopBar({ onZoomToFit }: TopBarProps) {
  const doc = useBoardStore((s) => s.document)
  const boards = useBoardStore((s) => s.boards)
  const saving = useBoardStore((s) => s.saving)
  const pastCount = useBoardStore((s) => s.past.length)
  const futureCount = useBoardStore((s) => s.future.length)
  const undo = useBoardStore((s) => s.undo)
  const redo = useBoardStore((s) => s.redo)
  const renameBoard = useBoardStore((s) => s.renameBoard)
  const switchBoard = useBoardStore((s) => s.switchBoard)
  const createNewBoard = useBoardStore((s) => s.createNewBoard)
  const duplicateBoard = useBoardStore((s) => s.duplicateBoard)
  const deleteBoard = useBoardStore((s) => s.deleteBoard)
  const loadImportedBoard = useBoardStore((s) => s.loadImportedBoard)

  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const boardMenuOpen = useUIStore((s) => s.boardMenuOpen)
  const setBoardMenuOpen = useUIStore((s) => s.setBoardMenuOpen)
  const setTemplateModalOpen = useUIStore((s) => s.setTemplateModalOpen)
  const setSaveTemplateModalOpen = useUIStore((s) => s.setSaveTemplateModalOpen)
  const setShareModalOpen = useUIStore((s) => s.setShareModalOpen)
  const setSharedOverviewOpen = useUIStore((s) => s.setSharedOverviewOpen)
  const setExportModalOpen = useUIStore((s) => s.setExportModalOpen)
  const searchOpen = useUIStore((s) => s.searchOpen)
  const setSearchOpen = useUIStore((s) => s.setSearchOpen)
  const followingClientId = useUIStore((s) => s.followingClientId)
  const setFollowingClientId = useUIStore((s) => s.setFollowingClientId)
  const setViewport = useUIStore((s) => s.setViewport)
  const setShortcutsOpen = useUIStore((s) => s.setShortcutsOpen)
  const setLastBoardId = useUIStore((s) => s.setLastBoardId)
  const clearSelection = useUIStore((s) => s.clearSelection)
  const activeShareSession = useUIStore((s) => s.activeShareSession)
  const readOnlyMode = useUIStore((s) => s.readOnlyMode)
  const showToast = useUIStore((s) => s.showToast)

  const authUser = useAuthStore((s) => s.user)
  const cloudEnabled = useAuthStore((s) => s.cloudEnabled)
  const localBypass = useAuthStore((s) => s.localBypass)
  const signOut = useAuthStore((s) => s.signOut)

  const realtimeConnected = useRealtimeStore((s) => s.connected)
  const collaborators = useRealtimeStore((s) => s.collaborators)
  const peerActivities = useRealtimeStore((s) => s.peerActivities)

  const followingPeer = followingClientId
    ? collaborators.find((c) => c.clientId === followingClientId) ?? null
    : null

  const isCloudSession = Boolean(cloudEnabled && authUser && !localBypass)
  const isExternalShareView = Boolean(activeShareSession)

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(doc.meta.title)
  const jsonInputRef = useRef<HTMLInputElement>(null)

  const handleCommitTitle = () => {
    setEditingTitle(false)
    if (titleDraft.trim() && titleDraft.trim() !== doc.meta.title) {
      renameBoard(titleDraft.trim())
    }
  }

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      const imported = await importBoardFromBundle(parsed)
      await loadImportedBoard(imported)
      setLastBoardId(imported.meta.id)
      clearSelection()
      requestAnimationFrame(onZoomToFit)
      showToast(`Board „${imported.meta.title}“ importiert`, 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Backup-Import fehlgeschlagen',
        'error',
      )
    }
  }

  const handleToggleFollow = (peerClientId: string, peerName: string) => {
    if (followingClientId === peerClientId) {
      setFollowingClientId(null)
      showToast(`Folgen von ${peerName} beendet`, 'info')
      return
    }
    setFollowingClientId(peerClientId)
    const knownVp = peerActivities[peerClientId]?.viewport
    if (knownVp) {
      setViewport(knownVp)
    }
    showToast(`Du folgst jetzt ${peerName}`, 'info')
  }

  const statusText = saving
    ? 'Speichert …'
    : isCloudSession || isExternalShareView
      ? realtimeConnected
        ? 'Cloud · Live'
        : 'Cloud · Sync'
      : 'Lokal gesichert'

  return (
    <header className="pointer-events-none fixed inset-x-0 top-3 z-30 flex items-center justify-between gap-3 px-4">
      {/* Left: Brand + Board Switcher + Title + Sync Status */}
      <div className="pointer-events-auto relative flex items-center gap-1.5">
        <div className="ob-panel flex items-center gap-1.5 rounded-xl px-2 py-1.5">
          {/* OpenBoard Brand Badge */}
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-(--ob-accent) text-white shadow-xs">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none">
              <rect x="3" y="4" width="8" height="7" rx="1.8" fill="currentColor" />
              <rect
                x="13"
                y="4"
                width="8"
                height="5"
                rx="1.6"
                fill="currentColor"
                opacity="0.55"
              />
              <rect x="12" y="13" width="9" height="7" rx="1.8" fill="currentColor" />
              <path
                d="M7 11C7 15 9 16.5 12 16.5"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.85"
              />
            </svg>
          </div>

          <h1 className="sr-only">OpenBoard – {doc.meta.title}</h1>

          {isExternalShareView ? (
            <div className="flex items-center gap-2 px-2">
              <span className="max-w-[200px] truncate text-xs font-semibold text-(--ob-text)">
                {doc.meta.title}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-(--ob-accent-soft) px-2 py-0.5 text-[10.5px] font-semibold text-(--ob-accent)">
                {readOnlyMode ? (
                  <>
                    <Eye className="h-3 w-3" />
                    Nur Lesen
                  </>
                ) : (
                  'Geteilte Bearbeitung'
                )}
              </span>
              {activeShareSession?.expiresAt && (
                <span className="hidden items-center gap-1 text-[11px] text-(--ob-text-muted) lg:inline-flex">
                  <Clock className="h-3 w-3" />
                  bis {formatDateTimeDE(activeShareSession.expiresAt)}
                </span>
              )}
            </div>
          ) : editingTitle ? (
            <input
              type="text"
              value={titleDraft}
              autoFocus
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={handleCommitTitle}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') handleCommitTitle()
                if (e.key === 'Escape') {
                  setTitleDraft(doc.meta.title)
                  setEditingTitle(false)
                }
              }}
              className="h-7 w-44 rounded-md border border-(--ob-accent) bg-(--ob-surface-subtle) px-2 text-xs font-semibold outline-none"
            />
          ) : (
            <button
              id="board-title-btn"
              type="button"
              title="Doppelklick zum Umbenennen"
              onClick={() => setBoardMenuOpen(!boardMenuOpen)}
              onDoubleClick={(e) => {
                e.stopPropagation()
                setBoardMenuOpen(false)
                setTitleDraft(doc.meta.title)
                setEditingTitle(true)
              }}
              className="ob-btn h-7 max-w-[200px] px-2 text-xs font-semibold text-(--ob-text)"
            >
              <span className="truncate">{doc.meta.title}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
            </button>
          )}

          {!readOnlyMode && (
            <>
              <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />
              <span
                className="hidden items-center gap-1.5 px-1.5 text-[11px] text-(--ob-text-muted) md:inline-flex"
                title={
                  isCloudSession || isExternalShareView
                    ? 'Synchronisiert über Supabase Postgres, Storage & Realtime'
                    : 'Automatisch lokal in IndexedDB gespeichert'
                }
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    saving
                      ? 'animate-pulse bg-amber-500'
                      : realtimeConnected
                        ? 'bg-emerald-500'
                        : 'bg-emerald-500/80'
                  }`}
                />
                {statusText}
              </span>
            </>
          )}
        </div>

        {/* Boards Dropdown Menu */}
        {!isExternalShareView && boardMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-10"
              onMouseDown={() => setBoardMenuOpen(false)}
            />
            <div className="ob-panel-lg ob-animate-in absolute left-0 top-12 z-20 w-80 overflow-hidden rounded-xl p-2">
              <div className="flex items-center justify-between px-2 py-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-(--ob-text-muted)">
                  Boards ({boards.length})
                </span>
                <button
                  id="create-new-board-btn"
                  type="button"
                  onClick={async () => {
                    const id = await createNewBoard(`Board ${boards.length + 1}`)
                    setLastBoardId(id)
                    clearSelection()
                    setBoardMenuOpen(false)
                    showToast('Neues Board erstellt', 'success')
                  }}
                  className="ob-btn ob-btn-primary h-6 px-2 text-[11px]"
                >
                  <Plus className="h-3 w-3" />
                  Neu
                </button>
              </div>

              <div className="ob-scroll mt-1 max-h-64 space-y-0.5 overflow-y-auto">
                {boards.map((b) => {
                  const isCurrent = b.id === doc.meta.id
                  const isOwn = !authUser || !b.ownerId || b.ownerId === authUser.id
                  return (
                    <div
                      key={b.id}
                      className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                        isCurrent
                          ? 'bg-(--ob-accent-soft) text-(--ob-accent)'
                          : 'hover:bg-(--ob-surface-hover)'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          if (!isCurrent) {
                            await switchBoard(b.id)
                            setLastBoardId(b.id)
                            clearSelection()
                            requestAnimationFrame(onZoomToFit)
                          }
                          setBoardMenuOpen(false)
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                          {isCurrent && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-medium">{b.title}</span>
                            {b.isShared && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-(--ob-surface-subtle) px-1.5 py-0.5 text-[9px] font-semibold text-(--ob-text-muted)">
                                <Users className="h-2.5 w-2.5" />
                                Team
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-(--ob-text-muted)">
                            {b.nodeCount} Elemente
                          </div>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          data-duplicate-board={b.id}
                          title="Board duplizieren"
                          onClick={async (e) => {
                            e.stopPropagation()
                            const copyId = await duplicateBoard(b.id)
                            if (copyId) {
                              setLastBoardId(copyId)
                              clearSelection()
                              setBoardMenuOpen(false)
                              requestAnimationFrame(onZoomToFit)
                              showToast(`„${b.title} (Kopie)“ erstellt`, 'success')
                            }
                          }}
                          className="ob-btn h-6 w-6"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>

                        {boards.length > 1 && isOwn && (
                          <button
                            type="button"
                            data-delete-board={b.id}
                            title="Board löschen"
                            onClick={async (e) => {
                              e.stopPropagation()
                              const nextId = await deleteBoard(b.id)
                              if (nextId) setLastBoardId(nextId)
                              clearSelection()
                              showToast('Board gelöscht', 'info')
                            }}
                            className="ob-btn ob-btn-danger h-6 w-6"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="mt-2 space-y-0.5 border-t border-(--ob-border) pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBoardMenuOpen(false)
                    setTitleDraft(doc.meta.title)
                    setEditingTitle(true)
                  }}
                  className="ob-btn w-full justify-start px-2 py-1.5 text-xs"
                >
                  Aktuelles Board umbenennen
                </button>
                <button
                  id="duplicate-current-board-btn"
                  type="button"
                  onClick={async () => {
                    const copyId = await duplicateBoard(doc.meta.id)
                    if (copyId) {
                      setLastBoardId(copyId)
                      clearSelection()
                      setBoardMenuOpen(false)
                      requestAnimationFrame(onZoomToFit)
                      showToast(`„${doc.meta.title} (Kopie)“ erstellt`, 'success')
                    }
                  }}
                  className="ob-btn w-full justify-start px-2 py-1.5 text-xs"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Aktuelles Board duplizieren
                </button>
                {isCloudSession && (
                  <button
                    type="button"
                    onClick={() => {
                      setBoardMenuOpen(false)
                      setSharedOverviewOpen(true)
                    }}
                    className="ob-btn w-full justify-start px-2 py-1.5 text-xs text-(--ob-accent)"
                  >
                    <FolderKanban className="h-3.5 w-3.5" />
                    Alle meine geteilten Inhalte
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Center: Live Follow Mode Banner (never overlaps PropertyBar) */}
      {followingPeer && (
        <div
          id="follow-mode-banner"
          className="ob-panel-lg ob-animate-in pointer-events-auto flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium"
          style={{ borderColor: followingPeer.color }}
        >
          <span
            className="h-2 w-2 animate-pulse rounded-full"
            style={{ backgroundColor: followingPeer.color }}
          />
          <Navigation
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: followingPeer.color }}
          />
          <span className="max-w-[180px] truncate">
            Du folgst <strong>{followingPeer.name}</strong>
          </span>
          <button
            id="stop-follow-btn"
            type="button"
            onClick={() => setFollowingClientId(null)}
            className="ob-btn h-5 rounded-full bg-(--ob-surface-subtle) px-2 text-[11px]"
          >
            <X className="h-3 w-3" />
            Beenden
          </button>
        </div>
      )}

      {/* Right: Collaborators, Share/Freigaben, Undo/Redo, Templates, Search, Export/Import, Theme, Auth */}
      <div className="pointer-events-auto flex items-center gap-2">
        {/* Live Collaborators + Share & Overview Controls */}
        {((isCloudSession && !isExternalShareView) || collaborators.length > 0) && (
          <div className="ob-panel flex items-center gap-1 rounded-xl px-1.5 py-1.5">
            {collaborators.length > 0 && (
              <div className="flex items-center -space-x-1.5 px-0.5">
                {collaborators.slice(0, 4).map((peer) => {
                  const isFollowing = followingClientId === peer.clientId
                  return (
                    <button
                      key={peer.clientId}
                      type="button"
                      data-peer-avatar={peer.clientId}
                      onClick={() => handleToggleFollow(peer.clientId, peer.name)}
                      title={
                        isFollowing
                          ? `Folgen von ${peer.name} beenden`
                          : `${peer.name} folgen (Ansicht synchronisieren)`
                      }
                      className={`relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[10px] font-bold text-white transition-transform hover:z-10 hover:scale-110 ${
                        isFollowing
                          ? 'z-10 ring-2 ring-(--ob-accent) ring-offset-1 ring-offset-(--ob-surface)'
                          : 'ring-2 ring-(--ob-surface)'
                      }`}
                      style={{ backgroundColor: peer.color }}
                    >
                      {initialsOf(peer.name)}
                    </button>
                  )
                })}
                {collaborators.length > 4 && (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-(--ob-surface-subtle) text-[10px] font-semibold ring-2 ring-(--ob-surface)">
                    +{collaborators.length - 4}
                  </span>
                )}
              </div>
            )}

            {isCloudSession && !isExternalShareView && (
              <>
                <button
                  id="share-board-btn"
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  title="Board teilen & zeitlich begrenzte Freigabe-Links verwalten"
                  className={`ob-btn h-7 px-2.5 text-xs ${
                    doc.meta.isShared ? 'ob-btn-active' : ''
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Teilen</span>
                </button>
                <button
                  id="shared-overview-btn"
                  type="button"
                  onClick={() => setSharedOverviewOpen(true)}
                  title="Übersicht über alle meine geteilten Inhalte & Links"
                  className="ob-btn h-7 px-2.5 text-xs"
                >
                  <FolderKanban className="h-3.5 w-3.5 text-(--ob-accent)" />
                  <span className="hidden lg:inline">Freigaben</span>
                </button>
              </>
            )}
          </div>
        )}

        <div className="ob-panel flex items-center gap-1 rounded-xl px-1.5 py-1.5">
          {!readOnlyMode && (
            <>
              <button
                id="undo-btn"
                type="button"
                className="ob-btn h-7 w-7"
                title="Rückgängig (Strg+Z)"
                disabled={pastCount === 0}
                onClick={undo}
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                id="redo-btn"
                type="button"
                className="ob-btn h-7 w-7"
                title="Wiederherstellen (Strg+Shift+Z)"
                disabled={futureCount === 0}
                onClick={redo}
              >
                <Redo2 className="h-4 w-4" />
              </button>

              <div className="mx-1 h-4 w-px bg-(--ob-border)" />

              <button
                id="open-templates-btn"
                type="button"
                className="ob-btn h-7 px-2.5"
                title="Vorlagen öffnen (T)"
                onClick={() => setTemplateModalOpen(true)}
              >
                <LayoutTemplate className="h-4 w-4 text-(--ob-accent)" />
                <span className="hidden sm:inline">Vorlagen</span>
              </button>

              {!isExternalShareView && (
                <button
                  id="save-template-btn"
                  type="button"
                  className="ob-btn h-7 w-7"
                  title="Auswahl oder Board als Vorlage speichern"
                  onClick={() => setSaveTemplateModalOpen(true)}
                >
                  <BookmarkPlus className="h-4 w-4" />
                </button>
              )}

              <div className="mx-1 h-4 w-px bg-(--ob-border)" />
            </>
          )}

          {/* Board Search */}
          <button
            id="board-search-btn"
            type="button"
            className={`ob-btn h-7 w-7 ${searchOpen ? 'ob-btn-active' : ''}`}
            title="Auf dem Board suchen (Strg+F)"
            onClick={() => setSearchOpen(!searchOpen)}
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Export Modal (PNG, PDF/Print, Markdown, JSON) */}
          <button
            id="open-export-btn"
            type="button"
            className="ob-btn h-7 w-7"
            title="Exportieren (PNG, PDF, Markdown, JSON)"
            onClick={() => setExportModalOpen(true)}
          >
            <Download className="h-4 w-4" />
          </button>

          {!isExternalShareView && (
            <>
              <button
                id="import-json-btn"
                type="button"
                className="ob-btn h-7 w-7"
                title="JSON-Backup importieren"
                onClick={() => jsonInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleImportJson(e)}
              />
            </>
          )}

          <div className="mx-1 h-4 w-px bg-(--ob-border)" />

          {isExternalShareView && (
            <>
              <button
                type="button"
                onClick={() => {
                  window.location.href = window.location.origin + window.location.pathname
                }}
                className="ob-btn ob-btn-primary h-7 px-2.5 text-xs"
              >
                Mein OpenBoard
              </button>
              <div className="mx-1 h-4 w-px bg-(--ob-border)" />
            </>
          )}

          <button
            id="theme-toggle-btn"
            type="button"
            className="ob-btn h-7 w-7"
            title={theme === 'dark' ? 'In Light Mode wechseln' : 'In Dark Mode wechseln'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            id="shortcuts-help-btn"
            type="button"
            className="ob-btn h-7 w-7"
            title="Tastenkürzel & Hilfe (?)"
            onClick={() => setShortcutsOpen(true)}
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          {isCloudSession && authUser && (
            <>
              <div className="mx-1 h-4 w-px bg-(--ob-border)" />
              <div
                className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white"
                style={{ backgroundColor: authUser.color }}
                title={[
                  `${authUser.name}${authUser.email ? ` (${authUser.email})` : ''}`,
                  authUser.dsn ? `DSN: ${authUser.dsn}` : 'Keine DSN',
                  authUser.isGlobalAdmin
                    ? 'Global-Admin (authentik Admins)'
                    : authUser.isSiteAdmin
                      ? 'Standort-Admin (openboard-admin)'
                      : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              >
                {initialsOf(authUser.name)}
              </div>
              <button
                id="signout-btn"
                type="button"
                className="ob-btn ob-btn-danger h-7 w-7"
                title="Abmelden"
                onClick={() => void signOut()}
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

