import type { NameplateStyleId, NameplateThemeId, SpeakingColorId, TableThemeId, UserSession, WaxSealColorId } from './types/game';

export interface TableThemeDefinition {
  id: TableThemeId;
  name: string;
  subtitle: string;
  requiresPro: boolean;
  swatches: {
    table: string;
    panel: string;
    token: string;
    accent: string;
    seal: string;
  };
}

export const DEFAULT_TABLE_THEME: TableThemeId = 'parchment_wax';

export const TABLE_THEMES: TableThemeDefinition[] = [
  {
    id: 'parchment_wax',
    name: 'Parchment & Wax',
    subtitle: 'Aged oak, cream parchment & crimson wax',
    requiresPro: false,
    swatches: {
      table: '#15100d',
      panel: '#261e19',
      token: '#d4c3a0',
      accent: '#c49852',
      seal: '#992626',
    },
  },
  {
    id: 'brass_slate',
    name: 'Tarnished Brass & Slate',
    subtitle: 'Quarry slate, patinated brass & verdigris',
    requiresPro: true,
    swatches: {
      table: '#0e1318',
      panel: '#1d2630',
      token: '#c9be9e',
      accent: '#c9a85c',
      seal: '#a34424',
    },
  },
  {
    id: 'woodcut_soot',
    name: 'Woodcut & Soot',
    subtitle: 'Lampblack soot, etched broadsheet & vermilion',
    requiresPro: true,
    swatches: {
      table: '#0c0c0c',
      panel: '#1f1f1f',
      token: '#e8e3d5',
      accent: '#c9c2b4',
      seal: '#b8322a',
    },
  },
  {
    id: 'velvet_silver',
    name: 'Velvet & Silver',
    subtitle: 'Nocturnal plum velvet, sterling & pearl tokens',
    requiresPro: true,
    swatches: {
      table: '#120d16',
      panel: '#251b2f',
      token: '#dcd8e4',
      accent: '#c5cad6',
      seal: '#9c244b',
    },
  },
];

const VALID_THEME_IDS = new Set<TableThemeId>(TABLE_THEMES.map((t) => t.id));
const THEME_STORAGE_KEY = 'wt_table_theme';

export function isTableThemeId(value: unknown): value is TableThemeId {
  return typeof value === 'string' && VALID_THEME_IDS.has(value as TableThemeId);
}

export function resolveEffectiveTheme(user: UserSession | null): TableThemeId {
  if (!user || user.isGuest || !user.hasPro) {
    return DEFAULT_TABLE_THEME;
  }
  if (isTableThemeId(user.tableTheme)) {
    return user.tableTheme;
  }
  const cached = localStorage.getItem(THEME_STORAGE_KEY);
  if (isTableThemeId(cached)) {
    return cached;
  }
  return DEFAULT_TABLE_THEME;
}

export function applyTableTheme(theme: TableThemeId): void {
  const safeTheme = isTableThemeId(theme) ? theme : DEFAULT_TABLE_THEME;
  document.documentElement.dataset.theme = safeTheme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, safeTheme);
  } catch {
    // ignore storage errors
  }
}

export interface WaxSealColorDefinition {
  id: WaxSealColorId;
  name: string;
  requiresPro: boolean;
  background: string;
  border: string;
  ring: string;
  glow: string;
  swatch: string;
}

export const DEFAULT_WAX_SEAL_COLOR: WaxSealColorId = 'crimson';

export const WAX_SEAL_COLORS: WaxSealColorDefinition[] = [
  {
    id: 'crimson',
    name: 'Crimson Wax',
    requiresPro: false,
    background: 'radial-gradient(circle at 34% 28%, #b83735 0%, #8a1f20 68%, #5e1213 100%)',
    border: '#f3d89c',
    ring: '#d94c46',
    glow: 'rgba(217, 76, 70, 0.72)',
    swatch: '#9c2424',
  },
  {
    id: 'royal_purple',
    name: 'Amethyst Wax',
    requiresPro: true,
    background: 'radial-gradient(circle at 34% 28%, #9648b8 0%, #632682 68%, #3a124d 100%)',
    border: '#e5cbf8',
    ring: '#a65cc9',
    glow: 'rgba(166, 92, 201, 0.72)',
    swatch: '#753199',
  },
  {
    id: 'emerald',
    name: 'Forest Wax',
    requiresPro: true,
    background: 'radial-gradient(circle at 34% 28%, #2e8f5c 0%, #1d5e3c 68%, #0f3822 100%)',
    border: '#bdebd0',
    ring: '#3fa36d',
    glow: 'rgba(63, 163, 109, 0.7)',
    swatch: '#247349',
  },
  {
    id: 'midnight_blue',
    name: 'Sapphire Wax',
    requiresPro: true,
    background: 'radial-gradient(circle at 34% 28%, #3469b8 0%, #1e427d 68%, #10264a 100%)',
    border: '#c2dbfa',
    ring: '#4a84d6',
    glow: 'rgba(74, 132, 214, 0.72)',
    swatch: '#285296',
  },
  {
    id: 'antique_gold',
    name: 'Gilded Wax',
    requiresPro: true,
    background: 'radial-gradient(circle at 34% 28%, #cca042 0%, #946b1e 68%, #593d0c 100%)',
    border: '#fae8b8',
    ring: '#d4aa52',
    glow: 'rgba(212, 170, 82, 0.72)',
    swatch: '#ad7f28',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Wax',
    requiresPro: true,
    background: 'radial-gradient(circle at 34% 28%, #525763 0%, #2c3038 68%, #14161a 100%)',
    border: '#d6dbe6',
    ring: '#8890a0',
    glow: 'rgba(136, 144, 160, 0.65)',
    swatch: '#373b45',
  },
];

const WAX_SEAL_MAP = new Map<WaxSealColorId, WaxSealColorDefinition>(
  WAX_SEAL_COLORS.map((c) => [c.id, c])
);

export function getWaxSealPalette(id?: string): WaxSealColorDefinition | null {
  if (!id || id === 'crimson') return null;
  return WAX_SEAL_MAP.get(id as WaxSealColorId) ?? null;
}

export interface SpeakingColorDefinition {
  id: SpeakingColorId;
  name: string;
  requiresPro: boolean;
  /** Primary ring / border / text accent hex */
  hex: string;
  /** Brighter highlight hex for active portrait rings */
  bright: string;
  /** Comma-separated RGB triple for rgba() glow & pulse animation */
  rgb: string;
  /** Swatch preview color */
  swatch: string;
}

export const DEFAULT_SPEAKING_COLOR: SpeakingColorId = 'amber';

export const SPEAKING_COLORS: SpeakingColorDefinition[] = [
  {
    id: 'amber',
    name: 'Candlelight',
    requiresPro: false,
    hex: '#e8b95c',
    bright: '#f5d286',
    rgb: '232, 185, 92',
    swatch: '#d9a441',
  },
  {
    id: 'crimson',
    name: 'Crimson Ember',
    requiresPro: true,
    hex: '#e06c65',
    bright: '#f08e88',
    rgb: '224, 108, 101',
    swatch: '#c9514b',
  },
  {
    id: 'amethyst',
    name: 'Amethyst',
    requiresPro: true,
    hex: '#b884e6',
    bright: '#cfa4f5',
    rgb: '184, 132, 230',
    swatch: '#9b64cc',
  },
  {
    id: 'sapphire',
    name: 'Lantern Blue',
    requiresPro: true,
    hex: '#6ea8e8',
    bright: '#95c4f7',
    rgb: '110, 168, 232',
    swatch: '#4e8cd1',
  },
  {
    id: 'rose',
    name: 'Rose Copper',
    requiresPro: true,
    hex: '#e394a6',
    bright: '#f2b3c1',
    rgb: '227, 148, 166',
    swatch: '#cc7488',
  },
  {
    id: 'emerald',
    name: 'Sage Moss',
    requiresPro: true,
    hex: '#82c78e',
    bright: '#a4dba9',
    rgb: '130, 199, 142',
    swatch: '#62ad70',
  },
];

const SPEAKING_COLOR_MAP = new Map<SpeakingColorId, SpeakingColorDefinition>(
  SPEAKING_COLORS.map((c) => [c.id, c])
);

export function getSpeakingColorPalette(id?: string): SpeakingColorDefinition {
  return SPEAKING_COLOR_MAP.get(id as SpeakingColorId) ?? SPEAKING_COLORS[0];
}

export interface NameplateThemeDefinition {
  id: NameplateThemeId;
  name: string;
  gradient: string;
  glow: string;
  borderTint: string;
}

export const DEFAULT_NAMEPLATE_THEME: NameplateThemeId = 'none';
export const DEFAULT_NAMEPLATE_STYLE: NameplateStyleId = 'halo';

export const NAMEPLATE_THEMES: NameplateThemeDefinition[] = [
  {
    id: 'none',
    name: 'Default',
    gradient: 'linear-gradient(90deg, #6e5a42, #9e825a)',
    glow: 'rgba(196, 152, 82, 0.2)',
    borderTint: 'var(--border-strong)',
  },
  {
    id: 'progress',
    name: 'Progress Pride',
    gradient:
      'linear-gradient(90deg, #1a1a1a 0%, #6b3e26 11%, #5bcefa 22%, #f5a9b8 31%, #ffffff 40%, #e40303 50%, #ff8c00 60%, #ffed00 70%, #008026 80%, #24408e 90%, #732982 100%)',
    glow: 'rgba(245, 169, 184, 0.34)',
    borderTint: 'rgba(232, 185, 92, 0.5)',
  },
  {
    id: 'philadelphia',
    name: 'Black & Brown Pride',
    gradient:
      'linear-gradient(90deg, #1b1b1b 0%, #784f17 16%, #e40303 32%, #ff8c00 46%, #ffed00 60%, #008026 74%, #24408e 87%, #732982 100%)',
    glow: 'rgba(217, 136, 66, 0.34)',
    borderTint: 'rgba(217, 136, 66, 0.52)',
  },
  {
    id: 'rainbow',
    name: 'Classic Rainbow',
    gradient:
      'linear-gradient(90deg, #e40303 0%, #ff8c00 20%, #ffed00 40%, #008026 60%, #24408e 80%, #732982 100%)',
    glow: 'rgba(255, 140, 66, 0.32)',
    borderTint: 'rgba(223, 185, 86, 0.48)',
  },
  {
    id: 'trans',
    name: 'Trans Flag',
    gradient:
      'linear-gradient(90deg, #5bcefa 0%, #f5a9b8 25%, #ffffff 50%, #f5a9b8 75%, #5bcefa 100%)',
    glow: 'rgba(91, 206, 250, 0.36)',
    borderTint: 'rgba(116, 185, 217, 0.5)',
  },
  {
    id: 'nonbinary',
    name: 'Non-Binary',
    gradient:
      'linear-gradient(90deg, #fcf434 0%, #ffffff 33%, #9c59d1 66%, #2c2c2c 100%)',
    glow: 'rgba(156, 89, 209, 0.36)',
    borderTint: 'rgba(156, 89, 209, 0.5)',
  },
  {
    id: 'bi',
    name: 'Bisexual Pride',
    gradient: 'linear-gradient(90deg, #d60270 0%, #9b4f96 50%, #0038a8 100%)',
    glow: 'rgba(214, 2, 112, 0.34)',
    borderTint: 'rgba(180, 95, 160, 0.52)',
  },
  {
    id: 'pan',
    name: 'Pansexual Pride',
    gradient: 'linear-gradient(90deg, #ff218c 0%, #ffd800 50%, #21b1ff 100%)',
    glow: 'rgba(255, 216, 0, 0.32)',
    borderTint: 'rgba(230, 198, 76, 0.5)',
  },
  {
    id: 'ace',
    name: 'Asexual Pride',
    gradient:
      'linear-gradient(90deg, #242424 0%, #a3a3a3 33%, #ffffff 66%, #800080 100%)',
    glow: 'rgba(140, 71, 153, 0.36)',
    borderTint: 'rgba(163, 163, 163, 0.5)',
  },
  {
    id: 'aboriginal',
    name: 'Aboriginal Heritage',
    gradient: 'linear-gradient(90deg, #1b1918 0%, #f5c71a 50%, #cc2929 100%)',
    glow: 'rgba(245, 199, 26, 0.34)',
    borderTint: 'rgba(223, 184, 68, 0.5)',
  },
  {
    id: 'disability',
    name: 'Disability Pride',
    gradient:
      'linear-gradient(90deg, #4a4a4a 0%, #cf7280 20%, #eede77 40%, #e8e8e8 58%, #7bc2e0 78%, #3bb07d 100%)',
    glow: 'rgba(123, 194, 224, 0.32)',
    borderTint: 'rgba(123, 194, 224, 0.5)',
  },
];

export const NAMEPLATE_STYLES: Array<{ id: NameplateStyleId; label: string }> = [
  { id: 'pod', label: 'Full Pod' },
  { id: 'halo', label: 'Halo Pill' },
  { id: 'bar', label: 'Top Bar' },
];

const NAMEPLATE_THEME_MAP = new Map<NameplateThemeId, NameplateThemeDefinition>(
  NAMEPLATE_THEMES.map((t) => [t.id, t])
);

export function getNameplateTheme(id?: string): NameplateThemeDefinition | null {
  if (!id || id === 'none') return null;
  return NAMEPLATE_THEME_MAP.get(id as NameplateThemeId) ?? null;
}
