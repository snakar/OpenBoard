import type { CardColor, ThemeMode } from '../types/board'

export interface ColorTokens {
  id: CardColor
  label: string
  swatch: string
  light: {
    bg: string
    border: string
    headerBg: string
    accent: string
    mindmapBg: string
    mindmapRootBg: string
    mindmapRootText: string
  }
  dark: {
    bg: string
    border: string
    headerBg: string
    accent: string
    mindmapBg: string
    mindmapRootBg: string
    mindmapRootText: string
  }
}

export const CARD_COLORS: ColorTokens[] = [
  {
    id: 'default',
    label: 'Neutral',
    swatch: '#e2e8f0',
    light: {
      bg: '#ffffff',
      border: '#d6dde8',
      headerBg: '#f8fafc',
      accent: '#475569',
      mindmapBg: '#ffffff',
      mindmapRootBg: '#1e293b',
      mindmapRootText: '#ffffff',
    },
    dark: {
      bg: '#1c212b',
      border: '#323a4a',
      headerBg: '#232936',
      accent: '#94a3b8',
      mindmapBg: '#1e2430',
      mindmapRootBg: '#334155',
      mindmapRootText: '#f8fafc',
    },
  },
  {
    id: 'sky',
    label: 'Blau',
    swatch: '#3b82f6',
    light: {
      bg: '#eff6ff',
      border: '#93c5fd',
      headerBg: '#dbeafe',
      accent: '#2563eb',
      mindmapBg: '#eff6ff',
      mindmapRootBg: '#1d4ed8',
      mindmapRootText: '#ffffff',
    },
    dark: {
      bg: '#142235',
      border: '#274770',
      headerBg: '#1b2e47',
      accent: '#60a5fa',
      mindmapBg: '#16263b',
      mindmapRootBg: '#2563eb',
      mindmapRootText: '#ffffff',
    },
  },
  {
    id: 'mint',
    label: 'Grün',
    swatch: '#10b981',
    light: {
      bg: '#ecfdf5',
      border: '#6ee7b7',
      headerBg: '#d1fae5',
      accent: '#059669',
      mindmapBg: '#ecfdf5',
      mindmapRootBg: '#047857',
      mindmapRootText: '#ffffff',
    },
    dark: {
      bg: '#112922',
      border: '#1f5443',
      headerBg: '#16362c',
      accent: '#34d399',
      mindmapBg: '#132d25',
      mindmapRootBg: '#059669',
      mindmapRootText: '#ffffff',
    },
  },
  {
    id: 'sand',
    label: 'Gelb',
    swatch: '#eab308',
    light: {
      bg: '#fefce8',
      border: '#fde047',
      headerBg: '#fef08a',
      accent: '#ca8a04',
      mindmapBg: '#fefce8',
      mindmapRootBg: '#a16207',
      mindmapRootText: '#ffffff',
    },
    dark: {
      bg: '#2b2412',
      border: '#5e4c1d',
      headerBg: '#362d16',
      accent: '#facc15',
      mindmapBg: '#2d2614',
      mindmapRootBg: '#b45309',
      mindmapRootText: '#ffffff',
    },
  },
  {
    id: 'terracotta',
    label: 'Orange',
    swatch: '#f97316',
    light: {
      bg: '#fff7ed',
      border: '#fdba74',
      headerBg: '#ffedd5',
      accent: '#ea580c',
      mindmapBg: '#fff7ed',
      mindmapRootBg: '#c2410c',
      mindmapRootText: '#ffffff',
    },
    dark: {
      bg: '#2e1d13',
      border: '#64391f',
      headerBg: '#3a2417',
      accent: '#fb923c',
      mindmapBg: '#301f15',
      mindmapRootBg: '#ea580c',
      mindmapRootText: '#ffffff',
    },
  },
  {
    id: 'rose',
    label: 'Rot',
    swatch: '#f43f5e',
    light: {
      bg: '#fff1f2',
      border: '#fda4af',
      headerBg: '#ffe4e6',
      accent: '#e11d48',
      mindmapBg: '#fff1f2',
      mindmapRootBg: '#be123c',
      mindmapRootText: '#ffffff',
    },
    dark: {
      bg: '#2e161c',
      border: '#632836',
      headerBg: '#3a1c24',
      accent: '#fb7185',
      mindmapBg: '#31181f',
      mindmapRootBg: '#e11d48',
      mindmapRootText: '#ffffff',
    },
  },
  {
    id: 'lavender',
    label: 'Indigo',
    swatch: '#6366f1',
    light: {
      bg: '#eef2ff',
      border: '#a5b4fc',
      headerBg: '#e0e7ff',
      accent: '#4f46e5',
      mindmapBg: '#eef2ff',
      mindmapRootBg: '#4338ca',
      mindmapRootText: '#ffffff',
    },
    dark: {
      bg: '#1a1e33',
      border: '#363f6b',
      headerBg: '#212642',
      accent: '#818cf8',
      mindmapBg: '#1c2138',
      mindmapRootBg: '#4f46e5',
      mindmapRootText: '#ffffff',
    },
  },
  {
    id: 'slate',
    label: 'Schiefer',
    swatch: '#64748b',
    light: {
      bg: '#f1f5f9',
      border: '#cbd5e1',
      headerBg: '#e2e8f0',
      accent: '#475569',
      mindmapBg: '#f1f5f9',
      mindmapRootBg: '#334155',
      mindmapRootText: '#ffffff',
    },
    dark: {
      bg: '#202630',
      border: '#3b4455',
      headerBg: '#272f3b',
      accent: '#94a3b8',
      mindmapBg: '#232934',
      mindmapRootBg: '#475569',
      mindmapRootText: '#f8fafc',
    },
  },
]

const COLOR_MAP: Record<CardColor, ColorTokens> = Object.fromEntries(
  CARD_COLORS.map((c) => [c.id, c]),
) as Record<CardColor, ColorTokens>

export function getCardColorStyles(color: CardColor, theme: ThemeMode) {
  const token = COLOR_MAP[color] ?? COLOR_MAP.default
  return token[theme]
}

export function getEdgeColor(color: CardColor, theme: ThemeMode): string {
  if (color === 'default') {
    return theme === 'dark' ? '#94a3b8' : '#64748b'
  }
  return getCardColorStyles(color, theme).accent
}
