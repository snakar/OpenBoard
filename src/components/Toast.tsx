import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { useUIStore } from '../store/uiStore'

export function Toast() {
  const toast = useUIStore((s) => s.toast)
  if (!toast) return null

  const Icon =
    toast.tone === 'success'
      ? CheckCircle2
      : toast.tone === 'error'
        ? AlertCircle
        : Info

  const accentClass =
    toast.tone === 'success'
      ? 'text-emerald-500'
      : toast.tone === 'error'
        ? 'text-red-500'
        : 'text-(--ob-accent)'

  return (
    <div className="pointer-events-none fixed bottom-16 left-1/2 z-50 -translate-x-1/2">
      <div className="ob-panel ob-animate-in flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium">
        <Icon className={`h-4 w-4 shrink-0 ${accentClass}`} />
        <span>{toast.text}</span>
      </div>
    </div>
  )
}
