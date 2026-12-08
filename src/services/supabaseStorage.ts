import type {
  AssetId,
  BoardDocument,
  BoardId,
  BoardSummary,
  BoardTemplate,
  TemplateId,
  TemplateScope,
} from '../types/board'
import { getAppConfig } from '../config/env'
import { getSupabaseClient } from './supabaseClient'

interface BoardRow {
  id: string
  owner_id: string
  title: string
  document: BoardDocument
  is_shared: boolean
  created_at: string
  updated_at: string
}

interface TemplateRow {
  id: string
  owner_id: string
  name: string
  description: string
  category: string
  is_shared: boolean
  scope?: TemplateScope
  dsn?: string | null
  created_by_name?: string
  payload: BoardTemplate
  created_at: string
  updated_at?: string
}

export async function fetchCloudBoardSummaries(): Promise<BoardSummary[]> {
  const supabase = getSupabaseClient()
  if (!supabase) return []

  const { data, error } = await supabase
    .from('boards')
    .select('id, owner_id, title, is_shared, document, created_at, updated_at')
    .order('updated_at', { ascending: false })

  if (error) {
    throw new Error(`Boards konnten nicht geladen werden: ${error.message}`)
  }

  return ((data ?? []) as BoardRow[]).map((row) => ({
    id: row.id,
    title: row.title,
    ownerId: row.owner_id,
    isShared: row.is_shared,
    nodeCount: Object.keys(row.document?.nodes ?? {}).length,
    createdAt: new Date(row.created_at).getTime(),
    updatedAt: new Date(row.updated_at).getTime(),
  }))
}

export async function fetchCloudBoard(id: BoardId): Promise<BoardDocument | undefined> {
  const supabase = getSupabaseClient()
  if (!supabase) return undefined

  const { data, error } = await supabase
    .from('boards')
    .select('id, owner_id, title, is_shared, document, created_at, updated_at')
    .eq('id', id)
    .maybeSingle()

  if (error || !data) return undefined
  const row = data as BoardRow
  return {
    ...row.document,
    meta: {
      ...row.document.meta,
      id: row.id,
      title: row.title,
      ownerId: row.owner_id,
      isShared: row.is_shared,
      createdAt: new Date(row.created_at).getTime(),
      updatedAt: new Date(row.updated_at).getTime(),
    },
  }
}

export async function upsertCloudBoard(
  doc: BoardDocument,
  currentUserId: string,
): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase) return

  const ownerId = doc.meta.ownerId || currentUserId
  const normalizedDoc: BoardDocument = {
    ...doc,
    meta: {
      ...doc.meta,
      ownerId,
      isShared: Boolean(doc.meta.isShared),
    },
  }

  const { error } = await supabase.from('boards').upsert(
    {
      id: doc.meta.id,
      owner_id: ownerId,
      title: doc.meta.title,
      document: normalizedDoc,
      is_shared: Boolean(doc.meta.isShared),
      updated_at: new Date(doc.meta.updatedAt || Date.now()).toISOString(),
    },
    { onConflict: 'id' },
  )

  if (error) {
    throw new Error(`Board-Sync fehlgeschlagen: ${error.message}`)
  }
}

export async function deleteCloudBoard(id: BoardId): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase) return
  const { error } = await supabase.from('boards').delete().eq('id', id)
  if (error) {
    throw new Error(`Board konnte nicht gelöscht werden: ${error.message}`)
  }
}

export async function uploadCloudAsset(
  assetId: AssetId,
  blob: Blob,
): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase) return
  const bucket = getAppConfig().storageBucket

  const { error } = await supabase.storage.from(bucket).upload(assetId, blob, {
    upsert: false,
    contentType: blob.type || 'application/octet-stream',
  })

  if (error && !/already exists|duplicate/i.test(error.message)) {
    if (/mime type/i.test(error.message)) {
      throw new Error(
        `Dateityp wird vom Storage-Bucket noch blockiert (${error.message}). Bitte Migration 006_allow_any_file_uploads.sql in Supabase ausführen.`,
      )
    }
    throw new Error(`Datei-Upload zu Supabase Storage fehlgeschlagen: ${error.message}`)
  }
}

export async function downloadCloudAsset(assetId: AssetId): Promise<Blob | null> {
  const supabase = getSupabaseClient()
  if (!supabase) return null
  const bucket = getAppConfig().storageBucket

  const { data, error } = await supabase.storage.from(bucket).download(assetId)
  if (error || !data) return null
  return data
}

export async function fetchReferencedCloudAssetIds(
  excludeBoardId?: BoardId,
): Promise<Set<AssetId>> {
  const referenced = new Set<AssetId>()
  const supabase = getSupabaseClient()
  if (!supabase) return referenced

  const { data, error } = await supabase.from('boards').select('id, document')
  if (error || !data) return referenced

  for (const row of data as Array<{ id: string; document?: BoardDocument }>) {
    if (excludeBoardId && row.id === excludeBoardId) continue
    const doc = row.document
    if (!doc) continue
    for (const id of Object.keys(doc.assets ?? {})) {
      referenced.add(id)
    }
    for (const node of Object.values(doc.nodes ?? {})) {
      if (node.type === 'image' || node.type === 'pdf' || node.type === 'file') {
        referenced.add(node.assetId)
      }
    }
  }
  return referenced
}

export async function deleteCloudAssets(assetIds: AssetId[]): Promise<void> {
  if (assetIds.length === 0) return
  const supabase = getSupabaseClient()
  if (!supabase) return
  const bucket = getAppConfig().storageBucket
  await supabase.storage.from(bucket).remove(assetIds)
}

export async function fetchCloudTemplates(): Promise<BoardTemplate[]> {
  const supabase = getSupabaseClient()
  if (!supabase) return []

  let rows: TemplateRow[] = []

  const primary = await supabase
    .from('templates')
    .select(
      'id, owner_id, name, description, category, is_shared, scope, dsn, created_by_name, payload, created_at, updated_at',
    )
    .order('updated_at', { ascending: false })

  if (primary.error) {
    // Graceful fallback if SQL migration 004 has not yet been applied
    const legacy = await supabase
      .from('templates')
      .select('id, owner_id, name, description, category, is_shared, payload, created_at')
      .order('created_at', { ascending: false })
    if (legacy.error) return []
    rows = (legacy.data ?? []) as TemplateRow[]
  } else {
    rows = (primary.data ?? []) as TemplateRow[]
  }

  return rows.map((row) => {
    const scope: TemplateScope =
      row.scope === 'global' || row.scope === 'dsn' || row.scope === 'private'
        ? row.scope
        : 'private'
    const dsn = scope === 'dsn' ? (row.dsn?.trim() || null) : null
    return {
      ...row.payload,
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category,
      isBuiltIn: false,
      scope,
      dsn,
      ownerId: row.owner_id,
      createdByName: row.created_by_name || row.payload?.createdByName || '',
      createdAt: new Date(row.created_at).getTime(),
      updatedAt: row.updated_at
        ? new Date(row.updated_at).getTime()
        : new Date(row.created_at).getTime(),
    }
  })
}

export async function upsertCloudTemplate(
  template: BoardTemplate,
  currentUserId: string,
  currentUserName = '',
): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase) return

  const scope: TemplateScope =
    template.scope === 'global' || template.scope === 'dsn' || template.scope === 'private'
      ? template.scope
      : 'private'
  const dsn = scope === 'dsn' ? (template.dsn?.trim() || null) : null
  const ownerId = template.ownerId || currentUserId
  const createdByName = template.createdByName || currentUserName
  const nowIso = new Date(template.updatedAt || Date.now()).toISOString()

  const normalizedPayload: BoardTemplate = {
    ...template,
    scope,
    dsn,
    ownerId,
    createdByName,
  }

  const { error } = await supabase.from('templates').upsert(
    {
      id: template.id,
      owner_id: ownerId,
      name: template.name,
      description: template.description,
      category: template.category,
      is_shared: scope !== 'private',
      scope,
      dsn,
      created_by_name: createdByName,
      payload: normalizedPayload,
      updated_at: nowIso,
    },
    { onConflict: 'id' },
  )

  if (error) {
    if (/row-level security|permission denied/i.test(error.message)) {
      throw new Error(
        scope === 'global'
          ? 'Keine Berechtigung: Globale Vorlagen dürfen nur von Mitgliedern der Gruppe „authentik Admins“ verwaltet werden.'
          : scope === 'dsn'
            ? 'Keine Berechtigung: Standort-Vorlagen dürfen nur von „openboard-admin“ der passenden Dienststelle (DSN) oder „authentik Admins“ verwaltet werden.'
            : `Vorlage konnte nicht gespeichert werden: ${error.message}`,
      )
    }
    throw new Error(`Vorlage konnte nicht synchronisiert werden: ${error.message}`)
  }
}

export async function deleteCloudTemplate(id: TemplateId): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase) return
  const { error } = await supabase.from('templates').delete().eq('id', id)
  if (error) {
    throw new Error(`Vorlage konnte nicht gelöscht werden: ${error.message}`)
  }
}
