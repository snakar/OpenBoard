import { memo, useState } from 'react'
import {
  Download,
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Loader2,
  Presentation,
} from 'lucide-react'
import type { FileNode } from '../types/board'
import {
  downloadAssetFile,
  formatFileSize,
  getFilePresentation,
  type FileCategory,
} from '../utils/fileMeta'

interface FileNodeViewProps {
  node: FileNode
}

function FileCategoryIcon({
  category,
  className,
}: {
  category: FileCategory
  className?: string
}) {
  switch (category) {
    case 'spreadsheet':
      return <FileSpreadsheet className={className} />
    case 'document':
      return <FileText className={className} />
    case 'presentation':
      return <Presentation className={className} />
    case 'archive':
      return <FileArchive className={className} />
    case 'audio':
      return <FileAudio className={className} />
    case 'video':
      return <FileVideo className={className} />
    case 'code':
      return <FileCode2 className={className} />
    default:
      return <File className={className} />
  }
}

export const FileNodeView = memo(function FileNodeView({ node }: FileNodeViewProps) {
  const [downloading, setDownloading] = useState(false)
  const presentation = getFilePresentation(node.fileName, node.mimeType)
  const sizeLabel = formatFileSize(node.size)

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (downloading) return
    setDownloading(true)
    try {
      await downloadAssetFile(node.assetId, node.fileName)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div
      className="flex h-full w-full items-center gap-3 overflow-hidden rounded-xl border border-(--ob-border-strong) bg-(--ob-surface) px-3.5 py-2.5"
      style={{ boxShadow: 'var(--ob-shadow-sm)' }}
    >
      {/* File Type Icon Tile */}
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${presentation.badgeBgClass} ${presentation.badgeTextClass}`}
      >
        <FileCategoryIcon category={presentation.category} className="h-5 w-5" />
      </div>

      {/* File Name & Metadata */}
      <div className="min-w-0 flex-1">
        <div
          className="truncate text-[13px] font-semibold text-(--ob-text)"
          title={node.fileName}
        >
          {node.fileName}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-(--ob-text-muted)">
          <span
            className={`inline-flex items-center rounded px-1.5 py-0.25 font-mono text-[10px] font-semibold ${presentation.badgeBgClass} ${presentation.badgeTextClass}`}
          >
            {presentation.extLabel}
          </span>
          <span>·</span>
          <span className="tabular-nums">{sizeLabel}</span>
        </div>
      </div>

      {/* 1-Click Download Action (works in normal & read-only share mode) */}
      <button
        type="button"
        data-file-download-btn={node.id}
        title={`„${node.fileName}“ herunterladen`}
        disabled={downloading}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onClick={(e) => void handleDownload(e)}
        className="ob-btn h-9 w-9 shrink-0 rounded-xl border border-(--ob-border-strong) bg-(--ob-surface-subtle) text-(--ob-text) hover:border-(--ob-accent) hover:bg-(--ob-accent-soft) hover:text-(--ob-accent)"
      >
        {downloading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Download className="h-4 w-4" />
        )}
      </button>
    </div>
  )
})
