import { memo, useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  Maximize2,
  ScrollText,
} from 'lucide-react'
import type { PdfNode } from '../types/board'
import { useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import {
  getPdfDocument,
  getPdfFirstPageThumbnail,
  renderPdfPageToCanvas,
} from '../pdf/pdfService'

interface InlinePdfPageProps {
  pdf: PDFDocumentProxy
  pageNumber: number
  width: number
  onVisible: (page: number) => void
}

function InlinePdfPage({ pdf, pageNumber, width, onVisible }: InlinePdfPageProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [visible, setVisible] = useState(pageNumber <= 2)
  const [rendered, setRendered] = useState(false)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true)
            if (entry.intersectionRatio >= 0.4) {
              onVisible(pageNumber)
            }
          }
        }
      },
      { rootMargin: '220px 0px', threshold: [0.05, 0.45] },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [pageNumber, onVisible])

  useEffect(() => {
    if (!visible || !canvasRef.current) return
    let cancelled = false
    let activeTask: RenderTask | null = null

    renderPdfPageToCanvas(pdf, pageNumber, canvasRef.current, Math.max(180, width))
      .then((task) => {
        if (!task) return
        // Ensure cancellation never emits an unhandled promise rejection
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
        // Ignore canceled renders
      })

    return () => {
      cancelled = true
      if (activeTask) {
        activeTask.promise.catch(() => {})
        activeTask.cancel()
      }
    }
  }, [pdf, pageNumber, width, visible])

  return (
    <div
      ref={wrapRef}
      data-inline-pdf-page={pageNumber}
      className="flex flex-col items-center"
    >
      <div
        className="overflow-hidden rounded-md bg-white shadow-xs ring-1 ring-black/10"
        style={{ minHeight: rendered ? undefined : Math.round(width * 1.41) }}
      >
        <canvas ref={canvasRef} className="block" />
      </div>
      <span className="mt-1 text-[10px] font-medium text-(--ob-text-muted)">
        {pageNumber}
      </span>
    </div>
  )
}

interface PdfNodeViewProps {
  node: PdfNode
}

export const PdfNodeView = memo(function PdfNodeView({ node }: PdfNodeViewProps) {
  const updateNode = useBoardStore((s) => s.updateNode)
  const openPdfModal = useUIStore((s) => s.openPdfModal)
  const readOnlyMode = useUIStore((s) => s.readOnlyMode)

  const [thumbUrl, setThumbUrl] = useState<string | null>(null)
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const [localDisplayMode, setLocalDisplayMode] = useState<'inline' | 'thumbnail' | null>(null)
  const [activePage, setActivePage] = useState(node.currentPage || 1)
  const scrollRef = useRef<HTMLDivElement>(null)

  const effectiveMode = readOnlyMode && localDisplayMode ? localDisplayMode : node.displayMode
  const isInline = effectiveMode === 'inline'

  // Load thumbnail in Startseiten-Modus
  useEffect(() => {
    if (isInline) return
    let alive = true
    getPdfFirstPageThumbnail(node.assetId, 420)
      .then((url) => {
        if (alive) {
          setError(null)
          setThumbUrl(url)
        }
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'PDF-Vorschau fehlgeschlagen')
        }
      })
    return () => {
      alive = false
    }
  }, [node.assetId, isInline, retryCount])

  // Load full PDF document in Seitenmodus (Inline-Scroll)
  useEffect(() => {
    if (!isInline) return
    let alive = true
    getPdfDocument(node.assetId)
      .then((doc) => {
        if (!alive) return
        setError(null)
        setPdfDoc(doc)
        if (!readOnlyMode && doc.numPages !== node.pageCount) {
          updateNode(
            node.id,
            (curr) =>
              curr.type === 'pdf' ? { ...curr, pageCount: doc.numPages } : curr,
            'PDF-Seitenanzahl aktualisieren',
          )
        }
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'PDF konnte nicht geladen werden')
        }
      })
    return () => {
      alive = false
    }
  }, [node.assetId, isInline, node.id, node.pageCount, readOnlyMode, updateNode, retryCount])

  const pageCount = pdfDoc?.numPages ?? node.pageCount

  const handleToggleMode = (e: React.MouseEvent) => {
    e.stopPropagation()
    const nextMode = isInline ? 'thumbnail' : 'inline'
    if (readOnlyMode) {
      setLocalDisplayMode(nextMode)
      return
    }
    updateNode(
      node.id,
      (curr) => {
        if (curr.type !== 'pdf') return curr
        return {
          ...curr,
          displayMode: nextMode,
          width: nextMode === 'inline' ? Math.max(curr.width, 420) : Math.min(curr.width, 320),
          height: nextMode === 'inline' ? Math.max(curr.height, 540) : Math.min(curr.height, 420),
        }
      },
      nextMode === 'inline' ? 'PDF-Seitenmodus aktivieren' : 'PDF-Startseiten-Modus aktivieren',
    )
  }

  const handleOpenModal = (e: React.MouseEvent) => {
    e.stopPropagation()
    openPdfModal({
      nodeId: node.id,
      assetId: node.assetId,
      title: node.title,
      initialPage: activePage,
    })
  }

  const scrollToInlinePage = (target: number) => {
    const safe = Math.max(1, Math.min(pageCount, target))
    setActivePage(safe)
    const container = scrollRef.current
    if (!container) return
    const el = container.querySelector<HTMLElement>(`[data-inline-pdf-page="${safe}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden rounded-xl border border-(--ob-border-strong) bg-(--ob-surface)"
      style={{ boxShadow: 'var(--ob-shadow-sm)' }}
    >
      {/* PDF Card Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-(--ob-border) bg-(--ob-surface-subtle) px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-red-500/12 text-red-600 dark:text-red-400">
            <FileText className="h-3.5 w-3.5" />
          </div>
          <span className="truncate text-xs font-semibold text-(--ob-text)">
            {node.title}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1" onMouseDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            title={
              isInline
                ? 'In Startseiten-Modus (Kompakt) wechseln'
                : 'In Seitenmodus (Inline-Scroll) wechseln'
            }
            onClick={handleToggleMode}
            className="ob-btn h-6 px-1.5 text-[11px]"
          >
            {isInline ? (
              <>
                <BookOpen className="h-3 w-3" />
                <span>Kompakt</span>
              </>
            ) : (
              <>
                <ScrollText className="h-3 w-3" />
                <span>Seiten</span>
              </>
            )}
          </button>
          <button
            type="button"
            title="PDF im großen Viewer öffnen"
            onClick={handleOpenModal}
            className="ob-btn h-6 w-6"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* PDF Body */}
      {error ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-4 text-center text-xs text-red-500">
          <span>{error}</span>
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setError(null)
              setRetryCount((c) => c + 1)
            }}
            className="ob-btn h-7 border border-(--ob-border-strong) px-3 text-xs text-(--ob-text)"
          >
            Erneut laden
          </button>
        </div>
      ) : isInline ? (
        /* Mode 1: Seitenmodus (Inline-Scroll) */
        <>
          <div
            ref={scrollRef}
            onWheel={(e) => {
              if (!e.ctrlKey && !e.metaKey) {
                e.stopPropagation()
              }
            }}
            onMouseDown={(e) => {
              // Allow scrollbar dragging without moving card
              if (e.target === scrollRef.current) return
            }}
            className="ob-scroll min-h-0 flex-1 overflow-y-auto bg-(--ob-canvas-bg) p-3"
          >
            {!pdfDoc ? (
              <div className="flex h-full items-center justify-center text-xs text-(--ob-text-muted)">
                PDF-Seiten werden geladen …
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3">
                {Array.from({ length: pdfDoc.numPages }, (_, i) => i + 1).map((num) => (
                  <InlinePdfPage
                    key={num}
                    pdf={pdfDoc}
                    pageNumber={num}
                    width={Math.max(180, node.width - 36)}
                    onVisible={setActivePage}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Inline Page Navigation Footer */}
          <div
            className="flex shrink-0 items-center justify-between border-t border-(--ob-border) bg-(--ob-surface) px-2.5 py-1.5 text-xs"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <span className="text-[11px] font-medium text-(--ob-text-muted)">
              Seitenmodus
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="ob-btn h-6 w-6"
                disabled={activePage <= 1}
                onClick={() => scrollToInlinePage(activePage - 1)}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[50px] text-center font-mono text-[11px] text-(--ob-text-secondary)">
                {activePage} / {pageCount}
              </span>
              <button
                type="button"
                className="ob-btn h-6 w-6"
                disabled={activePage >= pageCount}
                onClick={() => scrollToInlinePage(activePage + 1)}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      ) : (
        /* Mode 2: Startseiten-Modus (Kompakt / Vorschau) */
        <div
          onDoubleClick={handleOpenModal}
          className="group/pdf relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden bg-(--ob-canvas-bg) p-3"
        >
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={`${node.title} – Seite 1`}
              draggable={false}
              className="max-h-full max-w-full rounded-md bg-white object-contain shadow-sm ring-1 ring-black/10 select-none"
            />
          ) : (
            <div className="h-full w-full animate-pulse rounded-md bg-(--ob-surface-subtle)" />
          )}

          {/* Compact footer badge & Open CTA */}
          <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
            <span className="rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
              {pageCount} {pageCount === 1 ? 'Seite' : 'Seiten'}
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleOpenModal}
              className="ob-btn ob-btn-primary h-7 px-2.5 text-xs shadow-sm"
            >
              <Maximize2 className="h-3 w-3" />
              Öffnen
            </button>
          </div>
        </div>
      )}
    </div>
  )
})
