import { create } from 'zustand'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  BoardDocument,
  BoardId,
  BoardNode,
  DocumentPatch,
  NodeId,
  Point,
  RemoteCollaborator,
} from '../types/board'
import type { AuthUser } from '../store/authStore'
import { getSupabaseClient } from './supabaseClient'
import { createId } from '../utils/ids'

const CLIENT_ID = createId('client')

interface PatchBroadcastPayload {
  senderClientId: string
  patch: DocumentPatch
}

interface RealtimeStoreState {
  connected: boolean
  boardId: BoardId | null
  collaborators: RemoteCollaborator[]
  lastError: string | null
}

export const useRealtimeStore = create<RealtimeStoreState>(() => ({
  connected: false,
  boardId: null,
  collaborators: [],
  lastError: null,
}))

interface ConnectRealtimeOptions {
  boardId: BoardId
  user: AuthUser
  isAuthenticated: boolean
  onRemotePatch: (patch: DocumentPatch) => void
  onRemoteDocument?: (doc: BoardDocument) => void
  onConnected?: () => void
}

let activeChannel: RealtimeChannel | null = null
let activeOptions: ConnectRealtimeOptions | null = null
let activeUser: AuthUser | null = null
let latestCursor: Point | null = null
let latestSelection: NodeId[] = []
let presenceTimer: number | null = null
let reconnectTimer: number | null = null
let reconnectAttempt = 0
let connectionGeneration = 0

// Throttled live draft broadcast (for real-time typing in mindmaps & cards)
let draftTimer: number | null = null
let pendingDraftNodes: Record<NodeId, BoardNode> = {}

export function getRealtimeClientId(): string {
  return CLIENT_ID
}

function clearTimers(): void {
  if (presenceTimer !== null) {
    window.clearTimeout(presenceTimer)
    presenceTimer = null
  }
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
  if (draftTimer !== null) {
    window.clearTimeout(draftTimer)
    draftTimer = null
  }
  pendingDraftNodes = {}
}

export function disconnectBoardRealtime(): void {
  connectionGeneration += 1
  clearTimers()
  activeOptions = null
  activeUser = null
  reconnectAttempt = 0

  if (activeChannel) {
    const supabase = getSupabaseClient()
    if (supabase) {
      void supabase.removeChannel(activeChannel)
    } else {
      void activeChannel.unsubscribe()
    }
    activeChannel = null
  }
  useRealtimeStore.setState({
    connected: false,
    boardId: null,
    collaborators: [],
    lastError: null,
  })
}

function scheduleReconnect(expectedGen: number): void {
  if (expectedGen !== connectionGeneration || !activeOptions) return
  if (reconnectTimer !== null) return
  const delay = Math.min(15000, 2000 * Math.pow(2, reconnectAttempt))
  reconnectAttempt += 1
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null
    if (expectedGen !== connectionGeneration || !activeOptions) return
    void subscribeChannel(activeOptions, expectedGen)
  }, delay)
}

async function subscribeChannel(
  opts: ConnectRealtimeOptions,
  expectedGen: number,
): Promise<void> {
  const supabase = getSupabaseClient()
  if (!supabase || expectedGen !== connectionGeneration) return

  if (activeChannel) {
    try {
      await supabase.removeChannel(activeChannel)
    } catch {
      // Ignore cleanup errors
    }
    activeChannel = null
  }

  if (expectedGen !== connectionGeneration) return

  try {
    await supabase.realtime.setAuth()
  } catch {
    // Continue with anon key when no authenticated JWT exists
  }

  if (expectedGen !== connectionGeneration) return

  const channel = supabase.channel(`openboard:board:${opts.boardId}`, {
    config: {
      broadcast: { self: false },
      presence: { key: CLIENT_ID },
    },
  })

  channel.on('broadcast', { event: 'doc_patch' }, ({ payload }) => {
    if (expectedGen !== connectionGeneration) return
    const data = payload as PatchBroadcastPayload | undefined
    if (!data || data.senderClientId === CLIENT_ID || !data.patch) return
    opts.onRemotePatch(data.patch)
  })

  // Authenticated clients also receive Postgres row updates as an extra consistency signal
  if (opts.isAuthenticated && opts.onRemoteDocument) {
    const onRemoteDocument = opts.onRemoteDocument
    channel.on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'boards',
        filter: `id=eq.${opts.boardId}`,
      },
      (payload) => {
        if (expectedGen !== connectionGeneration) return
        const row = payload.new as {
          id?: string
          title?: string
          document?: BoardDocument
          is_shared?: boolean
          updated_at?: string
        } | null
        if (!row?.document) return
        onRemoteDocument({
          ...row.document,
          meta: {
            ...row.document.meta,
            id: row.id ?? row.document.meta.id,
            title: row.title ?? row.document.meta.title,
            isShared:
              typeof row.is_shared === 'boolean'
                ? row.is_shared
                : row.document.meta.isShared,
            updatedAt: row.updated_at
              ? new Date(row.updated_at).getTime()
              : row.document.meta.updatedAt,
          },
        })
      },
    )
  }

  const syncPresence = () => {
    if (expectedGen !== connectionGeneration) return
    const state = channel.presenceState<RemoteCollaborator>()
    const peers: RemoteCollaborator[] = []
    for (const [key, metas] of Object.entries(state)) {
      if (key === CLIENT_ID) continue
      const latest = metas[metas.length - 1]
      if (latest) {
        peers.push({
          clientId: key,
          userId: latest.userId,
          name: latest.name,
          color: latest.color,
          cursor: latest.cursor ?? null,
          selectedNodeIds: latest.selectedNodeIds ?? [],
          lastSeen: latest.lastSeen ?? Date.now(),
        })
      }
    }
    useRealtimeStore.setState({ collaborators: peers })
  }

  channel.on('presence', { event: 'sync' }, syncPresence)
  channel.on('presence', { event: 'join' }, syncPresence)
  channel.on('presence', { event: 'leave' }, syncPresence)

  activeChannel = channel

  channel.subscribe((status, err) => {
    if (expectedGen !== connectionGeneration) return

    if (status === 'SUBSCRIBED') {
      reconnectAttempt = 0
      useRealtimeStore.setState({
        connected: true,
        boardId: opts.boardId,
        lastError: null,
      })
      void channel.track({
        clientId: CLIENT_ID,
        userId: opts.user.id,
        name: opts.user.name,
        color: opts.user.color,
        cursor: latestCursor,
        selectedNodeIds: latestSelection,
        lastSeen: Date.now(),
      })
      opts.onConnected?.()
    } else if (
      status === 'CLOSED' ||
      status === 'CHANNEL_ERROR' ||
      status === 'TIMED_OUT'
    ) {
      const reason = err?.message ?? status
      console.warn(`[OpenBoard Realtime] Kanal-Status: ${reason} – starte Auto-Reconnect`)
      useRealtimeStore.setState({
        connected: false,
        lastError: reason,
      })
      scheduleReconnect(expectedGen)
    }
  })
}

export function connectBoardRealtime(opts: ConnectRealtimeOptions): void {
  const supabase = getSupabaseClient()
  if (!supabase) return

  disconnectBoardRealtime()
  activeOptions = opts
  activeUser = opts.user
  const expectedGen = connectionGeneration

  void subscribeChannel(opts, expectedGen)
}

export function broadcastDocumentPatch(patch: DocumentPatch): void {
  if (!activeChannel || !useRealtimeStore.getState().connected) return
  void activeChannel.send({
    type: 'broadcast',
    event: 'doc_patch',
    payload: {
      senderClientId: CLIENT_ID,
      patch,
    } satisfies PatchBroadcastPayload,
  })
}

/**
 * Throttled live draft broadcast while typing inside Mindmap nodes or Cards so
 * remote peers see text and bullet lists appear in real time without touching local Undo history.
 */
export function broadcastLiveNodeDraft(node: BoardNode): void {
  if (!activeChannel || !useRealtimeStore.getState().connected) return
  pendingDraftNodes[node.id] = node
  if (draftTimer !== null) return

  draftTimer = window.setTimeout(() => {
    draftTimer = null
    const batch = pendingDraftNodes
    pendingDraftNodes = {}
    if (Object.keys(batch).length > 0) {
      broadcastDocumentPatch({ nodes: batch })
    }
  }, 110)
}

export function updateLocalPresence(
  cursor: Point | null,
  selectedNodeIds?: NodeId[],
): void {
  latestCursor = cursor
  if (selectedNodeIds !== undefined) {
    latestSelection = selectedNodeIds
  }

  if (!activeChannel || !activeUser || !useRealtimeStore.getState().connected) return
  if (presenceTimer !== null) return

  presenceTimer = window.setTimeout(() => {
    presenceTimer = null
    if (!activeChannel || !activeUser) return
    void activeChannel.track({
      clientId: CLIENT_ID,
      userId: activeUser.id,
      name: activeUser.name,
      color: activeUser.color,
      cursor: latestCursor,
      selectedNodeIds: latestSelection,
      lastSeen: Date.now(),
    })
  }, 55)
}
