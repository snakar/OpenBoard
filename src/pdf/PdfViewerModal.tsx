import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react'
import { useUIStore } from '../store/uiStore'
import { getAssetObjectUrl } from '../store/persistence'
import { getPdfDocument, renderPdfPageToCanvas } from './pdfService'

interface ModalPageProps {
  pdf: PDFDocumentProxy
  pageNumber: number
  width: number
  onVisible: (pageNumber: number) => void
}

function ModalPdfPage({ pdf, pageNumber, width, onVisible }: ModalPageProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [shouldRender, setShouldRender] = useState(pageNumber <= 2)
  const [rendered, setRendered] = useState(false)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShouldRender(true)
            if (entry.intersectionRatio >= 0.35) {
              onVisible(pageNumber)
            }
          }
        }
      },
      { rootMargin: '350px 0px', threshold: [0.05, 0.4] },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [pageNumber, onVisible])

  useEffect(() => {
    if (!shouldRender || !canvasRef.current) return
    let cancelled = false
    let activeTask: RenderTask | null = null

    renderPdfPageToCanvas(pdf, pageNumber, canvasRef.current, width)
      .then((task) => {
        if (!task) return
        task.promise.catch(() => {})
        if (cancelled) {
          task.cancel()
          return
        }
        activeTask = task
        return task.promise
      })
      .then(() => {
        if (!cancelled) setRendered(true)
      })
      .catch(() => {
        // Ignore cancellation errors
      })

    return () => {
      cancelled = true
      if (activeTask) {
        activeTask.promise.catch(() => {})
        activeTask.cancel()
      }
    }
  }, [pdf, pageNumber, width, shouldRender])

  return (
    <div
      ref={containerRef}
      data-pdf-modal-page={pageNumber}
      className="relative flex flex-col items-center"
    >
      <div
        className="overflow-hidden rounded-lg bg-white shadow-md ring-1 ring-black/10"
        style={{ minHeight: rendered ? undefined : Math.round(width * 1.414) }}
      >
        <canvas ref={canvasRef} className="block" />
      </div>
      <span className="mt-2 text-xs font-medium text-(--ob-text-muted)">
        Seite {pageNumber}
      </span>
    </div>
  )
}

export function PdfViewerModal() {
  const pdfModal = useUIStore((s) => s.pdfModal)
  const closePdfModal = useUIStore((s) => s.closePdfModal)

  if (!pdfModal) return null

  return (
    <PdfViewerModalBody
      key={`${pdfModal.nodeId}:${pdfModal.assetId}`}
      assetId={pdfModal.assetId}
      title={pdfModal.title}
      initialPage={pdfModal.initialPage}
      onClose={closePdfModal}
    />
  )
}

interface PdfViewerModalBodyProps {
  assetId: string
  title: string
  initialPage: number
  onClose: () => void
}

function PdfViewerModalBody({
  assetId,
  title,
  initialPage,
  onClose,
}: PdfViewerModalBodyProps) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(initialPage || 1)
  const [scale, setScale] = useState(1)
  const scrollContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    getPdfDocument(assetId)
      .then((loaded) => {
        if (alive) {
          setError(null)
          setPdf(loaded)
        }
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'PDF konnte nicht geöffnet werden.')
        }
      })

    return () => {
      alive = false
    }
  }, [assetId])

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey, true)
    return () => window.removeEventListener('keydown', handleKey, true)
  }, [onClose])

  const pageCount = pdf?.numPages ?? 1
  const pageWidth = Math.round(760 * scale)

  const scrollToPage = (target: number) => {
    const safe = Math.max(1, Math.min(pageCount, target))
    setCurrentPage(safe)
    const container = scrollContainerRef.current
    if (!container) return
    const pageEl = container.querySelector<HTMLElement>(`[data-pdf-modal-page="${safe}"]`)
    pageEl?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleDownload = async () => {
    const url = await getAssetObjectUrl(assetId)
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = `${title || 'dokument'}.pdf`
    a.click()
  }

  return (
    <div
      id="pdf-viewer-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="ob-panel-lg ob-animate-in flex h-[90vh] w-[min(1040px,95vw)] flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-(--ob-border) px-5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-(--ob-accent-soft) text-(--ob-accent)">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold">{title}</h2>
              <p className="text-xs text-(--ob-text-muted)">
                PDF-Lesemodus · {pageCount} {pageCount === 1 ? 'Seite' : 'Seiten'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="ob-btn h-8 w-8"
              title="Vorherige Seite"
              disabled={currentPage <= 1}
              onClick={() => scrollToPage(currentPage - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[68px] text-center font-mono text-xs text-(--ob-text-secondary)">
              {currentPage} / {pageCount}
            </span>
            <button
              type="button"
              className="ob-btn h-8 w-8"
              title="Nächste Seite"
              disabled={currentPage >= pageCount}
              onClick={() => scrollToPage(currentPage + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="mx-1.5 h-4 w-px bg-(--ob-border)" />

            <button
              type="button"
              className="ob-btn h-8 w-8"
              title="Verkleinern"
              onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="ob-btn h-8 px-2 font-mono text-xs"
              title="100 % zurücksetzen"
              onClick={() => setScale(1)}
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              type="button"
              className="ob-btn h-8 w-8"
              title="Vergrößern"
              onClick={() => setScale((s) => Math.min(2, +(s + 0.15).toFixed(2)))}
            >
              <ZoomIn className="h-4 w-4" />
            </button>

            <div className="mx-1.5 h-4 w-px bg-(--ob-border)" />

            <button
              type="button"
              className="ob-btn h-8 px-2.5"
              title="PDF herunterladen"
              onClick={() => void handleDownload()}
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Download</span>
            </button>
            <button
              id="close-pdf-modal-btn"
              type="button"
              className="ob-btn h-8 w-8"
              title="Schließen (Esc)"
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable PDF Pages */}
        <div
          ref={scrollContainerRef}
          className="ob-scroll flex-1 overflow-auto bg-(--ob-canvas-bg) px-6 py-6"
        >
          {error ? (
            <div className="mx-auto max-w-md rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-center text-sm text-red-500">
              {error}
            </div>
          ) : !pdf ? (
            <div className="flex h-full items-center justify-center text-sm text-(--ob-text-muted)">
              PDF wird gerendert …
            </div>
          ) : (
            <div className="flex flex-col items-center gap-6">
              {Array.from({ length: pdf.numPages }, (_, i) => i + 1).map((pageNum) => (
                <ModalPdfPage
                  key={pageNum}
                  pdf={pdf}
                  pageNumber={pageNum}
                  width={pageWidth}
                  onVisible={setCurrentPage}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
