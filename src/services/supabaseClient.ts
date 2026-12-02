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
        detectSessionInUrl: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    })
  }
  return client
}
