import * as pdfjsLib from 'pdfjs-dist'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { AssetId } from '../types/board'
import { loadAssetBlob } from '../store/persistence'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

const docCache = new Map<AssetId, Promise<PDFDocumentProxy>>()
const thumbnailCache = new Map<string, Promise<string>>()

export async function getPdfDocument(assetId: AssetId): Promise<PDFDocumentProxy> {
  const existing = docCache.get(assetId)
  if (existing) return existing

  const promise = (async () => {
    const blob = await loadAssetBlob(assetId)
    if (!blob) {
      throw new Error('PDF-Datei konnte nicht aus dem lokalen Speicher geladen werden.')
    }
    const buffer = await blob.arrayBuffer()
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
    return loadingTask.promise
  })()

  docCache.set(assetId, promise)
  promise.catch(() => {
    docCache.delete(assetId)
  })
  return promise
}

export async function getPdfPageCountFromBlob(blob: Blob): Promise<number> {
  const buffer = await blob.arrayBuffer()
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
  const doc = await loadingTask.promise
  const pages = doc.numPages
  await loadingTask.destroy()
  return pages
}

export async function renderPdfPageToCanvas(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetCssWidth: number,
): Promise<RenderTask | null> {
  const safePage = Math.max(1, Math.min(pdf.numPages, pageNumber))
  const page = await pdf.getPage(safePage)
  const unscaledViewport = page.getViewport({ scale: 1 })
  const cssScale = Math.max(0.25, targetCssWidth / unscaledViewport.width)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const viewport = page.getViewport({ scale: cssScale * dpr })

  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  canvas.style.width = `${Math.floor(unscaledViewport.width * cssScale)}px`
  canvas.style.height = `${Math.floor(unscaledViewport.height * cssScale)}px`

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const task = page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  })
  return task
}

export async function getPdfFirstPageThumbnail(
  assetId: AssetId,
  targetWidth = 420,
): Promise<string> {
  const key = `${assetId}:${targetWidth}`
  const cached = thumbnailCache.get(key)
  if (cached) return cached

  const promise = (async () => {
    const pdf = await getPdfDocument(assetId)
    const canvas = document.createElement('canvas')
    const task = await renderPdfPageToCanvas(pdf, 1, canvas, targetWidth)
    if (task) {
      await task.promise
    }
    return canvas.toDataURL('image/png')
  })()

  thumbnailCache.set(key, promise)
  promise.catch(() => {
    thumbnailCache.delete(key)
  })
  return promise
}
