import type {
  BoardDocument,
  BoardId,
  BoardShareLink,
  ShareAccessLevel,
  SharedTemplateSummary,
  TemplateId,
  TemplateScope,
} from '../types/board'
import { createId } from '../utils/ids'
import { getSupabaseClient } from './supabaseClient'

interface ShareLinkRow {
  id: string
  token: string
  board_id: string
  owner_id: string
  label: string
  access_level: ShareAccessLevel
  require_auth: boolean
  expires_at: string | null
  created_at: string
  last_accessed_at: string | null
  boards?: { title: string } | { title: string }[] | null
}

interface OwnedTemplateRow {
  id: string
  name: string
  category: string
  description: string
  is_shared: boolean
  scope?: TemplateScope
  dsn?: string | null
  payload: { nodes?: unknown[] } | null
  created_at: string
}

export type ResolveShareResult =
  | {
      status: 'ok'
      linkId: string
      boardId: BoardId
      title: string
      label: string
      accessLevel: ShareAccessLevel
      requireAuth: boolean
      expiresAt: number | null
      document: BoardDocument
    }
  | {
      status: 'auth_required'
      boardTitle: string
      accessLevel: ShareAccessLevel
      expiresAt: number | null
    }
  | {
      status: 'expired'
      expiresAt: number | null
    }
  | {
      status: 'not_found'
    }

function mapRow(row: ShareLinkRow): BoardShareLink {
  const boardRel = Array.isArray(row.boards) ? row.boards[0] : row.boards
  return {
    id: row.id,
    token: row.token,
    boardId: row.board_id,
    boardTitle: boardRel?.title,
    ownerId: row.owner_id,
    label: row.label ?? '',
    accessLevel: row.access_level === 'view' ? 'view' : 'edit',
    requireAuth: Boolean(row.require_auth),
    expiresAt: row.expires_at ? new Date(row.expires_at).getTime() : null,
    createdAt: new Date(row.created_at).getTime(),
    lastAccessedAt: row.last_accessed_at
      ? new Date(row.last_accessed_at).getTime()
      : null,
  }
}

export function buildShareUrl(token: string): string {
  const url = new URL(window.location.origin + window.location.pathname)
  url.searchParams.set('share', token)
  return url.toString()
}

export function isShareLinkExpired(link: Pick<BoardShareLink, 'expiresAt'>): boolean {
  return link.expiresAt !== null && link.expiresAt <= Date.now()
}

export async function listBoardShareLinks(boardId: BoardId): Promise<BoardShareLink[]> {
  const supabase = getSupabaseClient()
  if (!supabase) return []

  const { data, error } = await supabase
    .from('board_share_links')
    .select(
      'id, token, board_id, owner_id, label, access_level, require_auth, expires_at, created_at, last_accessed_at, boards(title)',
    )
    .eq('board_id', boardId)
    .order('created_at', { ascending: false })

  if (error) {
    throw new Error(`Freigabe-Links konnten nicht geladen werden: ${error.message}`)
  }

  return ((data ?? []) as ShareLinkRow[]).map(mapRow)
}

export async function listAllMyShareLinks(ownerId: string): Promise<BoardShareLink[]> {
  const supabase = getSupabaseClient()
  if (!supabase) return []

  const { data, error } = await supabase
    .from('board_share_links')
    .select(
      'id, token, board_id, owner_id, label, access_level, require_auth, expires_at, created_at, last_accessed_at, boards(title)',
    )
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })

  if (error) {
    throw new Error(`Übersicht konnte nicht geladen werden: ${error.message}`)
  }

  return ((data ?? []) as ShareLinkRow[]).map(mapRow)
}

export async function createBoardShareLink(params: {
  boardId: BoardId
  ownerId: string
  label: string
  accessLevel: ShareAccessLevel
  requireAuth: boolean
  expiresAt: number | null
}): Promise<BoardShareLink> {
  const supabase = getSupabaseClient()
  if (!supabase) {
    throw new Error('Linkfreigaben benötigen eine aktive Supabase-Verbindung.')
  }

  const id = createId('slink')
  const token = `${createId('shr')}${createId()}`

  const { data, error } = await supabase
    .from('board_share_links')
    .insert({
      id,
      token,
      board_id: params.boardId,
      owner_id: params.ownerId,
      label: params.label.trim(),
      access_level: params.accessLevel,
      require_auth: params.requireAuth,
      expires_at: params.expiresAt ? new Date(params.expiresAt).toISOString() : null,
    })
    .select(
      'id, token, board_id, owner_id, label, access_level, require_auth, expires_at, created_at, last_accessed_at, boards(title)',
    )
    .single()

  if (error || !data) {
    throw new Error(
      `Freigabe-Link konnte nicht erstellt werden: ${error?.message ?? 'Unbekannter Fehler'}`,
    )
  }

  return mapRow(data as ShareLinkRow)
}

export async function updateBoardShareLink(
  linkId: string,
  updates: {
    label?: string
    accessLevel?: ShareAccessLevel
    requireAuth?: boolean
    expiresAt?: number | null
  },
): Promise<BoardShareLink> {
  const supabase = getSupabaseClient()
  if (!supabase) {
    throw new Error('Keine aktive Supabase-Verbindung.')
  }

  const payload: Record<string, unknown> = {}
  if (updates.label !== undefined) payload.label = updates.label.trim()
  if (updates.accessLevel !== undefined) payload.access_level = updates.accessLevel
  if (updates.requireAuth !== undefined) payload.require_auth = updates.requireAuth
  if (updates.expiresAt !== undefined) {
    payload.expires_at = updates.expiresAt
      ? new Date(updates.expiresAt).toISOString()
      : null
  }

  const { data, error } = await supabase
    .from('board_share_links')
    .update(payload)
    .eq('id', linkId)
    .select(
      'id, token, board_id, owner_id, label, access_level, require_auth, expires_at, created_at, last_accessed_at, boards(title)',
    )
    .single()

  if (error || !data) {
    throw new Error(
      `Freigabe-Link konnte nicht aktualisiert werden: ${error?.message ?? 'Unbekannter Fehler'}`,
    )
  }

  return mapRow(data as ShareLinkRow)
}

export async function deleteBoardShareLink(linkId: string): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase) return
  const { error } = await supabase.from('board_share_links').delete().eq('id', linkId)
  if (error) {
    throw new Error(`Freigabe-Link konnte nicht entfernt werden: ${error.message}`)
  }
}

export async function listMyOwnedTemplates(
  ownerId: string,
): Promise<SharedTemplateSummary[]> {
  const supabase = getSupabaseClient()
  if (!supabase) return []

  let rows: OwnedTemplateRow[] = []
  const primary = await supabase
    .from('templates')
    .select('id, name, category, description, is_shared, scope, dsn, payload, created_at')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })

  if (primary.error) {
    const legacy = await supabase
      .from('templates')
      .select('id, name, category, description, is_shared, payload, created_at')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
    if (legacy.error) return []
    rows = (legacy.data ?? []) as OwnedTemplateRow[]
  } else {
    rows = (primary.data ?? []) as OwnedTemplateRow[]
  }

  return rows.map((row) => {
    const scope: TemplateScope =
      row.scope === 'global' || row.scope === 'dsn' || row.scope === 'private'
        ? row.scope
        : 'private'
    return {
      id: row.id,
      name: row.name,
      category: row.category,
      description: row.description,
      scope,
      dsn: scope === 'dsn' ? (row.dsn?.trim() || null) : null,
      isShared: scope !== 'private',
      nodeCount: Array.isArray(row.payload?.nodes) ? row.payload.nodes.length : 0,
      createdAt: new Date(row.created_at).getTime(),
    }
  })
}

export async function setTemplateScope(
  templateId: TemplateId,
  scope: TemplateScope,
  dsn: string | null = null,
): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase) return
  const normalizedDsn = scope === 'dsn' ? (dsn?.trim() || null) : null
  const { error } = await supabase
    .from('templates')
    .update({
      scope,
      dsn: normalizedDsn,
      is_shared: scope !== 'private',
      updated_at: new Date().toISOString(),
    })
    .eq('id', templateId)
  if (error) {
    throw new Error(`Vorlagen-Geltungsbereich konnte nicht geändert werden: ${error.message}`)
  }
}

export async function setBoardTeamShared(
  boardId: BoardId,
  isShared: boolean,
): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase) return
  const { error } = await supabase
    .from('boards')
    .update({ is_shared: isShared, updated_at: new Date().toISOString() })
    .eq('id', boardId)
  if (error) {
    throw new Error(`Board-Freigabe konnte nicht geändert werden: ${error.message}`)
  }
}

export async function resolveShareLinkToken(token: string): Promise<ResolveShareResult> {
  const supabase = getSupabaseClient()
  if (!supabase) return { status: 'not_found' }

  const { data, error } = await supabase.rpc('resolve_share_link', { p_token: token })
  if (error || !data || typeof data !== 'object') {
    return { status: 'not_found' }
  }

  const res = data as Record<string, unknown>
  if (res.status === 'expired') {
    return {
      status: 'expired',
      expiresAt: typeof res.expires_at === 'string' ? new Date(res.expires_at).getTime() : null,
    }
  }
  if (res.status === 'auth_required') {
    return {
      status: 'auth_required',
      boardTitle: String(res.board_title ?? 'Geteiltes Board'),
      accessLevel: res.access_level === 'view' ? 'view' : 'edit',
      expiresAt: typeof res.expires_at === 'string' ? new Date(res.expires_at).getTime() : null,
    }
  }
  if (res.status === 'ok' && res.document && typeof res.document === 'object') {
    const doc = res.document as BoardDocument
    return {
      status: 'ok',
      linkId: String(res.link_id ?? ''),
      boardId: String(res.board_id ?? doc.meta?.id ?? ''),
      title: String(res.title ?? doc.meta?.title ?? 'Geteiltes Board'),
      label: String(res.label ?? ''),
      accessLevel: res.access_level === 'view' ? 'view' : 'edit',
      requireAuth: Boolean(res.require_auth),
      expiresAt: typeof res.expires_at === 'string' ? new Date(res.expires_at).getTime() : null,
      document: {
        ...doc,
        meta: {
          ...doc.meta,
          id: String(res.board_id ?? doc.meta?.id ?? ''),
          title: String(res.title ?? doc.meta?.title ?? 'Geteiltes Board'),
        },
      },
    }
  }

  return { status: 'not_found' }
}

export async function saveSharedBoardByToken(
  token: string,
  doc: BoardDocument,
): Promise<boolean> {
  const supabase = getSupabaseClient()
  if (!supabase) return false

  const { data, error } = await supabase.rpc('update_shared_board_by_token', {
    p_token: token,
    p_title: doc.meta.title,
    p_document: doc,
  })
  if (error) return false
  return Boolean(data)
}
