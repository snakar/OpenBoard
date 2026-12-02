import { useState } from 'react'
import { BookmarkPlus, X } from 'lucide-react'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { createTemplateFromBoard } from '../templates/templateService'

const SUGGESTED_CATEGORIES = [
  'Eigene Vorlagen',
  'Unterricht & Didaktik',
  'Reflexion & Lernen',
  'Projektplanung',
  'Brainstorming',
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

  const totalCount = Object.keys(doc.nodes).length
  const selectedCount = selectedNodeIds.filter((id) => Boolean(doc.nodes[id])).length

  const [scope, setScope] = useState<'selection' | 'board'>(
    selectedCount > 0 ? 'selection' : 'board',
  )
  const [name, setName] = useState('')
  const [category, setCategory] = useState('Eigene Vorlagen')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)

  const canSave =
    name.trim().length > 0 &&
    (scope === 'selection' ? selectedCount > 0 : totalCount > 0) &&
    !saving

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    setSaving(true)
    try {
      const targetIds = scope === 'selection' ? selectedNodeIds : []
      const template = await createTemplateFromBoard(doc, targetIds, {
        name,
        description,
        category,
      })
      await saveTemplate(template)
      setOpen(false)
      showToast(`Vorlage „${template.name}“ gespeichert`, 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Vorlage konnte nicht gespeichert werden',
        'error',
      )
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
      <div className="ob-panel-lg ob-animate-in w-[min(460px,94vw)] overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-(--ob-border) px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookmarkPlus className="h-4 w-4 text-(--ob-accent)" />
            <h2 className="text-sm font-semibold">Als eigene Vorlage speichern</h2>
          </div>
          <button
            type="button"
            className="ob-btn h-7 w-7"
            onClick={() => setOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {/* Scope Selector */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-(--ob-text-secondary)">
              Umfang
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setScope('selection')}
                className={`ob-btn h-9 justify-center rounded-lg border text-xs ${
                  scope === 'selection'
                    ? 'ob-btn-active'
                    : 'border-(--ob-border-strong)'
                }`}
              >
                Aktuelle Auswahl ({selectedCount})
              </button>
              <button
                type="button"
                disabled={totalCount === 0}
                onClick={() => setScope('board')}
                className={`ob-btn h-9 justify-center rounded-lg border text-xs ${
                  scope === 'board'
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
              placeholder="z. B. Wochenplan Mathematik oder Retrospektive"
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
              onChange={(e) => setCategory(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              className="h-9 w-full rounded-lg border border-(--ob-border-strong) bg-(--ob-surface-subtle) px-3 text-xs outline-none focus:border-(--ob-accent)"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {SUGGESTED_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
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
