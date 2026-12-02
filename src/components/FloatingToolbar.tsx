import { useRef } from 'react'
import {
  ArrowUpRight,
  GitBranch,
  Hand,
  ImagePlus,
  LayoutTemplate,
  MousePointer2,
  StickyNote,
} from 'lucide-react'
import type { ToolType } from '../types/board'
import { useUIStore } from '../store/uiStore'
import { importMediaFiles } from '../utils/fileImport'

interface FloatingToolbarProps {
  getViewportCenterWorld: () => { x: number; y: number }
}

const TOOLS: Array<{
  id: ToolType
  label: string
  shortcut: string
  icon: typeof MousePointer2
}> = [
  { id: 'select', label: 'Auswählen', shortcut: 'V', icon: MousePointer2 },
  { id: 'pan', label: 'Verschieben (Leertaste)', shortcut: 'H', icon: Hand },
  { id: 'card', label: 'Freie Karte platzieren', shortcut: 'C', icon: StickyNote },
  { id: 'mindmap', label: 'Mindmap-Knoten platzieren', shortcut: 'M', icon: GitBranch },
  { id: 'connect', label: 'Verbindung ziehen', shortcut: 'L', icon: ArrowUpRight },
]

export function FloatingToolbar({ getViewportCenterWorld }: FloatingToolbarProps) {
  const activeTool = useUIStore((s) => s.activeTool)
  const setActiveTool = useUIStore((s) => s.setActiveTool)
  const setTemplateModalOpen = useUIStore((s) => s.setTemplateModalOpen)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length === 0) return
    const center = getViewportCenterWorld()
    await importMediaFiles(files, center)
  }

  return (
    <aside
      aria-label="Werkzeugleiste"
      className="fixed left-4 top-1/2 z-30 -translate-y-1/2"
    >
      <div className="ob-panel flex flex-col items-center gap-1 rounded-2xl p-1.5">
        {TOOLS.map((tool) => {
          const Icon = tool.icon
          const active = activeTool === tool.id
          return (
            <button
              key={tool.id}
              id={`tool-${tool.id}`}
              type="button"
              title={`${tool.label} (${tool.shortcut})`}
              onClick={() => setActiveTool(tool.id)}
              className={`ob-btn relative h-10 w-10 rounded-xl ${
                active ? 'ob-btn-active' : ''
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span className="pointer-events-none absolute bottom-0.5 right-1 text-[9px] font-medium opacity-55">
                {tool.shortcut}
              </span>
            </button>
          )
        })}

        <div className="my-1 h-px w-6 bg-(--ob-border)" />

        <button
          id="tool-upload-media"
          type="button"
          title="Bild oder PDF hochladen (U)"
          onClick={() => fileInputRef.current?.click()}
          className="ob-btn relative h-10 w-10 rounded-xl"
        >
          <ImagePlus className="h-[18px] w-[18px]" />
          <span className="pointer-events-none absolute bottom-0.5 right-1 text-[9px] font-medium opacity-55">
            U
          </span>
        </button>

        <button
          id="tool-templates"
          type="button"
          title="Vorlagen einfügen (T)"
          onClick={() => setTemplateModalOpen(true)}
          className="ob-btn relative h-10 w-10 rounded-xl"
        >
          <LayoutTemplate className="h-[18px] w-[18px]" />
          <span className="pointer-events-none absolute bottom-0.5 right-1 text-[9px] font-medium opacity-55">
            T
          </span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => void handleFilePicked(e)}
        />
      </div>
    </aside>
  )
}
