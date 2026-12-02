import { useRef, useState } from 'react'
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  Download,
  HelpCircle,
  LayoutTemplate,
  Link2,
  LogOut,
  Moon,
  Plus,
  Redo2,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Users,
} from 'lucide-react'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { useAuthStore } from '../store/authStore'
import { useRealtimeStore } from '../services/realtimeService'
import { exportBoardToBundle, importBoardFromBundle } from '../store/persistence'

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
  const deleteBoard = useBoardStore((s) => s.deleteBoard)
  const loadImportedBoard = useBoardStore((s) => s.loadImportedBoard)
  const toggleBoardShared = useBoardStore((s) => s.toggleBoardShared)

  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)
  const boardMenuOpen = useUIStore((s) => s.boardMenuOpen)
  const setBoardMenuOpen = useUIStore((s) => s.setBoardMenuOpen)
  const setTemplateModalOpen = useUIStore((s) => s.setTemplateModalOpen)
  const setSaveTemplateModalOpen = useUIStore((s) => s.setSaveTemplateModalOpen)
  const setShortcutsOpen = useUIStore((s) => s.setShortcutsOpen)
  const setLastBoardId = useUIStore((s) => s.setLastBoardId)
  const clearSelection = useUIStore((s) => s.clearSelection)
  const showToast = useUIStore((s) => s.showToast)

  const authUser = useAuthStore((s) => s.user)
  const cloudEnabled = useAuthStore((s) => s.cloudEnabled)
  const localBypass = useAuthStore((s) => s.localBypass)
  const signOut = useAuthStore((s) => s.signOut)

  const realtimeConnected = useRealtimeStore((s) => s.connected)
  const collaborators = useRealtimeStore((s) => s.collaborators)

  const isCloudSession = Boolean(cloudEnabled && authUser && !localBypass)

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(doc.meta.title)
  const jsonInputRef = useRef<HTMLInputElement>(null)

  const handleCommitTitle = () => {
    setEditingTitle(false)
    if (titleDraft.trim() && titleDraft.trim() !== doc.meta.title) {
      renameBoard(titleDraft.trim())
    }
  }

  const handleShareBoard = async () => {
    try {
      if (!doc.meta.isShared) {
        await toggleBoardShared(true)
      }
      const shareUrl = new URL(window.location.href)
      shareUrl.searchParams.set('board', doc.meta.id)
      await navigator.clipboard.writeText(shareUrl.toString())
      showToast('Live-Kollaborations-Link kopiert (für Authentik-Nutzer freigegeben)', 'success')
    } catch {
      showToast('Board für Team freigegeben – Link aus der Adresszeile kopierbar', 'info')
    }
  }

  const handleExportJson = async () => {
    try {
      const bundle = await exportBoardToBundle(doc)
      const json = JSON.stringify(bundle, null, 2)
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const safeName = (doc.meta.title || 'openboard')
        .toLowerCase()
        .replace(/[^a-z0-9äöüß_-]+/gi, '-')
        .replace(/^-+|-+$/g, '')
      const a = document.createElement('a')
      a.href = url
      a.download = `${safeName || 'openboard'}.openboard.json`
      a.click()
      URL.revokeObjectURL(url)
      showToast('JSON-Backup erfolgreich exportiert', 'success')
    } catch {
      showToast('Export fehlgeschlagen', 'error')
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

  const statusText = saving
    ? 'Speichert …'
    : isCloudSession
      ? realtimeConnected
        ? 'Cloud · Live'
        : 'Cloud gesichert'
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

          {editingTitle ? (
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

          <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />

          <span
            className="hidden items-center gap-1.5 px-1.5 text-[11px] text-(--ob-text-muted) md:inline-flex"
            title={
              isCloudSession
                ? 'Synchronisiert über Supabase Postgres, Storage & Realtime'
                : 'Automatisch lokal in IndexedDB gespeichert'
            }
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                saving
                  ? 'animate-pulse bg-amber-500'
                  : isCloudSession && realtimeConnected
                    ? 'bg-emerald-500'
                    : 'bg-emerald-500/80'
              }`}
            />
            {statusText}
          </span>
        </div>

        {/* Boards Dropdown Menu */}
        {boardMenuOpen && (
          <>
            <div
              className="fixed inset-0 z-10"
              onMouseDown={() => setBoardMenuOpen(false)}
            />
            <div className="ob-panel-lg ob-animate-in absolute left-0 top-12 z-20 w-76 overflow-hidden rounded-xl p-2">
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
                      className={`group flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors ${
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

                      {boards.length > 1 && isOwn && (
                        <button
                          type="button"
                          title="Board löschen"
                          onClick={async (e) => {
                            e.stopPropagation()
                            const nextId = await deleteBoard(b.id)
                            if (nextId) setLastBoardId(nextId)
                            clearSelection()
                            showToast('Board gelöscht', 'info')
                          }}
                          className="ob-btn ob-btn-danger h-6 w-6 opacity-0 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>

              <div className="mt-2 border-t border-(--ob-border) pt-1.5">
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
              </div>
            </div>
          </>
        )}
      </div>

      {/* Right: Collaborators, Share, Undo/Redo, Templates, JSON Export/Import, Theme, Auth */}
      <div className="pointer-events-auto flex items-center gap-2">
        {/* Live Collaborators & Share Pill (when signed in via Authentik + Supabase) */}
        {isCloudSession && (
          <div className="ob-panel flex items-center gap-1.5 rounded-xl px-2 py-1.5">
            {collaborators.length > 0 && (
              <div className="flex items-center -space-x-1.5 pr-1">
                {collaborators.slice(0, 4).map((peer) => (
                  <span
                    key={peer.clientId}
                    title={`${peer.name} (live aktiv)`}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white ring-2 ring-(--ob-surface)"
                    style={{ backgroundColor: peer.color }}
                  >
                    {initialsOf(peer.name)}
                  </span>
                ))}
                {collaborators.length > 4 && (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-(--ob-surface-subtle) text-[10px] font-semibold ring-2 ring-(--ob-surface)">
                    +{collaborators.length - 4}
                  </span>
                )}
              </div>
            )}

            <button
              id="share-board-btn"
              type="button"
              onClick={() => void handleShareBoard()}
              title={
                doc.meta.isShared
                  ? 'Für Team geteilt – klicken zum Kopieren des Live-Links'
                  : 'Board für Live-Kollaboration im Team teilen'
              }
              className={`ob-btn h-7 px-2.5 text-xs ${
                doc.meta.isShared ? 'ob-btn-active' : ''
              }`}
            >
              <Link2 className="h-3.5 w-3.5" />
              <span className="hidden md:inline">
                {doc.meta.isShared ? 'Geteilt' : 'Teilen'}
              </span>
            </button>
          </div>
        )}

        <div className="ob-panel flex items-center gap-1 rounded-xl px-1.5 py-1.5">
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

          <button
            id="save-template-btn"
            type="button"
            className="ob-btn h-7 w-7"
            title="Auswahl oder Board als Vorlage speichern"
            onClick={() => setSaveTemplateModalOpen(true)}
          >
            <BookmarkPlus className="h-4 w-4" />
          </button>

          <div className="mx-1 h-4 w-px bg-(--ob-border)" />

          <button
            id="export-json-btn"
            type="button"
            className="ob-btn h-7 w-7"
            title="JSON-Backup exportieren"
            onClick={() => void handleExportJson()}
          >
            <Download className="h-4 w-4" />
          </button>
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

          <div className="mx-1 h-4 w-px bg-(--ob-border)" />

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
                title={`${authUser.name}${authUser.email ? ` (${authUser.email})` : ''}`}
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
