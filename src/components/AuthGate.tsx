import { AlertCircle, Cloud, HardDrive, LogIn, Moon, ShieldCheck, Sun } from 'lucide-react'
import { getAppConfig } from '../config/env'
import { useAuthStore } from '../store/authStore'
import { useUIStore } from '../store/uiStore'

interface AuthGateProps {
  notice?: string
}

export function AuthGate({ notice }: AuthGateProps) {
  const cfg = getAppConfig()
  const loading = useAuthStore((s) => s.loading)
  const error = useAuthStore((s) => s.error)
  const signInWithOidc = useAuthStore((s) => s.signInWithOidc)
  const continueLocally = useAuthStore((s) => s.continueLocally)
  const theme = useUIStore((s) => s.theme)
  const toggleTheme = useUIStore((s) => s.toggleTheme)

  return (
    <div
      className="relative flex min-h-screen w-full items-center justify-center p-6"
      style={{
        backgroundColor: 'var(--ob-canvas-bg)',
        backgroundImage:
          'radial-gradient(circle, var(--ob-grid-dot) 1.2px, transparent 1.2px)',
        backgroundSize: '24px 24px',
      }}
    >
      {/* Theme Toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        title={theme === 'dark' ? 'In Light Mode wechseln' : 'In Dark Mode wechseln'}
        className="ob-panel ob-btn fixed right-4 top-4 h-9 w-9 rounded-xl"
      >
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="ob-panel-lg ob-animate-in w-full max-w-md rounded-2xl p-7">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-(--ob-accent) text-white shadow-sm">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none">
              <rect x="3" y="4" width="8" height="7" rx="1.8" fill="currentColor" />
              <rect
                x="13"
                y="4"
                width="8"
                height="5"
                rx="1.6"
                fill="currentColor"
                opacity="0.55"
              />
              <rect x="12" y="13" width="9" height="7" rx="1.8" fill="currentColor" />
              <path
                d="M7 11C7 15 9 16.5 12 16.5"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.85"
              />
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight">OpenBoard</h1>
            <p className="text-xs text-(--ob-text-muted)">
              Unendliches Whiteboard · Live-Kollaboration
            </p>
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-(--ob-text-secondary)">
          {notice || (
            <>
              Melde dich über <strong>{cfg.oidcLabel}</strong> an, um auf deine Boards,
              Vorlagen, PDFs und Live-Zusammenarbeit über Supabase zuzugreifen.
            </>
          )}
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          id="oidc-login-btn"
          type="button"
          disabled={loading}
          onClick={() => void signInWithOidc()}
          className="ob-btn ob-btn-primary mt-6 h-11 w-full rounded-xl text-sm font-semibold shadow-sm"
        >
          <LogIn className="h-4 w-4" />
          {loading ? 'Weiterleitung …' : `Mit ${cfg.oidcLabel} anmelden`}
        </button>

        {/* Feature badges */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 text-[11px] text-(--ob-text-muted)">
          <div className="flex items-center gap-2 rounded-lg bg-(--ob-surface-subtle) px-3 py-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-(--ob-accent)" />
            <span>OIDC Single Sign-On</span>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-(--ob-surface-subtle) px-3 py-2">
            <Cloud className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            <span>Supabase Realtime</span>
          </div>
        </div>

        {cfg.allowLocalFallback && (
          <div className="mt-5 border-t border-(--ob-border) pt-4 text-center">
            <button
              type="button"
              onClick={continueLocally}
              className="ob-btn mx-auto h-8 px-3 text-xs text-(--ob-text-muted)"
            >
              <HardDrive className="h-3.5 w-3.5" />
              Ohne Anmeldung lokal (IndexedDB) arbeiten
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
