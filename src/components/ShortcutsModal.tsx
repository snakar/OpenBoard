import { Keyboard, X } from 'lucide-react'
import { useUIStore } from '../store/uiStore'

const SHORTCUT_GROUPS: Array<{
  title: string
  items: Array<{ keys: string; desc: string }>
}> = [
  {
    title: 'Werkzeuge',
    items: [
      { keys: 'V', desc: 'Auswählen & Rahmen-Auswahl' },
      { keys: 'H / Leertaste', desc: 'Board verschieben (Pan)' },
      { keys: 'C', desc: 'Neue Karte platzieren' },
      { keys: 'M', desc: 'Neuer Mindmap-Knoten' },
      { keys: 'L', desc: 'Verbindungslinie ziehen' },
      { keys: 'U', desc: 'Datei, Bild oder PDF ablegen' },
      { keys: 'T', desc: 'Vorlagen-Bibliothek öffnen' },
    ],
  },
  {
    title: 'Mindmap-Tastatursteuerung',
    items: [
      { keys: 'Tab', desc: 'Unterknoten (Child) erstellen' },
      { keys: 'Enter', desc: 'Text übernehmen · 2× Enter: Geschwisterknoten darunter' },
      { keys: 'Shift + Enter', desc: 'Geschwisterknoten oben drüber erstellen' },
      { keys: 'Alt + Enter', desc: 'Mehr Text, Aufzählungen & Checklisten im Knoten' },
      { keys: 'Alt + ↑ / ↓', desc: 'Geschwisterknoten nach oben / unten umsortieren' },
      { keys: 'Ziehen & Ablegen', desc: 'Auf Knoten ziehen zum Anhängen oder weit wegziehen als Hauptknoten' },
      { keys: 'Doppelklick', desc: 'Knotentext bearbeiten / PDF öffnen / Datei laden' },
    ],
  },
  {
    title: 'Bearbeiten & Navigation',
    items: [
      { keys: 'Strg/⌘ + F', desc: 'Auf dem Board suchen & zu Treffern springen' },
      { keys: 'Strg/⌘ + Z', desc: 'Rückgängig' },
      { keys: 'Strg/⌘ + Shift + Z', desc: 'Wiederherstellen' },
      { keys: 'Strg/⌘ + C / V', desc: 'Elemente oder Dateien kopieren & einfügen' },
      { keys: 'Strg/⌘ + D', desc: 'Auswahl duplizieren' },
      { keys: 'Strg/⌘ + G', desc: 'Auswahl gruppieren' },
      { keys: 'Strg/⌘ + Shift + G', desc: 'Gruppierung aufheben' },
      { keys: 'Shift + 1', desc: 'Alles einpassen (Zoom to Fit)' },
      { keys: 'Strg/⌘ + Mausrad', desc: 'Zoom zum Mauszeiger' },
    ],
  },
]

export function ShortcutsModal() {
  const open = useUIStore((s) => s.shortcutsOpen)
  const setOpen = useUIStore((s) => s.setShortcutsOpen)

  if (!open) return null

  return (
    <div
      id="shortcuts-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false)
      }}
    >
      <div className="ob-panel-lg ob-animate-in w-[min(520px,94vw)] overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-(--ob-border) px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-(--ob-accent)" />
            <h2 className="text-sm font-semibold">Tastenkürzel &amp; Bedienung</h2>
          </div>
          <button
            type="button"
            className="ob-btn h-7 w-7"
            onClick={() => setOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="ob-scroll max-h-[75vh] space-y-5 overflow-y-auto p-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-(--ob-text-muted)">
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-3 rounded-lg bg-(--ob-surface-subtle) px-3 py-1.5 text-xs"
                  >
                    <span className="text-(--ob-text-secondary)">{item.desc}</span>
                    <kbd className="shrink-0 rounded-md border border-(--ob-border-strong) bg-(--ob-surface) px-2 py-0.5 font-mono text-[11px] font-medium text-(--ob-text)">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
