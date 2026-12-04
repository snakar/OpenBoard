import { create } from 'zustand'
import type { Provider, User } from '@supabase/supabase-js'
import { getAppConfig } from '../config/env'
import { getSupabaseClient } from '../services/supabaseClient'

export const GLOBAL_ADMIN_GROUP = 'authentik Admins'

export interface AuthUser {
  id: string
  email: string
  name: string
  avatarUrl?: string
  color: string
  /** Dienststellennummer (Studienseminar) aus Authentik OIDC Claim "dsn" */
  dsn: string | null
  /** Standort-Admin-Recht aus Authentik OIDC Attribut "openboard-admin" */
  isSiteAdmin: boolean
  /** Globales Vorlagen-Admin-Recht aus Authentik-Gruppe "authentik Admins" */
  isGlobalAdmin: boolean
  /** Authentik-Gruppen aus OIDC Claim "groups" */
  groups: string[]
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

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function normalizeDsn(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return String(raw)
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed || trimmed.toLowerCase() === 'null') return null
    return trimmed
  }
  return null
}

function normalizeBool(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw
  if (typeof raw === 'number') return raw === 1
  if (typeof raw === 'string') {
    const v = raw.trim().toLowerCase()
    return v === 'true' || v === '1' || v === 'yes'
  }
  return false
}

function normalizeGroups(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
  }
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  }
  return []
}

function pickActiveOidcIdentity(user: User) {
  const appMeta = asRecord(user.app_metadata)
  const activeProvider =
    typeof appMeta.provider === 'string' && appMeta.provider !== 'email'
      ? appMeta.provider
      : null

  const oidcIdentities = (user.identities ?? []).filter((id) => id.provider !== 'email')
  if (oidcIdentities.length === 0) return null

  return [...oidcIdentities].sort((a, b) => {
    const aMatch = activeProvider && a.provider === activeProvider ? 0 : 1
    const bMatch = activeProvider && b.provider === activeProvider ? 0 : 1
    if (aMatch !== bMatch) return aMatch - bMatch

    const aTime = Date.parse(a.last_sign_in_at ?? a.updated_at ?? '') || 0
    const bTime = Date.parse(b.last_sign_in_at ?? b.updated_at ?? '') || 0
    return bTime - aTime
  })[0]
}

function extractOidcClaims(user: User): {
  dsn: string | null
  isSiteAdmin: boolean
  isGlobalAdmin: boolean
  groups: string[]
} {
  const userMeta = asRecord(user.user_metadata)
  const userCustom = asRecord(userMeta.custom_claims)
  const appMeta = asRecord(user.app_metadata)
  const appCustom = asRecord(appMeta.custom_claims)

  // Inspect active OIDC provider identity_data where GoTrue stores raw IdP & custom_claims
  const oidcIdentity = pickActiveOidcIdentity(user)
  let identityMerged: Record<string, unknown> = {}
  if (oidcIdentity?.identity_data) {
    const idData = asRecord(oidcIdentity.identity_data)
    const idCustom = asRecord(idData.custom_claims)
    identityMerged = { ...idData, ...idCustom }
  }

  // When an OIDC identity is present, rely on identity_data + app_metadata so revoked
  // claims cannot linger via GoTrue's additive raw_user_meta_data merge.
  const merged: Record<string, unknown> = oidcIdentity
    ? { ...identityMerged, ...appMeta, ...appCustom }
    : { ...userMeta, ...userCustom, ...appMeta, ...appCustom }

  const rawDsn =
    merged.dsn ?? merged.DSN ?? merged.dienststellennummer ?? merged.dienststelle
  const dsn = normalizeDsn(rawDsn)

  const rawSiteAdmin =
    merged['openboard-admin'] ?? merged.openboard_admin ?? merged.openboardAdmin
  const isSiteAdmin = normalizeBool(rawSiteAdmin)

  const groups = normalizeGroups(merged.groups)
  const isGlobalAdmin = groups.includes(GLOBAL_ADMIN_GROUP)

  return { dsn, isSiteAdmin, isGlobalAdmin, groups }
}

function mapSupabaseUser(user: User | null): AuthUser | null {
  if (!user) return null
  const meta = asRecord(user.user_metadata)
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

  const claims = extractOidcClaims(user)

  return {
    id: user.id,
    email: user.email ?? '',
    name,
    avatarUrl,
    color: pickUserColor(user.id),
    dsn: claims.dsn,
    isSiteAdmin: claims.isSiteAdmin,
    isGlobalAdmin: claims.isGlobalAdmin,
    groups: claims.groups,
  }
}

function sameAuthUser(a: AuthUser | null, b: AuthUser | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.name === b.name &&
    a.avatarUrl === b.avatarUrl &&
    a.dsn === b.dsn &&
    a.isSiteAdmin === b.isSiteAdmin &&
    a.isGlobalAdmin === b.isGlobalAdmin &&
    a.groups.length === b.groups.length &&
    a.groups.every((g, idx) => g === b.groups[idx])
  )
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
  refreshServerProfile: () => Promise<void>
  signInWithOidc: () => Promise<void>
  signOut: () => Promise<void>
  continueLocally: () => void
  clearError: () => void
}

let authSubscriptionAttached = false
let initPromise: Promise<void> | null = null

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  initialized: false,
  loading: true,
  cloudEnabled: getAppConfig().isCloudConfigured,
  localBypass: false,
  user: null,
  error: null,

  refreshServerProfile: async () => {
    const supabase = getSupabaseClient()
    const current = get().user
    if (!supabase || !current) return

    try {
      const { data, error } = await supabase.rpc('get_my_openboard_profile')
      if (error || !data || typeof data !== 'object') return
      const res = data as Record<string, unknown>
      const dsn = normalizeDsn(res.dsn)
      const isSiteAdmin = normalizeBool(res.is_site_admin)
      const isGlobalAdmin = normalizeBool(res.is_global_admin)
      const groups = normalizeGroups(res.groups)

      set((state) => {
        if (!state.user || state.user.id !== current.id) return state
        const nextUser: AuthUser = {
          ...state.user,
          dsn,
          isSiteAdmin,
          isGlobalAdmin,
          groups,
        }
        return sameAuthUser(state.user, nextUser) ? state : { user: nextUser }
      })
    } catch {
      // Migration 004 may not be applied yet; keep client-parsed OIDC claims
    }
  },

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
            if (sameAuthUser(state.user, nextUser)) {
              return { loading: false }
            }
            return {
              user: nextUser,
              loading: false,
            }
          })
          if (nextUser) {
            void get().refreshServerProfile()
          }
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
          const mapped = mapSupabaseUser(data.session?.user ?? null)
          set({
            initialized: true,
            loading: false,
            cloudEnabled: true,
            user: mapped,
            error: null,
          })
          if (mapped) await get().refreshServerProfile()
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
          const mapped = mapSupabaseUser(data.session?.user ?? null)
          set({
            initialized: true,
            loading: false,
            cloudEnabled: true,
            user: mapped,
            error: null,
          })
          if (mapped) await get().refreshServerProfile()
          return
        }

        // 3. Restore existing persisted session
        const { data, error } = await supabase.auth.getSession()
        const mapped = mapSupabaseUser(data.session?.user ?? null)
        set({
          initialized: true,
          loading: false,
          cloudEnabled: true,
          user: mapped,
          error: error?.message ?? null,
        })
        if (mapped) await get().refreshServerProfile()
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

    const oauthOptions: { redirectTo: string; scopes?: string } = {
      redirectTo: url.toString(),
    }
    if (cfg.oidcScopes) {
      oauthOptions.scopes = cfg.oidcScopes
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: cfg.oidcProvider as Provider,
      options: oauthOptions,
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

