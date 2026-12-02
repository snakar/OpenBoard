import { create } from 'zustand'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  BoardId,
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
}

export const useRealtimeStore = create<RealtimeStoreState>(() => ({
  connected: false,
  boardId: null,
  collaborators: [],
}))

let activeChannel: RealtimeChannel | null = null
let activeUser: AuthUser | null = null
let latestCursor: Point | null = null
let latestSelection: NodeId[] = []
let presenceTimer: number | null = null

export function getRealtimeClientId(): string {
  return CLIENT_ID
}

export function disconnectBoardRealtime(): void {
  if (presenceTimer !== null) {
    window.clearTimeout(presenceTimer)
    presenceTimer = null
  }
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
  })
}

export function connectBoardRealtime(
  boardId: BoardId,
  user: AuthUser,
  onRemotePatch: (patch: DocumentPatch) => void,
): void {
  const supabase = getSupabaseClient()
  if (!supabase) return

  disconnectBoardRealtime()
  activeUser = user

  const channel = supabase.channel(`openboard:board:${boardId}`, {
    config: {
      broadcast: { self: false },
      presence: { key: CLIENT_ID },
    },
  })

  channel.on('broadcast', { event: 'doc_patch' }, ({ payload }) => {
    const data = payload as PatchBroadcastPayload | undefined
    if (!data || data.senderClientId === CLIENT_ID || !data.patch) return
    onRemotePatch(data.patch)
  })

  const syncPresence = () => {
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

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      useRealtimeStore.setState({ connected: true, boardId })
      void channel.track({
        clientId: CLIENT_ID,
        userId: user.id,
        name: user.name,
        color: user.color,
        cursor: latestCursor,
        selectedNodeIds: latestSelection,
        lastSeen: Date.now(),
      })
    } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
      useRealtimeStore.setState({ connected: false })
    }
  })

  activeChannel = channel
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
