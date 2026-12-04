export interface RuntimeEnv {
  OPENBOARD_SUPABASE_URL?: string
  OPENBOARD_SUPABASE_ANON_KEY?: string
  OPENBOARD_OIDC_PROVIDER?: string
  OPENBOARD_OIDC_LABEL?: string
  OPENBOARD_OIDC_SCOPES?: string
  OPENBOARD_STORAGE_BUCKET?: string
  OPENBOARD_ALLOW_LOCAL_FALLBACK?: string
}

declare global {
  interface Window {
    __OPENBOARD_ENV__?: RuntimeEnv
  }
}

export interface AppConfig {
  supabaseUrl: string
  supabaseAnonKey: string
  isCloudConfigured: boolean
  oidcProvider: string
  oidcLabel: string
  oidcScopes: string
  storageBucket: string
  allowLocalFallback: boolean
}

function readVar(runtimeVal: string | undefined, viteVal: string | undefined): string {
  const fromRuntime = (runtimeVal ?? '').trim()
  if (fromRuntime) return fromRuntime
  return (viteVal ?? '').trim()
}

export function getAppConfig(): AppConfig {
  const rt = typeof window !== 'undefined' ? (window.__OPENBOARD_ENV__ ?? {}) : {}

  const supabaseUrl = readVar(
    rt.OPENBOARD_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_URL as string | undefined,
  ).replace(/\/+$/, '')

  const supabaseAnonKey = readVar(
    rt.OPENBOARD_SUPABASE_ANON_KEY,
    import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
  )

  const oidcProvider =
    readVar(
      rt.OPENBOARD_OIDC_PROVIDER,
      import.meta.env.VITE_OIDC_PROVIDER as string | undefined,
    ) || 'custom:authentik'

  const oidcLabel =
    readVar(
      rt.OPENBOARD_OIDC_LABEL,
      import.meta.env.VITE_OIDC_LABEL as string | undefined,
    ) || 'Authentik SSO'

  const oidcScopes =
    readVar(
      rt.OPENBOARD_OIDC_SCOPES,
      import.meta.env.VITE_OIDC_SCOPES as string | undefined,
    ) || 'openid email profile'

  const storageBucket =
    readVar(
      rt.OPENBOARD_STORAGE_BUCKET,
      import.meta.env.VITE_STORAGE_BUCKET as string | undefined,
    ) || 'openboard-assets'

  const isCloudConfigured = Boolean(supabaseUrl && supabaseAnonKey)

  const allowFallbackRaw = readVar(
    rt.OPENBOARD_ALLOW_LOCAL_FALLBACK,
    import.meta.env.VITE_ALLOW_LOCAL_FALLBACK as string | undefined,
  ).toLowerCase()

  const allowLocalFallback = allowFallbackRaw
    ? allowFallbackRaw === 'true' || allowFallbackRaw === '1'
    : !isCloudConfigured

  return {
    supabaseUrl,
    supabaseAnonKey,
    isCloudConfigured,
    oidcProvider,
    oidcLabel,
    oidcScopes,
    storageBucket,
    allowLocalFallback,
  }
}
