import { create } from 'zustand'
import type { Provider, User } from '@supabase/supabase-js'
import { getAppConfig } from '../config/env'
import { getSupabaseClient } from '../services/supabaseClient'

export interface AuthUser {
  id: string
  email: string
  name: string
  avatarUrl?: string
  color: string
}

const COLLABORATOR_COLORS = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#e11d48',
  '#0891b2',
  '#ea580c',
  '#4f46e5',
  '#0d9488',
]

function pickUserColor(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0
  }
  return COLLABORATOR_COLORS[Math.abs(hash) % COLLABORATOR_COLORS.length]
}

function mapSupabaseUser(user: User | null): AuthUser | null {
  if (!user) return null
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  const name =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (typeof meta.preferred_username === 'string' && meta.preferred_username.trim()) ||
    user.email?.split('@')[0] ||
    'OpenBoard Nutzer'

  const avatarUrl =
    typeof meta.avatar_url === 'string'
      ? meta.avatar_url
      : typeof meta.picture === 'string'
        ? meta.picture
        : undefined

  return {
    id: user.id,
    email: user.email ?? '',
    name,
    avatarUrl,
    color: pickUserColor(user.id),
  }
}

function cleanOAuthParamsFromUrl() {
  const url = new URL(window.location.href)
  url.searchParams.delete('code')
  url.searchParams.delete('state')
  url.searchParams.delete('error')
  url.searchParams.delete('error_code')
  url.searchParams.delete('error_description')
  url.hash = ''
  window.history.replaceState({}, '', url.toString())
}

interface AuthStoreState {
  initialized: boolean
  loading: boolean
  cloudEnabled: boolean
  localBypass: boolean
  user: AuthUser | null
  error: string | null

  initAuth: () => Promise<void>
  signInWithOidc: () => Promise<void>
  signOut: () => Promise<void>
  continueLocally: () => void
  clearError: () => void
}

let authSubscriptionAttached = false
let initPromise: Promise<void> | null = null

export const useAuthStore = create<AuthStoreState>((set) => ({
  initialized: false,
  loading: true,
  cloudEnabled: getAppConfig().isCloudConfigured,
  localBypass: false,
  user: null,
  error: null,

  initAuth: async () => {
    if (initPromise) return initPromise

    initPromise = (async () => {
      const cfg = getAppConfig()
      const supabase = getSupabaseClient()

      if (!cfg.isCloudConfigured || !supabase) {
        set({
          initialized: true,
          loading: false,
          cloudEnabled: false,
          user: null,
          error: null,
        })
        return
      }

      if (!authSubscriptionAttached) {
        authSubscriptionAttached = true
        supabase.auth.onAuthStateChange((_event, session) => {
          const nextUser = mapSupabaseUser(session?.user ?? null)
          set((state) => {
            const cur = state.user
            const unchanged =
              cur === nextUser ||
              (cur !== null &&
                nextUser !== null &&
                cur.id === nextUser.id &&
                cur.email === nextUser.email &&
                cur.name === nextUser.name &&
                cur.avatarUrl === nextUser.avatarUrl)
            return {
              user: unchanged ? cur : nextUser,
              loading: false,
            }
          })
        })
      }

      const params = new URLSearchParams(window.location.search)
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))

      const oauthErr =
        params.get('error_description') ||
        hashParams.get('error_description') ||
        params.get('error') ||
        hashParams.get('error')

      const pkceCode = params.get('code')
      const hashAccessToken = hashParams.get('access_token')
      const hashRefreshToken = hashParams.get('refresh_token')

      try {
        if (oauthErr) {
          cleanOAuthParamsFromUrl()
          set({
            initialized: true,
            loading: false,
            cloudEnabled: true,
            user: null,
            error: `OIDC-Fehler: ${oauthErr}`,
          })
          return
        }

        // 1. Explicit PKCE code exchange (?code=...)
        if (pkceCode) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(pkceCode)
          cleanOAuthParamsFromUrl()
          if (error) {
            set({
              initialized: true,
              loading: false,
              cloudEnabled: true,
              user: null,
              error: `Token-Austausch fehlgeschlagen: ${error.message}`,
            })
            return
          }
          set({
            initialized: true,
            loading: false,
            cloudEnabled: true,
            user: mapSupabaseUser(data.session?.user ?? null),
            error: null,
          })
          return
        }

        // 2. Fallback for implicit hash tokens (#access_token=...)
        if (hashAccessToken && hashRefreshToken) {
          const { data, error } = await supabase.auth.setSession({
            access_token: hashAccessToken,
            refresh_token: hashRefreshToken,
          })
          cleanOAuthParamsFromUrl()
          if (error) {
            set({
              initialized: true,
              loading: false,
              cloudEnabled: true,
              user: null,
              error: `Session konnte nicht übernommen werden: ${error.message}`,
            })
            return
          }
          set({
            initialized: true,
            loading: false,
            cloudEnabled: true,
            user: mapSupabaseUser(data.session?.user ?? null),
            error: null,
          })
          return
        }

        // 3. Restore existing persisted session
        const { data, error } = await supabase.auth.getSession()
        set({
          initialized: true,
          loading: false,
          cloudEnabled: true,
          user: mapSupabaseUser(data.session?.user ?? null),
          error: error?.message ?? null,
        })
      } catch (err) {
        set({
          initialized: true,
          loading: false,
          cloudEnabled: true,
          user: null,
          error:
            err instanceof Error
              ? err.message
              : 'Verbindung zu Supabase Auth fehlgeschlagen.',
        })
      }
    })()

    return initPromise
  },

  signInWithOidc: async () => {
    const cfg = getAppConfig()
    const supabase = getSupabaseClient()
    if (!supabase) return

    set({ loading: true, error: null })

    const url = new URL(window.location.href)
    url.hash = ''
    url.searchParams.delete('error')
    url.searchParams.delete('error_code')
    url.searchParams.delete('error_description')
    url.searchParams.delete('code')
    url.searchParams.delete('state')

    const { error } = await supabase.auth.signInWithOAuth({
      provider: cfg.oidcProvider as Provider,
      options: {
        redirectTo: url.toString(),
        scopes: 'openid email profile',
      },
    })

    if (error) {
      set({
        loading: false,
        error: `OIDC-Anmeldung (${cfg.oidcProvider}) fehlgeschlagen: ${error.message}`,
      })
    }
  },

  signOut: async () => {
    const supabase = getSupabaseClient()
    if (supabase) {
      await supabase.auth.signOut()
    }
    set({ user: null, localBypass: false, error: null })
  },

  continueLocally: () => set({ localBypass: true, error: null }),
  clearError: () => set({ error: null }),
}))
