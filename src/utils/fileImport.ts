import type { BoardAssetMeta, NodeId, Point } from '../types/board'
import { createId } from './ids'
import { saveAssetBlob } from '../store/persistence'
import { flushPendingSave, useBoardStore } from '../store/boardStore'
import { useUIStore } from '../store/uiStore'
import { formatFileSize } from './fileMeta'

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024 // 50 MB (entspricht Supabase-Bucket-Limit)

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

  let mediaOffsetIndex = 0
  let fileStackIndex = 0
  for (const file of files) {
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    const isImage = file.type.startsWith('image/')

    const fileName =
      file.name ||
      (isPdf
        ? 'Dokument.pdf'
        : isImage
          ? `Bild-${new Date().toLocaleTimeString('de-DE')}.png`
          : `Datei-${new Date().toLocaleTimeString('de-DE')}`)

    if (file.size > MAX_FILE_SIZE_BYTES) {
      uiStore.showToast(
        `„${fileName}“ ist zu groß (${formatFileSize(file.size)} – maximal 50 MB pro Datei).`,
        'error',
      )
      continue
    }

    const targetPos: Point =
      isImage || isPdf
        ? {
            x: worldPosition.x + mediaOffsetIndex * 34,
            y: worldPosition.y + mediaOffsetIndex * 34,
          }
        : {
            x: worldPosition.x,
            y: worldPosition.y + fileStackIndex * 98,
          }
    if (isImage || isPdf) {
      mediaOffsetIndex += 1
    } else {
      fileStackIndex += 1
    }

    const assetId = createId('asset')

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
      } else {
        const uploadRes = await saveAssetBlob(assetId, file, fileName)
        if (uploadRes.cloudError) cloudUploadError = uploadRes.cloudError
        const meta: BoardAssetMeta = {
          id: assetId,
          name: fileName,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          createdAt: Date.now(),
        }
        const nodeId = boardStore.addFileNode(targetPos, meta)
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
          ? 'Datei auf dem Board abgelegt'
          : `${createdIds.length} Dateien auf dem Board abgelegt`,
        'success',
      )
    }
  }

  return createdIds
}
