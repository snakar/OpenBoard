import {
  Grid3X3,
  Magnet,
  Map,
  Maximize,
  Minus,
  Plus,
} from 'lucide-react'
import { useUIStore } from '../store/uiStore'

interface BottomControlsProps {
  onZoomToFit: () => void
  onZoomStep: (delta: number) => void
  onResetZoom: () => void
}

export function BottomControls({
  onZoomToFit,
  onZoomStep,
  onResetZoom,
}: BottomControlsProps) {
  const viewport = useUIStore((s) => s.viewport)
  const gridEnabled = useUIStore((s) => s.gridEnabled)
  const snapToGrid = useUIStore((s) => s.snapToGrid)
  const showMiniMap = useUIStore((s) => s.showMiniMap)
  const toggleGrid = useUIStore((s) => s.toggleGrid)
  const toggleSnapToGrid = useUIStore((s) => s.toggleSnapToGrid)
  const toggleMiniMap = useUIStore((s) => s.toggleMiniMap)

  return (
    <>
      {/* Bottom-left: Grid & Snap toggles */}
      <div className="ob-panel fixed bottom-4 left-4 z-30 flex items-center gap-1 rounded-xl p-1">
        <button
          id="toggle-grid-btn"
          type="button"
          title="Punktraster ein-/ausschalten"
          onClick={toggleGrid}
          className={`ob-btn h-7 px-2 text-xs ${gridEnabled ? 'ob-btn-active' : ''}`}
        >
          <Grid3X3 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Raster</span>
        </button>
        <button
          id="toggle-snap-btn"
          type="button"
          title="Am Raster ausrichten (Snap-to-Grid)"
          onClick={toggleSnapToGrid}
          className={`ob-btn h-7 px-2 text-xs ${snapToGrid ? 'ob-btn-active' : ''}`}
        >
          <Magnet className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Snap</span>
        </button>
      </div>

      {/* Bottom-right: MiniMap toggle + Zoom controls + Zoom to Fit */}
      <div className="ob-panel fixed bottom-4 right-4 z-30 flex items-center gap-1 rounded-xl p-1">
        <button
          id="toggle-minimap-btn"
          type="button"
          title="Mini-Map ein-/ausblenden"
          onClick={toggleMiniMap}
          className={`ob-btn hidden h-7 w-7 sm:inline-flex ${
            showMiniMap ? 'ob-btn-active' : ''
          }`}
        >
          <Map className="h-3.5 w-3.5" />
        </button>

        <div className="mx-0.5 hidden h-4 w-px bg-(--ob-border) sm:block" />

        <button
          id="zoom-out-btn"
          type="button"
          title="Herauszoomen"
          onClick={() => onZoomStep(-0.15)}
          className="ob-btn h-7 w-7"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          id="zoom-reset-btn"
          type="button"
          title="Auf 100 % zurücksetzen"
          onClick={onResetZoom}
          className="ob-btn h-7 min-w-[50px] px-1.5 font-mono text-xs"
        >
          {Math.round(viewport.zoom * 100)}%
        </button>

        <button
          id="zoom-in-btn"
          type="button"
          title="Hineinzoomen"
          onClick={() => onZoomStep(0.15)}
          className="ob-btn h-7 w-7"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>

        <div className="mx-0.5 h-4 w-px bg-(--ob-border)" />

        <button
          id="zoom-fit-btn"
          type="button"
          title="Alles einpassen (Zoom to Fit · Shift+1)"
          onClick={onZoomToFit}
          className="ob-btn h-7 px-2 text-xs"
        >
          <Maximize className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Einpassen</span>
        </button>
      </div>
    </>
  )
}
