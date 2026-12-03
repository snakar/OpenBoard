import { memo, useEffect, useState } from 'react'
import { ImageOff, Lock } from 'lucide-react'
import type { ImageNode } from '../types/board'
import { getAssetObjectUrl } from '../store/persistence'

interface ImageNodeViewProps {
  node: ImageNode
}

export const ImageNodeView = memo(function ImageNodeView({ node }: ImageNodeViewProps) {
  const [src, setSrc] = useState<string | null>(null)
  const [missing, setMissing] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    let alive = true
    getAssetObjectUrl(node.assetId)
      .then((url) => {
        if (!alive) return
        if (url) {
          setMissing(false)
          setSrc(url)
        } else {
          setMissing(true)
        }
      })
      .catch(() => {
        if (alive) setMissing(true)
      })
    return () => {
      alive = false
    }
  }, [node.assetId, retryCount])

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-xl border border-(--ob-border) bg-(--ob-surface)"
      style={{ boxShadow: 'var(--ob-shadow-sm)' }}
    >
      {missing ? (
        <div className="flex flex-col items-center gap-2 p-4 text-center text-xs text-(--ob-text-muted)">
          <ImageOff className="h-6 w-6 opacity-60" />
          <span>Bilddatei konnte nicht geladen werden</span>
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setMissing(false)
              setRetryCount((c) => c + 1)
            }}
            className="ob-btn h-7 border border-(--ob-border-strong) px-3 text-xs text-(--ob-text)"
          >
            Erneut laden
          </button>
        </div>
      ) : !src ? (
        <div className="h-full w-full animate-pulse bg-(--ob-surface-subtle)" />
      ) : (
        <img
          src={src}
          alt={node.alt}
          draggable={false}
          className="h-full w-full select-none"
          style={{
            objectFit: node.aspectRatioLocked ? 'contain' : 'fill',
          }}
        />
      )}

      {/* Subtle hover caption badge */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-linear-to-t from-black/65 via-black/30 to-transparent px-2.5 pb-2 pt-5 opacity-0 transition-opacity group-hover/node:opacity-100">
        <span className="truncate text-[11px] font-medium text-white">
          {node.alt}
        </span>
        {node.aspectRatioLocked && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] text-white/90">
            <Lock className="h-2.5 w-2.5" />
            Proportional
          </span>
        )}
      </div>
    </div>
  )
})
