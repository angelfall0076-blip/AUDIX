import type { HslColor, PaletteColors, SavedPalette } from '../types/audix';

const STORAGE_PALETTES_KEY = 'audix.customPalettes.v1';
const STORAGE_ACTIVE_ID_KEY = 'audix.activePaletteId.v1';
const STORAGE_APPLY_ALL_KEY = 'audix.applyColorToAll.v1';

export const PALETTE_ROLE_LABELS = [
  'Primary',
  'Secondary',
  'Glow',
  'Highlight',
  'Surface'
] as const;

export const QUICK_SWATCHES: string[] = [
  '#A855F7',
  '#7C3AED',
  '#1D4ED8',
  '#0EA5E9',
  '#06B6D4',
  '#10B981',
  '#84CC16',
  '#F59E0B',
  '#FF8000',
  '#EF4444',
  '#EC4899',
  '#F43F5E',
  '#C084FC',
  '#38BDF8',
  '#E2E8F0'
];

export const BUILT_IN_PALETTES: SavedPalette[] = [
  {
    id: 'audix-electric',
    name: 'AUDIX Electric',
    colors: ['#A855F7', '#6D28D9', '#C084FC', '#E9D5FF', '#24113D'],
    builtIn: true
  },
  {
    id: 'phoenix-cobalt',
    name: 'Phoenix Cobalt',
    colors: ['#1D4ED8', '#0B3A9E', '#3B82F6', '#93C5FD', '#0E1B3D'],
    builtIn: true
  },
  {
    id: 'cool-hues',
    name: 'Cool Hues',
    colors: ['#0EA5E9', '#2563EB', '#4F46E5', '#7DD3FC', '#0F1F3A'],
    builtIn: true
  },
  {
    id: 'warm-hues',
    name: 'Warm Hues',
    colors: ['#FF8000', '#EA580C', '#F59E0B', '#FCD34D', '#33180B'],
    builtIn: true
  },
  {
    id: 'triad-neon',
    name: 'Triad Neon',
    colors: ['#F97316', '#84CC16', '#9333EA', '#FDE047', '#1C1629'],
    builtIn: true
  },
  {
    id: 'graphite-ice',
    name: 'Graphite',
    colors: ['#64748B', '#475569', '#94A3B8', '#E2E8F0', '#1B2230'],
    builtIn: true
  }
];

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const normalizeHex = (input: string): string | null => {
  const cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map(ch => ch + ch)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  return null;
};

export const hexToRgb = (hex: string): { r: number; g: number; b: number } => {
  const normalized = normalizeHex(hex) ?? '#A855F7';
  const raw = normalized.slice(1);
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16)
  };
};

export const hexToRgba = (hex: string, alpha: number): string => {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
};

export const hexToHsl = (hex: string): HslColor => {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;

  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) {
      h = ((gn - bn) / delta) % 6;
    } else if (max === gn) {
      h = (bn - rn) / delta + 2;
    } else {
      h = (rn - gn) / delta + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100)
  };
};

export const hslToHex = (h: number, s: number, l: number): string => {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const light = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (channel: number) =>
    Math.round((channel + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
};

export const getContrastText = (hex: string): string => {
  const { r, g, b } = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.64 ? '#0B0B10' : '#FFFFFF';
};

/**
 * Generates a cohesive 5-swatch AUDIX palette from a single chosen colour
 * when "Apply this colour to all" is enabled.
 */
export const derivePaletteFromSingleColor = (hex: string): PaletteColors => {
  const base = normalizeHex(hex) ?? '#A855F7';
  const { h, s, l } = hexToHsl(base);
  const primary = base;
  const secondary = hslToHex(h, clamp(s, 20, 100), clamp(l - 16, 16, 60));
  const glow = hslToHex(h, clamp(s + 6, 15, 100), clamp(l + 12, 35, 82));
  const highlight = hslToHex(h, clamp(s, 15, 95), clamp(l + 24, 62, 92));
  const surface = hslToHex(h, clamp(Math.round(s * 0.58), 10, 62), 13);
  return [primary, secondary, glow, highlight, surface];
};

export const applyPaletteToDocument = (colors: PaletteColors): void => {
  if (typeof document === 'undefined') return;
  const [primary, secondary, glow, highlight, surface] = colors;
  const root = document.documentElement;

  root.style.setProperty('--accent-primary', primary);
  root.style.setProperty('--accent-secondary', secondary);
  root.style.setProperty('--accent-glow', glow);
  root.style.setProperty('--accent-highlight', highlight);
  root.style.setProperty('--accent-surface', surface);
  root.style.setProperty('--accent-contrast', getContrastText(primary));
  root.style.setProperty('--accent-soft', hexToRgba(primary, 0.18));
  root.style.setProperty('--accent-border', hexToRgba(primary, 0.42));
  root.style.setProperty('--accent-shadow', hexToRgba(glow, 0.36));
  root.style.setProperty('--bg-ambient', hexToRgba(surface, 0.85));
  root.style.setProperty('--bg-ambient-glow', hexToRgba(primary, 0.16));
};

export const loadCustomPalettes = (): SavedPalette[] => {
  try {
    const raw = localStorage.getItem(STORAGE_PALETTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedPalette[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      item =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Array.isArray(item.colors) &&
        item.colors.length === 5
    );
  } catch {
    return [];
  }
};

export const saveCustomPalettes = (palettes: SavedPalette[]): void => {
  try {
    localStorage.setItem(STORAGE_PALETTES_KEY, JSON.stringify(palettes));
  } catch {
    // Ignore storage quota errors cleanly.
  }
};

export const loadActivePaletteId = (): string => {
  try {
    return localStorage.getItem(STORAGE_ACTIVE_ID_KEY) || BUILT_IN_PALETTES[0].id;
  } catch {
    return BUILT_IN_PALETTES[0].id;
  }
};

export const saveActivePaletteId = (id: string): void => {
  try {
    localStorage.setItem(STORAGE_ACTIVE_ID_KEY, id);
  } catch {
    // Ignore storage quota errors cleanly.
  }
};

export const loadApplyColorToAll = (): boolean => {
  try {
    const raw = localStorage.getItem(STORAGE_APPLY_ALL_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
};

export const saveApplyColorToAll = (value: boolean): void => {
  try {
    localStorage.setItem(STORAGE_APPLY_ALL_KEY, String(value));
  } catch {
    // Ignore storage quota errors cleanly.
  }
};
