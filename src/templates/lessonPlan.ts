import type { BoardTemplate, CardNode, BoardEdge } from '../types/board'

const NOW = 1700000000001

const lessonNodes: CardNode[] = [
  {
    id: 'tpl_lesson_header',
    type: 'card',
    title: 'Thema & Lernziele',
    color: 'sky',
    x: 0,
    y: 0,
    width: 1106,
    height: 190,
    zIndex: 1,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `**Fach / Klasse / Zeit:** _z. B. Deutsch · Klasse 8 · 45 Min._  |  **Stundenthema:** _Titel der Stunde eintragen_

- [ ] **Kernkompetenz / Stundenziel:** Die Lernenden können ...
- [ ] **Fachbegriffe / Schwerpunkt:** ...
- [ ] **Anknüpfung an die Vorstunde:** ...`,
  },
  {
    id: 'tpl_lesson_entry',
    type: 'card',
    title: '1. Einstieg',
    color: 'sand',
    x: 0,
    y: 230,
    width: 310,
    height: 270,
    zIndex: 2,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `_Zeit: ca. 10 Min. · Sozialform: Plenum_

- [ ] **Impuls / Problemstellung:** Bild, Frage oder Alltagsbeispiel
- [ ] **Vorwissen aktivieren:** Erste Vermutungen sammeln
- [ ] **Transparenz:** Ziel & Ablauf der Stunde klären`,
  },
  {
    id: 'tpl_lesson_work',
    type: 'card',
    title: '2. Erarbeitung',
    color: 'mint',
    x: 398,
    y: 230,
    width: 310,
    height: 270,
    zIndex: 3,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `_Zeit: ca. 20–25 Min. · Sozialform: Einzel- / Partnerarbeit_

- [ ] **Arbeitsauftrag:** Klar formulierte Kernaufgabe
- [ ] **Lernprodukt:** Was entsteht (Notizen, Skizze, Mindmap)?
- [ ] **Rolle Lehrkraft:** Beobachten, beraten, Zwischenstopp setzen`,
  },
  {
    id: 'tpl_lesson_summary',
    type: 'card',
    title: '3. Sicherung',
    color: 'lavender',
    x: 796,
    y: 230,
    width: 310,
    height: 270,
    zIndex: 4,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `_Zeit: ca. 10 Min. · Sozialform: Plenum / Galerie_

- [ ] **Ergebnisse vergleichen:** Schülerlösungen besprechen
- [ ] **Merksatz / Tafelbild:** Zentrale Erkenntnis festhalten
- [ ] **Rückbezug zum Ziel & Ausblick:** Was nehmen wir mit?`,
  },
  {
    id: 'tpl_lesson_diff',
    type: 'card',
    title: 'Differenzierung & Förderung',
    color: 'rose',
    x: 0,
    y: 540,
    width: 534,
    height: 215,
    zIndex: 5,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `**Binnendifferenzierung**

- [ ] **Unterstützung (Scaffolding):** Hilfekarten, Satzanfänge, reduzierte Textmenge
- [ ] **Vertiefung (Sprinter):** Transferaufgabe oder eigene Fragestellung
- [ ] **Sprachbildung:** Zentrale Fachbegriffe sichtbar bereitstellen`,
  },
  {
    id: 'tpl_lesson_media',
    type: 'card',
    title: 'Material & Medien',
    color: 'slate',
    x: 572,
    y: 540,
    width: 534,
    height: 215,
    zIndex: 6,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `**Ressourcen & Vorbereitung**

- [ ] **Arbeitsblätter / PDFs:** _Tipp: PDF einfach per Drag & Drop daneben ablegen_
- [ ] **Medien / Visualisierung:** Beamer, Tafel, Bildimpuls, digitale Tools
- [ ] **Raum & Technik:** Sitzordnung, Stifte, Kopien geprüft`,
  },
]

const lessonEdges: BoardEdge[] = [
  {
    id: 'tpl_lesson_e1',
    sourceNodeId: 'tpl_lesson_entry',
    targetNodeId: 'tpl_lesson_work',
    label: 'Überleitung',
    style: 'straight',
    arrowStart: false,
    arrowEnd: true,
    color: 'default',
    dashed: false,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: 'tpl_lesson_e2',
    sourceNodeId: 'tpl_lesson_work',
    targetNodeId: 'tpl_lesson_summary',
    label: 'Auswertung',
    style: 'straight',
    arrowStart: false,
    arrowEnd: true,
    color: 'default',
    dashed: false,
    createdAt: NOW,
    updatedAt: NOW,
  },
]

export const LESSON_PLAN_TEMPLATE: BoardTemplate = {
  id: 'builtin_lesson_plan',
  name: 'Unterrichtsvorbereitung',
  description:
    'Übersichtliches Karten-Raster für Thema & Lernziele, Einstieg, Erarbeitung, Sicherung, Differenzierung sowie Material & Medien.',
  category: 'Unterricht & Didaktik',
  isBuiltIn: true,
  nodes: lessonNodes,
  edges: lessonEdges,
  createdAt: NOW,
}
