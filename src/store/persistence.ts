import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  AssetId,
  BoardDocument,
  BoardExportBundle,
  BoardId,
  BoardSummary,
  BoardTemplate,
  TemplateId,
} from '../types/board'
import { createId } from '../utils/ids'
import { useAuthStore } from './authStore'
import { useUIStore } from './uiStore'
import { saveSharedBoardByToken } from '../services/shareService'
import {
  deleteCloudAssets,
  deleteCloudBoard,
  deleteCloudTemplate,
  downloadCloudAsset,
  fetchCloudBoard,
  fetchCloudBoardSummaries,
  fetchCloudTemplates,
  fetchReferencedCloudAssetIds,
  uploadCloudAsset,
  upsertCloudBoard,
  upsertCloudTemplate,
} from '../services/supabaseStorage'

interface OpenBoardDB extends DBSchema {
  boards: {
    key: BoardId
    value: BoardDocument
    indexes: { 'by-updated': number }
  }
  assets: {
    key: AssetId
    value: {
      id: AssetId
      /** Stored as ArrayBuffer to avoid Safari/WebKit Private-Mode Blob IndexedDB errors. */
      data?: ArrayBuffer
      /** Legacy Blob field preserved for existing local IndexedDB entries. */
      blob?: Blob
      mimeType: string
      name: string
      createdAt: number
    }
  }
  templates: {
    key: TemplateId
    value: BoardTemplate
    indexes: { 'by-created': number }
  }
}

const DB_NAME = 'openboard-local-db'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<OpenBoardDB>> | null = null

function getDB(): Promise<IDBPDatabase<OpenBoardDB>> {
  if (!dbPromise) {
    dbPromise = openDB<OpenBoardDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('boards')) {
          const store = db.createObjectStore('boards', { keyPath: 'meta.id' })
          store.createIndex('by-updated', 'meta.updatedAt')
        }
        if (!db.objectStoreNames.contains('assets')) {
          db.createObjectStore('assets', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('templates')) {
          const store = db.createObjectStore('templates', { keyPath: 'id' })
          store.createIndex('by-created', 'createdAt')
        }
      },
    })
  }
  return dbPromise
}

async function getSafeDB(): Promise<IDBPDatabase<OpenBoardDB> | null> {
  try {
    return await getDB()
  } catch {
    return null
  }
}

async function cacheAssetInIndexedDB(
  id: AssetId,
  blob: Blob,
  name: string,
): Promise<void> {
  const db = await getSafeDB()
  if (!db) return
  try {
    // Store raw ArrayBuffer instead of Blob/File: Safari Private Browsing throws
    // "Error preparing Blob/File data to be stored in object store" for Blob values.
    const data = await blob.arrayBuffer()
    await db.put('assets', {
      id,
      data,
      mimeType: blob.type || 'application/octet-stream',
      name,
      createdAt: Date.now(),
    })
  } catch {
    // Ignore quota or strict private-mode IndexedDB failures; in-memory & cloud cache remain active.
  }
}

function getActiveCloudUserId(): string | null {
  const auth = useAuthStore.getState()
  if (!auth.cloudEnabled || auth.localBypass || !auth.user) return null
  return auth.user.id
}

// Memory cache for Object URLs and Blobs to keep canvas rendering instant
const objectUrlCache = new Map<AssetId, string>()
const blobCache = new Map<AssetId, Blob>()

export async function saveBoardDocument(doc: BoardDocument): Promise<void> {
  const activeShare = useUIStore.getState().activeShareSession
  if (activeShare) {
    if (activeShare.accessLevel === 'edit') {
      await saveSharedBoardByToken(activeShare.token, doc)
    }
    return
  }

  const db = await getSafeDB()
  if (db) {
    try {
      await db.put('boards', doc)
    } catch {
      // Continue with cloud sync even if local IndexedDB write fails
    }
  }

  const cloudUserId = getActiveCloudUserId()
  if (cloudUserId) {
    await upsertCloudBoard(doc, cloudUserId)
  }
}

export async function loadBoardDocument(id: BoardId): Promise<BoardDocument | undefined> {
  const db = await getSafeDB()
  const cloudUserId = getActiveCloudUserId()

  if (cloudUserId) {
    try {
      const cloudDoc = await fetchCloudBoard(id)
      if (cloudDoc) {
        if (db) {
          try {
            await db.put('boards', cloudDoc)
          } catch {
            // Ignore local cache write failure
          }
        }
        return cloudDoc
      }
    } catch {
      // Fall back to local IndexedDB cache when offline
    }
  }

  if (!db) return undefined
  try {
    return await db.get('boards', id)
  } catch {
    return undefined
  }
}

function collectDocAssetIds(doc: BoardDocument | undefined): Set<AssetId> {
  const ids = new Set<AssetId>()
  if (!doc) return ids
  for (const id of Object.keys(doc.assets ?? {})) {
    ids.add(id)
  }
  for (const node of Object.values(doc.nodes ?? {})) {
    if (node.type === 'image' || node.type === 'pdf' || node.type === 'file') {
      ids.add(node.assetId)
    }
  }
  return ids
}

export async function deleteBoardDocument(id: BoardId): Promise<void> {
  const db = await getSafeDB()
  const cloudUserId = getActiveCloudUserId()

  // Snapshot board assets before deletion so we can prune orphaned Storage/IndexedDB blobs
  let deletedDoc: BoardDocument | undefined
  if (cloudUserId) {
    try {
      deletedDoc = await fetchCloudBoard(id)
    } catch {
      // Fall back to local copy below
    }
  }
  if (!deletedDoc && db) {
    try {
      deletedDoc = await db.get('boards', id)
    } catch {
      // Ignore local read failure
    }
  }
  const candidateAssets = collectDocAssetIds(deletedDoc)

  if (db) {
    try {
      await db.delete('boards', id)
    } catch {
      // Continue with cloud delete
    }
  }

  if (cloudUserId) {
    await deleteCloudBoard(id)
  }

  if (candidateAssets.size === 0) return

  // Keep any asset still referenced by another local or cloud board (e.g. duplicated boards)
  const stillReferenced = new Set<AssetId>()
  if (db) {
    try {
      const remainingLocal = await db.getAll('boards')
      for (const b of remainingLocal) {
        for (const aid of collectDocAssetIds(b)) stillReferenced.add(aid)
      }
    } catch {
      // Ignore local scan errors
    }
  }
  if (cloudUserId) {
    try {
      const cloudRefs = await fetchReferencedCloudAssetIds(id)
      for (const aid of cloudRefs) stillReferenced.add(aid)
    } catch {
      // If we couldn't verify remaining cloud references, skip cloud deletion to be safe
      return
    }
  }

  const orphaned = Array.from(candidateAssets).filter((aid) => !stillReferenced.has(aid))
  if (orphaned.length === 0) return

  for (const aid of orphaned) {
    blobCache.delete(aid)
    const objUrl = objectUrlCache.get(aid)
    if (objUrl) {
      URL.revokeObjectURL(objUrl)
      objectUrlCache.delete(aid)
    }
    if (db) {
      try {
        await db.delete('assets', aid)
      } catch {
        // Ignore IndexedDB delete failure
      }
    }
  }

  if (cloudUserId) {
    try {
      await deleteCloudAssets(orphaned)
    } catch {
      // Non-fatal cleanup error
    }
  }
}

export async function listBoardSummaries(): Promise<BoardSummary[]> {
  const cloudUserId = getActiveCloudUserId()
  if (cloudUserId) {
    try {
      return await fetchCloudBoardSummaries()
    } catch {
      // Fall back to IndexedDB cache when offline
    }
  }

  const db = await getSafeDB()
  if (!db) return []
  try {
    const docs = await db.getAll('boards')
    return docs
      .map((doc) => ({
        id: doc.meta.id,
        title: doc.meta.title,
        nodeCount: Object.keys(doc.nodes).length,
        ownerId: doc.meta.ownerId,
        isShared: doc.meta.isShared,
        createdAt: doc.meta.createdAt,
        updatedAt: doc.meta.updatedAt,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    return []
  }
}

export async function saveAssetBlob(
  id: AssetId,
  blob: Blob,
  name: string,
): Promise<{ cloudUploaded: boolean; cloudError?: string }> {
  blobCache.set(id, blob)
  const existingUrl = objectUrlCache.get(id)
  if (existingUrl) {
    URL.revokeObjectURL(existingUrl)
    objectUrlCache.delete(id)
  }

  await cacheAssetInIndexedDB(id, blob, name)

  const cloudUserId = getActiveCloudUserId()
  const activeShare = useUIStore.getState().activeShareSession
  const shouldUploadCloud =
    Boolean(cloudUserId) ||
    Boolean(activeShare && activeShare.accessLevel === 'edit')

  if (shouldUploadCloud) {
    try {
      await uploadCloudAsset(id, blob)
      return { cloudUploaded: true }
    } catch (err) {
      return {
        cloudUploaded: false,
        cloudError:
          err instanceof Error
            ? err.message
            : 'Datei konnte nicht in den Cloud-Speicher hochgeladen werden.',
      }
    }
  }

  return { cloudUploaded: false }
}

const CLOUD_ASSET_RETRY_DELAYS_MS = [0, 450, 1000, 2000]

export async function loadAssetBlob(id: AssetId): Promise<Blob | null> {
  const cached = blobCache.get(id)
  if (cached) return cached

  const db = await getSafeDB()
  if (db) {
    try {
      const record = await db.get('assets', id)
      if (record) {
        const restored = record.data
          ? new Blob([record.data], {
              type: record.mimeType || 'application/octet-stream',
            })
          : record.blob ?? null
        if (restored) {
          blobCache.set(id, restored)
          return restored
        }
      }
    } catch {
      // Ignore IndexedDB read failures and fall through to cloud storage
    }
  }

  const cloudUserId = getActiveCloudUserId()
  const activeShare = useUIStore.getState().activeShareSession
  if (cloudUserId || activeShare) {
    // Retry with short backoff in case a peer just broadcasted a freshly uploaded
    // image/PDF node milliseconds before Postgres committed the asset reference for Storage RLS.
    for (const delay of CLOUD_ASSET_RETRY_DELAYS_MS) {
      if (delay > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, delay))
      }
      const cloudBlob = await downloadCloudAsset(id)
      if (cloudBlob) {
        blobCache.set(id, cloudBlob)
        void cacheAssetInIndexedDB(id, cloudBlob, id)
        return cloudBlob
      }
    }
  }

  return null
}

export async function getAssetObjectUrl(id: AssetId): Promise<string | null> {
  const cached = objectUrlCache.get(id)
  if (cached) return cached
  const blob = await loadAssetBlob(id)
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  objectUrlCache.set(id, url)
  return url
}

export async function saveCustomTemplate(template: BoardTemplate): Promise<void> {
  const auth = useAuthStore.getState()
  const cloudUserId = getActiveCloudUserId()

  const normalized: BoardTemplate = {
    ...template,
    scope: template.scope ?? 'private',
    dsn: template.scope === 'dsn' ? (template.dsn?.trim() || null) : null,
    ownerId: template.ownerId ?? cloudUserId ?? undefined,
    createdByName: template.createdByName || auth.user?.name || '',
    updatedAt: Date.now(),
  }

  if (cloudUserId) {
    // Cloud write runs first so RLS permission rejections abort cleanly before caching locally
    await upsertCloudTemplate(normalized, cloudUserId, auth.user?.name ?? '')
  }

  const db = await getSafeDB()
  if (db) {
    try {
      await db.put('templates', normalized)
    } catch {
      // Non-fatal local cache write failure
    }
  }
}

export async function loadCustomTemplates(): Promise<BoardTemplate[]> {
  const cloudUserId = getActiveCloudUserId()
  if (cloudUserId) {
    try {
      const cloudTemplates = await fetchCloudTemplates()
      return cloudTemplates.sort(
        (a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt),
      )
    } catch {
      // Fall back to IndexedDB cache
    }
  }

  const db = await getSafeDB()
  if (!db) return []
  try {
    const list = await db.getAll('templates')
    return list.sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))
  } catch {
    return []
  }
}

export async function deleteCustomTemplate(id: TemplateId): Promise<void> {
  const cloudUserId = getActiveCloudUserId()
  if (cloudUserId) {
    await deleteCloudTemplate(id)
  }

  const db = await getSafeDB()
  if (db) {
    try {
      await db.delete('templates', id)
    } catch {
      // Non-fatal local cache delete failure
    }
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl)
  return res.blob()
}

export async function exportBoardToBundle(doc: BoardDocument): Promise<BoardExportBundle> {
  const embeddedAssets: Record<AssetId, string> = {}

  const referencedIds = new Set<AssetId>(Object.keys(doc.assets))
  for (const node of Object.values(doc.nodes)) {
    if (node.type === 'image' || node.type === 'pdf' || node.type === 'file') {
      referencedIds.add(node.assetId)
    }
  }

  for (const assetId of referencedIds) {
    const blob = await loadAssetBlob(assetId)
    if (blob) {
      embeddedAssets[assetId] = await blobToDataUrl(blob)
    }
  }

  return {
    format: 'openboard-export',
    schemaVersion: 1,
    exportedAt: Date.now(),
    document: doc,
    embeddedAssets,
  }
}

export async function importBoardFromBundle(raw: unknown): Promise<BoardDocument> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Ungültige Backup-Datei: Kein JSON-Objekt.')
  }

  const candidate = raw as Partial<BoardExportBundle>
  if (candidate.format !== 'openboard-export' || !candidate.document) {
    throw new Error('Ungültiges Format: Keine gültige OpenBoard-Backup-Datei.')
  }

  const doc = candidate.document
  if (!doc.meta || !doc.nodes || !doc.edges) {
    throw new Error('Unvollständiges Board-Dokument in der Backup-Datei.')
  }

  const now = Date.now()
  const newBoardId = createId('board')
  const assetIdMap = new Map<AssetId, AssetId>()

  const newAssets: BoardDocument['assets'] = {}
  const embedded = candidate.embeddedAssets ?? {}

  for (const [oldId, meta] of Object.entries(doc.assets ?? {})) {
    const nextAssetId = createId('asset')
    assetIdMap.set(oldId, nextAssetId)
    newAssets[nextAssetId] = { ...meta, id: nextAssetId }

    const dataUrl = embedded[oldId]
    if (dataUrl) {
      const blob = await dataUrlToBlob(dataUrl)
      await saveAssetBlob(nextAssetId, blob, meta.name)
    }
  }

  const newNodes: BoardDocument['nodes'] = {}
  for (const [nodeId, node] of Object.entries(doc.nodes)) {
    if (
      (node.type === 'image' || node.type === 'pdf' || node.type === 'file') &&
      assetIdMap.has(node.assetId)
    ) {
      newNodes[nodeId] = {
        ...node,
        assetId: assetIdMap.get(node.assetId)!,
      }
    } else {
      newNodes[nodeId] = { ...node }
    }
  }

  const importedDoc: BoardDocument = {
    schemaVersion: 1,
    meta: {
      id: newBoardId,
      title: `${doc.meta.title || 'Importiertes Board'} (Import)`,
      ownerId: getActiveCloudUserId() ?? undefined,
      isShared: false,
      createdAt: now,
      updatedAt: now,
    },
    nodes: newNodes,
    edges: { ...(doc.edges ?? {}) },
    assets: newAssets,
    groups: { ...(doc.groups ?? {}) },
  }

  await saveBoardDocument(importedDoc)
  return importedDoc
}
