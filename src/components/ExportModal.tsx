import { useMemo, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FileImage,
  FileJson,
  Printer,
  X,
} from 'lucide-react'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { exportBoardToBundle } from '../store/persistence'
import {
  downloadBlob,
  exportBoardToPng,
  exportMindmapToMarkdown,
  printBoardAsPdf,
  safeFilename,
  type ExportBackgroundMode,
} from '../utils/boardExport'

const BG_OPTIONS: Array<{ id: ExportBackgroundMode; label: string }> = [
  { id: 'theme', label: 'Aktuelles Theme' },
  { id: 'light', label: 'Hell' },
  { id: 'dark', label: 'Dunkel' },
  { id: 'transparent', label: 'Transparent' },
]

export function ExportModal() {
  const open = useUIStore((s) => s.exportModalOpen)
  const setOpen = useUIStore((s) => s.setExportModalOpen)
  const theme = useUIStore((s) => s.theme)
  const selectedNodeIds = useUIStore((s) => s.selectedNodeIds)
  const collapsedMindmapIds = useUIStore((s) => s.collapsedMindmapIds)
  const showToast = useUIStore((s) => s.showToast)

  const doc = useBoardStore((s) => s.document)

  const [bgMode, setBgMode] = useState<ExportBackgroundMode>('theme')
  const [busyAction, setBusyAction] = useState<'png' | 'pdf' | 'json' | null>(null)
  const [copiedMd, setCopiedMd] = useState(false)

  const mdExport = useMemo(
    () => exportMindmapToMarkdown(doc, selectedNodeIds),
    [doc, selectedNodeIds],
  )

  if (!open) return null

  const baseName = safeFilename(doc.meta.title)

  const handlePngExport = async () => {
    setBusyAction('png')
    try {
      const blob = await exportBoardToPng(doc, {
        theme,
        background: bgMode,
        scale: 2,
        collapsedMindmapIds,
      })
      downloadBlob(blob, `${baseName}.png`)
      showToast('PNG (2× HD) erfolgreich heruntergeladen', 'success')
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'PNG-Export fehlgeschlagen',
        'error',
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handlePrintPdf = async () => {
    setBusyAction('pdf')
    try {
      setOpen(false)
      await printBoardAsPdf(doc, collapsedMindmapIds)
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Druckansicht konnte nicht geöffnet werden',
        'error',
      )
    } finally {
      setBusyAction(null)
    }
  }

  const handleCopyMarkdown = async () => {
    if (!mdExport.markdown) return
    try {
      await navigator.clipboard.writeText(mdExport.markdown)
      setCopiedMd(true)
      showToast('Mindmap-Gliederung als Markdown kopiert', 'success')
      window.setTimeout(() => setCopiedMd(false), 1800)
    } catch {
      showToast('Zwischenablage nicht verfügbar', 'error')
    }
  }

  const handleDownloadMarkdown = () => {
    if (!mdExport.markdown) return
    const blob = new Blob([mdExport.markdown], { type: 'text/markdown;charset=utf-8' })
    downloadBlob(blob, `${baseName}-mindmap.md`)
    showToast('Mindmap als Markdown (.md) heruntergeladen', 'success')
  }

  const handleExportJson = async () => {
    setBusyAction('json')
    try {
      const bundle = await exportBoardToBundle(doc)
      const json = JSON.stringify(bundle, null, 2)
      const blob = new Blob([json], { type: 'application/json' })
      downloadBlob(blob, `${baseName}.openboard.json`)
      showToast('OpenBoard JSON-Backup exportiert', 'success')
    } catch {
      showToast('JSON-Export fehlgeschlagen', 'error')
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <div
      id="export-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
    >
      <div className="ob-panel-lg ob-animate-in w-[min(560px,95vw)] overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-(--ob-border) px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 text-(--ob-accent)" />
            <h2 className="text-sm font-semibold">Board exportieren</h2>
          </div>
          <button
            type="button"
            className="ob-btn h-7 w-7"
            onClick={() => setOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="ob-scroll max-h-[78vh] space-y-3.5 overflow-y-auto p-5">
          {/* 1. High-Res PNG */}
          <section className="rounded-xl border border-(--ob-border) bg-(--ob-surface-subtle)/60 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-(--ob-accent-soft) text-(--ob-accent)">
                  <FileImage className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-semibold">Als PNG-Bild (2× HD)</h3>
                  <p className="mt-0.5 text-[11px] text-(--ob-text-muted)">
                    Scharfe Grafik für Präsentationen, Arbeitsblätter oder Dokumentation.
                  </p>
                </div>
              </div>
              <button
                id="export-png-btn"
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handlePngExport()}
                className="ob-btn ob-btn-primary h-8 shrink-0 px-3 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                {busyAction === 'png' ? 'Erstelle …' : 'PNG laden'}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-(--ob-text-muted)">
                Hintergrund:
              </span>
              {BG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBgMode(opt.id)}
                  className={`ob-btn h-6 px-2 text-[11px] ${
                    bgMode === opt.id ? 'ob-btn-active' : 'bg-(--ob-surface)'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* 2. Print / Save as PDF */}
          <section className="flex items-center justify-between gap-3 rounded-xl border border-(--ob-border) bg-(--ob-surface-subtle)/60 p-3.5">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-(--ob-surface) text-(--ob-text-secondary) border border-(--ob-border)">
                <Printer className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold">Drucken / Als PDF speichern</h3>
                <p className="mt-0.5 text-[11px] text-(--ob-text-muted)">
                  Saubere Druckansicht im hellen Layout ohne Menüs &amp; Toolbars.
                </p>
              </div>
            </div>
            <button
              id="export-print-pdf-btn"
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handlePrintPdf()}
              className="ob-btn h-8 shrink-0 border border-(--ob-border-strong) bg-(--ob-surface) px-3 text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              Drucken / PDF
            </button>
          </section>

          {/* 3. Mindmap to Markdown Outline */}
          <section className="rounded-xl border border-(--ob-border) bg-(--ob-surface-subtle)/60 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-(--ob-surface) text-(--ob-text-secondary) border border-(--ob-border)">
                  <FileCode2 className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-semibold">Mindmap als Markdown-Gliederung</h3>
                  <p className="mt-0.5 text-[11px] text-(--ob-text-muted)">
                    {mdExport.rootCount > 0
                      ? `${mdExport.rootCount} Mindmap${mdExport.rootCount > 1 ? 's' : ''} (${mdExport.nodeCount} Knoten inkl. Notizen) als strukturierte Liste.`
                      : 'Keine Mindmap-Knoten auf diesem Board vorhanden.'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  id="export-md-copy-btn"
                  type="button"
                  disabled={!mdExport.markdown}
                  onClick={() => void handleCopyMarkdown()}
                  className="ob-btn h-8 border border-(--ob-border-strong) bg-(--ob-surface) px-2.5 text-xs"
                >
                  {copiedMd ? (
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Kopieren
                </button>
                <button
                  id="export-md-download-btn"
                  type="button"
                  disabled={!mdExport.markdown}
                  onClick={handleDownloadMarkdown}
                  className="ob-btn h-8 border border-(--ob-border-strong) bg-(--ob-surface) px-2.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  .md
                </button>
              </div>
            </div>

            {mdExport.markdown && (
              <pre className="ob-scroll mt-2.5 max-h-32 overflow-auto rounded-lg border border-(--ob-border) bg-(--ob-surface) p-2.5 font-mono text-[11px] leading-relaxed text-(--ob-text-secondary)">
                {mdExport.markdown}
              </pre>
            )}
          </section>

          {/* 4. Full OpenBoard JSON Backup */}
          <section className="flex items-center justify-between gap-3 rounded-xl border border-(--ob-border) bg-(--ob-surface-subtle)/60 p-3.5">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-(--ob-surface) text-(--ob-text-secondary) border border-(--ob-border)">
                <FileJson className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-xs font-semibold">OpenBoard JSON-Backup</h3>
                <p className="mt-0.5 text-[11px] text-(--ob-text-muted)">
                  Vollständige Sicherung inklusive eingebetteter Bilder &amp; PDFs zum späteren
                  Wiederimport.
                </p>
              </div>
            </div>
            <button
              id="export-json-modal-btn"
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleExportJson()}
              className="ob-btn h-8 shrink-0 border border-(--ob-border-strong) bg-(--ob-surface) px-3 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              {busyAction === 'json' ? 'Exportiere …' : '.json'}
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
