export type ExpiryStatus = 'unlimited' | 'active' | 'expiring_soon' | 'expired'

export function formatDateTimeDE(timestamp: number): string {
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

export function getExpiryStatus(expiresAt: number | null): ExpiryStatus {
  if (expiresAt === null) return 'unlimited'
  const diff = expiresAt - Date.now()
  if (diff <= 0) return 'expired'
  if (diff <= 24 * 60 * 60 * 1000) return 'expiring_soon'
  return 'active'
}

export function toDateTimeLocalValue(timestamp: number): string {
  const d = new Date(timestamp)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fromDateTimeLocalValue(value: string): number | null {
  if (!value.trim()) return null
  const parsed = new Date(value).getTime()
  return Number.isFinite(parsed) ? parsed : null
}
