import type { BoardAssetMeta, NodeId, Point } from '../types/board'
import { createId } from './ids'
import { saveAssetBlob } from '../store/persistence'
import { flushPendingSave, useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'

function readImageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      const dims = { width: img.naturalWidth || 400, height: img.naturalHeight || 300 }
      URL.revokeObjectURL(url)
      resolve(dims)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      resolve({ width: 400, height: 300 })
    }
    img.src = url
  })
}

export async function importMediaFiles(
  files: File[],
  worldPosition: Point,
): Promise<NodeId[]> {
  const createdIds: NodeId[] = []
  let cloudUploadError: string | null = null
  const boardStore = useBoardStore.getState()
  const uiStore = useUIStore.getState()

  let offsetIndex = 0
  for (const file of files) {
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    const isImage = file.type.startsWith('image/')

    if (!isPdf && !isImage) {
      continue
    }

    const targetPos: Point = {
      x: worldPosition.x + offsetIndex * 34,
      y: worldPosition.y + offsetIndex * 34,
    }
    offsetIndex += 1

    const assetId = createId('asset')
    const fileName =
      file.name || (isPdf ? 'Dokument.pdf' : `Bild-${new Date().toLocaleTimeString('de-DE')}.png`)

    try {
      if (isImage) {
        const dims = await readImageDimensions(file)
        const uploadRes = await saveAssetBlob(assetId, file, fileName)
        if (uploadRes.cloudError) cloudUploadError = uploadRes.cloudError
        const meta: BoardAssetMeta = {
          id: assetId,
          name: fileName,
          mimeType: file.type || 'image/png',
          size: file.size,
          width: dims.width,
          height: dims.height,
          createdAt: Date.now(),
        }
        const nodeId = boardStore.addImageNode(targetPos, meta, dims.width, dims.height)
        createdIds.push(nodeId)
      } else if (isPdf) {
        let pageCount = 1
        try {
          const { getPdfPageCountFromBlob } = await import('../pdf/pdfService')
          pageCount = await getPdfPageCountFromBlob(file)
        } catch {
          pageCount = 1
        }
        const uploadRes = await saveAssetBlob(assetId, file, fileName)
        if (uploadRes.cloudError) cloudUploadError = uploadRes.cloudError
        const meta: BoardAssetMeta = {
          id: assetId,
          name: fileName,
          mimeType: 'application/pdf',
          size: file.size,
          pageCount,
          createdAt: Date.now(),
        }
        const nodeId = boardStore.addPdfNode(targetPos, meta, pageCount)
        createdIds.push(nodeId)
      }
    } catch (err) {
      uiStore.showToast(
        err instanceof Error
          ? `Fehler beim Import von „${fileName}“: ${err.message}`
          : `Datei „${fileName}“ konnte nicht eingefügt werden.`,
        'error',
      )
    }
  }

  if (createdIds.length > 0) {
    // Immediately flush boards.document -> 'assets' to Postgres so Storage RLS
    // lets all collaborators download the newly uploaded file right away.
    try {
      await flushPendingSave()
    } catch {
      // Auto-save retry handles transient errors
    }

    uiStore.selectNodes(createdIds)
    if (cloudUploadError) {
      uiStore.showToast(
        `Datei lokal eingefügt, aber Cloud-Upload fehlgeschlagen: ${cloudUploadError}`,
        'error',
      )
    } else {
      uiStore.showToast(
        createdIds.length === 1
          ? 'Datei auf dem Board eingefügt'
          : `${createdIds.length} Dateien auf dem Board eingefügt`,
        'success',
      )
    }
  }

  return createdIds
}
