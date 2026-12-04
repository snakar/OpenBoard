import { useState } from 'react'
import { AlertCircle, BookmarkPlus, Building2, Globe, Lock, X } from 'lucide-react'
import type { TemplateScope } from '../types/board'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { useAuthStore } from '../store/authStore'
import { createTemplateFromBoard } from '../templates/templateService'

const SUGGESTED_CATEGORIES = [
  'Studienseminar',
  'Unterricht & Didaktik',
  'Reflexion & Lernen',
  'Projektplanung',
  'Eigene Vorlagen',
]

export function SaveTemplateModal() {
  const open = useUIStore((s) => s.saveTemplateModalOpen)
  if (!open) return null
  return <SaveTemplateDialog />
}

function SaveTemplateDialog() {
  const setOpen = useUIStore((s) => s.setSaveTemplateModalOpen)
  const selectedNodeIds = useUIStore((s) => s.selectedNodeIds)
  const showToast = useUIStore((s) => s.showToast)

  const doc = useBoardStore((s) => s.document)
  const saveTemplate = useBoardStore((s) => s.saveTemplate)

  const authUser = useAuthStore((s) => s.user)
  const cloudEnabled = useAuthStore((s) => s.cloudEnabled)
  const localBypass = useAuthStore((s) => s.localBypass)

  const isCloud = Boolean(cloudEnabled && authUser && !localBypass)
  const isGlobalAdmin = Boolean(isCloud && authUser?.isGlobalAdmin)
  const isSiteAdmin = Boolean(isCloud && authUser?.isSiteAdmin)
  const userDsn = authUser?.dsn ?? null
  const canCreateSiteTemplate = Boolean(isGlobalAdmin || (isSiteAdmin && userDsn))
  const showScopePicker = isCloud && (isGlobalAdmin || isSiteAdmin)

  const totalCount = Object.keys(doc.nodes).length
  const selectedCount = selectedNodeIds.filter((id) => Boolean(doc.nodes[id])).length

  const defaultScope: TemplateScope = isGlobalAdmin
    ? 'global'
    : canCreateSiteTemplate
      ? 'dsn'
      : 'private'

  const [contentScope, setContentScope] = useState<'selection' | 'board'>(
    selectedCount > 0 ? 'selection' : 'board',
  )
  const [templateScope, setTemplateScope] = useState<TemplateScope>(defaultScope)
  const [targetDsn, setTargetDsn] = useState<string>(userDsn ?? '')
  const [name, setName] = useState('')
  const [category, setCategory] = useState(
    defaultScope === 'dsn'
      ? 'Studienseminar'
      : defaultScope === 'global'
        ? 'Unterricht & Didaktik'
        : 'Eigene Vorlagen',
  )
  const [categoryTouched, setCategoryTouched] = useState(false)
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const effectiveDsn =
    templateScope === 'dsn'
      ? (isGlobalAdmin ? targetDsn.trim() : (userDsn ?? '').trim())
      : null

  const dsnValid = templateScope !== 'dsn' || Boolean(effectiveDsn)

  const canSave =
    name.trim().length > 0 &&
    (contentScope === 'selection' ? selectedCount > 0 : totalCount > 0) &&
    dsnValid &&
    !saving

  const handleScopeChange = (next: TemplateScope) => {
    setTemplateScope(next)
    setErrorMsg(null)
    if (!categoryTouched) {
      if (next === 'dsn') setCategory('Studienseminar')
      else if (next === 'global') setCategory('Unterricht & Didaktik')
      else setCategory('Eigene Vorlagen')
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    setSaving(true)
    setErrorMsg(null)
    try {
      const targetIds = contentScope === 'selection' ? selectedNodeIds : []
      const template = await createTemplateFromBoard(doc, targetIds, {
        name,
        description,
        category,
        scope: isCloud ? templateScope : 'private',
        dsn: isCloud && templateScope === 'dsn' ? effectiveDsn : null,
        ownerId: authUser?.id,
        createdByName: authUser?.name,
      })
      await saveTemplate(template)
      setOpen(false)
      const scopeHint =
        template.scope === 'global'
          ? ' (Global)'
          : template.scope === 'dsn' && template.dsn
            ? ` (DSN ${template.dsn})`
            : ''
      showToast(`Vorlage „${template.name}“${scopeHint} gespeichert`, 'success')
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Vorlage konnte nicht gespeichert werden'
      setErrorMsg(msg)
      showToast(msg, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      id="save-template-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
    >
      <div className="ob-panel-lg ob-animate-in flex max-h-[90vh] w-[min(500px,94vw)] flex-col overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-(--ob-border) px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookmarkPlus className="h-4 w-4 text-(--ob-accent)" />
            <h2 className="text-sm font-semibold">Als Vorlage speichern</h2>
          </div>
          <button
            type="button"
            className="ob-btn h-7 w-7"
            onClick={() => setOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="ob-scroll space-y-4 overflow-y-auto p-5"
        >
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Visibility / Scope Selector */}
          {showScopePicker ? (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-(--ob-text-secondary)">
                Geltungsbereich
              </label>
              <div
                className={`grid gap-2 ${
                  isGlobalAdmin ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {isGlobalAdmin && (
                  <button
                    id="save-tpl-scope-global"
                    type="button"
                    onClick={() => handleScopeChange('global')}
                    className={`ob-btn h-auto flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-left text-xs ${
                      templateScope === 'global'
                        ? 'ob-btn-active'
                        : 'border-(--ob-border-strong)'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Globe className="h-3.5 w-3.5" />
                      Global
                    </span>
                    <span className="text-[10.5px] font-normal opacity-75">
                      Alle Standorte
                    </span>
                  </button>
                )}

                <button
                  id="save-tpl-scope-dsn"
                  type="button"
                  disabled={!canCreateSiteTemplate}
                  onClick={() => handleScopeChange('dsn')}
                  className={`ob-btn h-auto flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-left text-xs ${
                    templateScope === 'dsn'
                      ? 'ob-btn-active'
                      : 'border-(--ob-border-strong)'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Building2 className="h-3.5 w-3.5" />
                    Studienseminar
                  </span>
                  <span className="text-[10.5px] font-normal opacity-75">
                    {isGlobalAdmin
                      ? 'Nach DSN'
                      : userDsn
                        ? `DSN ${userDsn}`
                        : 'DSN fehlt'}
                  </span>
                </button>

                <button
                  id="save-tpl-scope-private"
                  type="button"
                  onClick={() => handleScopeChange('private')}
                  className={`ob-btn h-auto flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-left text-xs ${
                    templateScope === 'private'
                      ? 'ob-btn-active'
                      : 'border-(--ob-border-strong)'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Lock className="h-3.5 w-3.5" />
                    Privat
                  </span>
                  <span className="text-[10.5px] font-normal opacity-75">
                    Nur für mich
                  </span>
                </button>
              </div>

              {/* Site-Admin without DSN info */}
              {isSiteAdmin && !isGlobalAdmin && !userDsn && (
                <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  Dein Authentik-Konto hat <code className="font-mono">openboard-admin</code>,
                  aber aktuell keine Dienststellennummer (<code className="font-mono">dsn</code>).
                  Standort-Vorlagen erfordern eine hinterlegte DSN.
                </p>
              )}

              {/* DSN Display / Input when scope === 'dsn' */}
              {templateScope === 'dsn' && (
                <div className="mt-2.5">
                  {isGlobalAdmin ? (
                    <div>
                      <label
                        htmlFor="template-dsn-input"
                        className="mb-1 block text-[11px] font-medium text-(--ob-text-secondary)"
                      >
                        Ziel-Dienststellennummer (DSN) *
                      </label>
                      <input
                        id="template-dsn-input"
                        type="text"
                        required
                        value={targetDsn}
                        onChange={(e) => setTargetDsn(e.target.value)}
                        onKeyDown={(e) => e.stopPropagation()}
                        placeholder="z. B. 04123"
                        className="h-8 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-3 font-mono text-xs outline-none focus:border-(--ob-accent)"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg bg-(--ob-surface-subtle) px-3 py-2 text-xs text-(--ob-text-secondary)">
                      <Building2 className="h-3.5 w-3.5 text-(--ob-accent)" />
                      <span>
                        Sichtbar für alle Nutzer der Dienststelle{' '}
                        <strong className="font-mono text-(--ob-text)">
                          DSN {userDsn}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : isCloud ? (
            <div className="flex items-center gap-2 rounded-xl bg-(--ob-surface-subtle) px-3 py-2 text-xs text-(--ob-text-secondary)">
              <Lock className="h-3.5 w-3.5 shrink-0 text-(--ob-text-muted)" />
              <span>Diese Vorlage wird privat nur für dein Konto gespeichert.</span>
            </div>
          ) : null}

          {/* Content Scope Selector */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-(--ob-text-secondary)">
              Umfang
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setContentScope('selection')}
                className={`ob-btn h-9 justify-center rounded-lg border text-xs ${
                  contentScope === 'selection'
                    ? 'ob-btn-active'
                    : 'border-(--ob-border-strong)'
                }`}
              >
                Aktuelle Auswahl ({selectedCount})
              </button>
              <button
                type="button"
                disabled={totalCount === 0}
                onClick={() => setContentScope('board')}
                className={`ob-btn h-9 justify-center rounded-lg border text-xs ${
                  contentScope === 'board'
                    ? 'ob-btn-active'
                    : 'border-(--ob-border-strong)'
                }`}
              >
                Gesamtes Board ({totalCount})
              </button>
            </div>
          </div>

          {/* Name */}
          <div>
            <label
              htmlFor="template-name-input"
              className="mb-1.5 block text-xs font-medium text-(--ob-text-secondary)"
            >
              Name der Vorlage *
            </label>
            <input
              id="template-name-input"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="z. B. Seminar-Unterrichtsentwurf oder Wochenplan"
              className="h-9 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-3 text-xs outline-none focus:border-(--ob-accent)"
            />
          </div>

          {/* Category */}
          <div>
            <label
              htmlFor="template-category-input"
              className="mb-1.5 block text-xs font-medium text-(--ob-text-secondary)"
            >
              Kategorie
            </label>
            <input
              id="template-category-input"
              type="text"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setCategoryTouched(true)
              }}
              onKeyDown={(e) => e.stopPropagation()}
              className="h-9 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-3 text-xs outline-none focus:border-(--ob-accent)"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {SUGGESTED_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setCategory(cat)
                    setCategoryTouched(true)
                  }}
                  className="rounded-full bg-(--ob-surface-subtle) px-2 py-0.5 text-[11px] text-(--ob-text-muted) hover:bg-(--ob-surface-hover) hover:text-(--ob-text)"
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="template-desc-input"
              className="mb-1.5 block text-xs font-medium text-(--ob-text-secondary)"
            >
              Kurzbeschreibung (optional)
            </label>
            <textarea
              id="template-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Wofür eignet sich diese Vorlage?"
              className="w-full resize-none rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) p-2.5 text-xs outline-none focus:border-(--ob-accent)"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="ob-btn h-8 px-3 text-xs"
            >
              Abbrechen
            </button>
            <button
              id="confirm-save-template-btn"
              type="submit"
              disabled={!canSave}
              className="ob-btn ob-btn-primary h-8 px-4 text-xs"
            >
              {saving ? 'Speichere …' : 'Vorlage speichern'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
