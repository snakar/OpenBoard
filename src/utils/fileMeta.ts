import type { AssetId } from '../types/board'
import { loadAssetBlob } from '../store/persistence'
import { useUIStore } from '../store/uiStore'

export type FileCategory =
  | 'spreadsheet'
  | 'document'
  | 'presentation'
  | 'archive'
  | 'audio'
  | 'video'
  | 'code'
  | 'generic'

export interface FilePresentation {
  category: FileCategory
  extLabel: string
  accentHex: string
  badgeBgClass: string
  badgeTextClass: string
}

const SPREADSHEET_EXTS = new Set(['xlsx', 'xls', 'xlsm', 'ods', 'csv', 'tsv', 'numbers'])
const DOCUMENT_EXTS = new Set(['docx', 'doc', 'odt', 'rtf', 'pages'])
const PRESENTATION_EXTS = new Set(['pptx', 'ppt', 'odp', 'key'])
const ARCHIVE_EXTS = new Set(['zip', '7z', 'rar', 'tar', 'gz', 'bz2', 'xz'])
const AUDIO_EXTS = new Set(['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'wma'])
const VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'])
const CODE_EXTS = new Set([
  'txt',
  'md',
  'json',
  'xml',
  'yaml',
  'yml',
  'html',
  'css',
  'js',
  'ts',
  'tsx',
  'jsx',
  'py',
  'sql',
  'sh',
  'ics',
])

export function getFileExtension(fileName: string): string {
  const base = fileName.trim()
  const lastDot = base.lastIndexOf('.')
  if (lastDot <= 0 || lastDot === base.length - 1) return ''
  return base.slice(lastDot + 1).toLowerCase()
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1).replace('.', ',') : Math.round(kb)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB`
  const gb = mb / 1024
  return `${gb.toFixed(2).replace('.', ',')} GB`
}

export function getFilePresentation(fileName: string, mimeType = ''): FilePresentation {
  const ext = getFileExtension(fileName)
  const mime = mimeType.toLowerCase()
  const extLabel = (ext ? ext.slice(0, 6) : 'DATEI').toUpperCase()

  if (
    SPREADSHEET_EXTS.has(ext) ||
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    mime === 'text/csv'
  ) {
    return {
      category: 'spreadsheet',
      extLabel,
      accentHex: '#059669',
      badgeBgClass: 'bg-emerald-500/12',
      badgeTextClass: 'text-emerald-700 dark:text-emerald-400',
    }
  }

  if (
    DOCUMENT_EXTS.has(ext) ||
    mime.includes('wordprocessing') ||
    mime.includes('msword') ||
    mime.includes('opendocument.text')
  ) {
    return {
      category: 'document',
      extLabel,
      accentHex: '#2563eb',
      badgeBgClass: 'bg-blue-500/12',
      badgeTextClass: 'text-blue-700 dark:text-blue-400',
    }
  }

  if (
    PRESENTATION_EXTS.has(ext) ||
    mime.includes('presentation') ||
    mime.includes('powerpoint')
  ) {
    return {
      category: 'presentation',
      extLabel,
      accentHex: '#d97706',
      badgeBgClass: 'bg-amber-500/12',
      badgeTextClass: 'text-amber-700 dark:text-amber-400',
    }
  }

  if (
    ARCHIVE_EXTS.has(ext) ||
    mime.includes('zip') ||
    mime.includes('compressed') ||
    mime.includes('archive')
  ) {
    return {
      category: 'archive',
      extLabel,
      accentHex: '#7c3aed',
      badgeBgClass: 'bg-violet-500/12',
      badgeTextClass: 'text-violet-700 dark:text-violet-400',
    }
  }

  if (AUDIO_EXTS.has(ext) || mime.startsWith('audio/')) {
    return {
      category: 'audio',
      extLabel,
      accentHex: '#db2777',
      badgeBgClass: 'bg-pink-500/12',
      badgeTextClass: 'text-pink-700 dark:text-pink-400',
    }
  }

  if (VIDEO_EXTS.has(ext) || mime.startsWith('video/')) {
    return {
      category: 'video',
      extLabel,
      accentHex: '#e11d48',
      badgeBgClass: 'bg-rose-500/12',
      badgeTextClass: 'text-rose-700 dark:text-rose-400',
    }
  }

  if (CODE_EXTS.has(ext) || mime.startsWith('text/') || mime === 'application/json') {
    return {
      category: 'code',
      extLabel,
      accentHex: '#4f46e5',
      badgeBgClass: 'bg-indigo-500/12',
      badgeTextClass: 'text-indigo-700 dark:text-indigo-400',
    }
  }

  return {
    category: 'generic',
    extLabel,
    accentHex: '#475569',
    badgeBgClass: 'bg-slate-500/12',
    badgeTextClass: 'text-slate-700 dark:text-slate-300',
  }
}

export async function downloadAssetFile(
  assetId: AssetId,
  fileName: string,
): Promise<boolean> {
  const showToast = useUIStore.getState().showToast
  try {
    const blob = await loadAssetBlob(assetId)
    if (!blob) {
      showToast(`Datei „${fileName}“ konnte nicht geladen werden.`, 'error')
      return false
    }

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName || 'datei'
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
    showToast(`„${fileName}“ wird heruntergeladen`, 'success')
    return true
  } catch (err) {
    showToast(
      err instanceof Error
        ? `Download fehlgeschlagen: ${err.message}`
        : `Datei „${fileName}“ konnte nicht heruntergeladen werden.`,
      'error',
    )
    return false
  }
}
