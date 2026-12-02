import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { getAppConfig } from '../config/env'

let client: SupabaseClient | null = null

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getAppConfig()
  if (!cfg.isCloudConfigured) return null

  if (!client) {
    client = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {
        flowType: 'pkce',
        autoRefreshToken: true,
        persistSession: true,
        // Handled explicitly in authStore.initAuth() so PKCE / callback errors
        // are always surfaced cleanly and never swallowed into a silent login loop.
        detectSessionInUrl: false,
      },
      realtime: {
        // Explicit Phoenix v1 JSON protocol ensures full compatibility across
        // all self-hosted Coolify supabase/realtime container versions.
        vsn: '1.0.0',
        params: {
          eventsPerSecond: 20,
        },
      },
    })
  }
  return client
}
