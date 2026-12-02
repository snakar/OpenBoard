import type { BoardTemplate, CardNode, BoardEdge } from '../types/board'

const NOW = 1700000000000

const pdrNodes: CardNode[] = [
  {
    id: 'tpl_pdr_plan',
    type: 'card',
    title: '1. PLAN – Planen & Ziel klären',
    color: 'sky',
    x: 0,
    y: 0,
    width: 340,
    height: 270,
    zIndex: 1,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `**Zielbild & Ausgangslage**

- [ ] Was ist mein konkretes Ziel für diese Einheit / dieses Projekt?
- [ ] Welches Vorwissen und welche Erfahrungen sind bereits da?
- [ ] Welche Schritte, Materialien und Zeitfenster brauche ich?
- [ ] Woran erkenne ich am Ende, dass es gelungen ist?`,
  },
  {
    id: 'tpl_pdr_do',
    type: 'card',
    title: '2. DO – Durchführen & Beobachten',
    color: 'mint',
    x: 450,
    y: 0,
    width: 340,
    height: 270,
    zIndex: 2,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `**Umsetzung im Prozess**

- [ ] Geplante Schritte aktiv umsetzen und dokumentieren
- [ ] Welche Beobachtungen fallen mir währenddessen auf?
- [ ] Welche unerwarteten Hürden oder Chancen entstehen?
- [ ] Welche spontanen Anpassungen habe ich vorgenommen?`,
  },
  {
    id: 'tpl_pdr_review',
    type: 'card',
    title: '3. REVIEW – Auswerten & Reflektieren',
    color: 'sand',
    x: 450,
    y: 350,
    width: 340,
    height: 270,
    zIndex: 3,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `**Rückblick & Erkenntnisse**

- [ ] Inwiefern wurde das gesetzte Ziel erreicht?
- [ ] Was lief besonders gut – und warum?
- [ ] Wo gab es Stolpersteine oder Reibungsverluste?
- [ ] Welche zentralen Erkenntnisse nehme ich mit?`,
  },
  {
    id: 'tpl_pdr_plus',
    type: 'card',
    title: '4. PLUS – Transfer & Weiterdenken',
    color: 'terracotta',
    x: 0,
    y: 350,
    width: 340,
    height: 270,
    zIndex: 4,
    groupId: null,
    createdAt: NOW,
    updatedAt: NOW,
    content: `**Konsequenzen & Übertrag**

- [ ] Was behalte ich beim nächsten Mal unbedingt bei?
- [ ] Was ändere oder verbessere ich konkret?
- [ ] Auf welche anderen Situationen lässt sich das übertragen?
- [ ] Was ist mein erster Schritt für den nächsten Zyklus?`,
  },
]

const pdrEdges: BoardEdge[] = [
  {
    id: 'tpl_pdr_e1',
    sourceNodeId: 'tpl_pdr_plan',
    targetNodeId: 'tpl_pdr_do',
    label: 'Umsetzen',
    style: 'bezier',
    arrowStart: false,
    arrowEnd: true,
    color: 'sky',
    dashed: false,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: 'tpl_pdr_e2',
    sourceNodeId: 'tpl_pdr_do',
    targetNodeId: 'tpl_pdr_review',
    label: 'Auswerten',
    style: 'bezier',
    arrowStart: false,
    arrowEnd: true,
    color: 'mint',
    dashed: false,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: 'tpl_pdr_e3',
    sourceNodeId: 'tpl_pdr_review',
    targetNodeId: 'tpl_pdr_plus',
    label: 'Transfer',
    style: 'bezier',
    arrowStart: false,
    arrowEnd: true,
    color: 'sand',
    dashed: false,
    createdAt: NOW,
    updatedAt: NOW,
  },
  {
    id: 'tpl_pdr_e4',
    sourceNodeId: 'tpl_pdr_plus',
    targetNodeId: 'tpl_pdr_plan',
    label: 'Nächster Zyklus',
    style: 'bezier',
    arrowStart: false,
    arrowEnd: true,
    color: 'terracotta',
    dashed: true,
    createdAt: NOW,
    updatedAt: NOW,
  },
]

export const PDR_PLUS_TEMPLATE: BoardTemplate = {
  id: 'builtin_pdr_plus',
  name: 'PDR+ Zyklus',
  description:
    'Strukturierter Reflexions- und Lernzyklus (Plan – Do – Review – Plus/Transfer) mit verbundenen Phasen-Karten und Leitfragen als Checklisten.',
  category: 'Reflexion & Lernen',
  isBuiltIn: true,
  nodes: pdrNodes,
  edges: pdrEdges,
  createdAt: NOW,
}
