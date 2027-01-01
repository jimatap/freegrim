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

export function resolveEffectiveWaxSealColor(user: UserSession | null): WaxSealColorId {
  if (!user || user.isGuest || !user.hasPro) {
    return DEFAULT_WAX_SEAL_COLOR;
  }
  if (user.waxSealColor && WAX_SEAL_MAP.has(user.waxSealColor)) {
    return user.waxSealColor;
  }
  return DEFAULT_WAX_SEAL_COLOR;
}

export function applyWaxSealColor(colorId: WaxSealColorId): void {
  const def = WAX_SEAL_MAP.get(colorId) ?? WAX_SEAL_COLORS[0];
  const root = document.documentElement;
  root.style.setProperty('--user-wax-bg', def.background);
  root.style.setProperty('--user-wax-border', def.border);
  root.style.setProperty('--user-wax-ring', def.ring);
  root.style.setProperty('--user-wax-glow', def.glow);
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
    id: 'lesbian',
    name: 'Lesbian Pride',
    gradient:
      'linear-gradient(90deg, #d52d00 0%, #ef7627 20%, #ff9a56 38%, #ffffff 50%, #d162a4 68%, #b55690 84%, #a30262 100%)',
    glow: 'rgba(213, 45, 0, 0.34)',
    borderTint: 'rgba(239, 118, 39, 0.52)',
  },
  {
    id: 'aromantic',
    name: 'Aromantic',
    gradient:
      'linear-gradient(90deg, #3da542 0%, #a7d379 25%, #ffffff 50%, #a9a9a9 75%, #242424 100%)',
    glow: 'rgba(105, 190, 108, 0.34)',
    borderTint: 'rgba(167, 211, 121, 0.5)',
  },
  {
    id: 'genderfluid',
    name: 'Genderfluid',
    gradient:
      'linear-gradient(90deg, #ff75a2 0%, #ffffff 25%, #be18d6 50%, #1c1c1c 75%, #333ebd 100%)',
    glow: 'rgba(190, 24, 214, 0.36)',
    borderTint: 'rgba(190, 96, 214, 0.52)',
  },
  {
    id: 'intersex',
    name: 'Intersex',
    gradient:
      'linear-gradient(90deg, #ffd800 0%, #ffd800 32%, #7902aa 50%, #ffd800 68%, #ffd800 100%)',
    glow: 'rgba(255, 216, 0, 0.34)',
    borderTint: 'rgba(212, 168, 52, 0.54)',
  },
  {
    id: 'aboriginal',
    name: 'Aboriginal Heritage',
    gradient: 'linear-gradient(90deg, #1b1918 0%, #f5c71a 50%, #cc2929 100%)',
    glow: 'rgba(245, 199, 26, 0.34)',
    borderTint: 'rgba(223, 184, 68, 0.5)',
  },
  {
    id: 'juneteenth',
    name: 'Juneteenth',
    gradient:
      'linear-gradient(90deg, #c8102e 0%, #181615 33%, #007a3d 67%, #f4c430 100%)',
    glow: 'rgba(200, 16, 46, 0.34)',
    borderTint: 'rgba(212, 158, 54, 0.52)',
  },
  {
    id: 'disability',
    name: 'Disability Pride',
    gradient:
      'linear-gradient(90deg, #4a4a4a 0%, #cf7280 20%, #eede77 40%, #e8e8e8 58%, #7bc2e0 78%, #3bb07d 100%)',
    glow: 'rgba(123, 194, 224, 0.32)',
    borderTint: 'rgba(123, 194, 224, 0.5)',
  },
  {
    id: 'neurodiversity',
    name: 'Neurodiversity',
    gradient:
      'linear-gradient(90deg, #f5b942 0%, #e86f7c 22%, #9b72cf 46%, #4cb5c3 72%, #6ec47a 100%)',
    glow: 'rgba(155, 114, 207, 0.34)',
    borderTint: 'rgba(140, 185, 196, 0.52)',
  },
  {
    id: 'mentalhealth',
    name: 'Mental Health',
    gradient:
      'linear-gradient(90deg, #2d6a4f 0%, #52b788 38%, #95d5b2 72%, #40916c 100%)',
    glow: 'rgba(82, 183, 136, 0.36)',
    borderTint: 'rgba(116, 198, 157, 0.54)',
  },
  {
    id: 'pollinators',
    name: 'Protect Pollinators',
    gradient:
      'linear-gradient(90deg, #181512 0%, #f5c61e 20%, #ffd94a 28%, #181512 50%, #f5c61e 72%, #ffd94a 80%, #181512 100%)',
    glow: 'rgba(245, 198, 30, 0.38)',
    borderTint: 'rgba(245, 198, 30, 0.56)',
  },
  {
    id: 'monarch',
    name: 'Monarch Migration',
    gradient:
      'linear-gradient(90deg, #161412 0%, #f26419 25%, #ff9f1c 50%, #fff7e6 68%, #f26419 82%, #161412 100%)',
    glow: 'rgba(242, 100, 25, 0.38)',
    borderTint: 'rgba(245, 138, 44, 0.56)',
  },
  {
    id: 'oceans',
    name: 'Save Our Oceans',
    gradient:
      'linear-gradient(90deg, #0d3b66 0%, #1b8a9b 34%, #64dfdf 66%, #ff7f6b 100%)',
    glow: 'rgba(64, 196, 212, 0.36)',
    borderTint: 'rgba(82, 196, 206, 0.54)',
  },
  {
    id: 'forest',
    name: 'Old Growth Forest',
    gradient:
      'linear-gradient(90deg, #1b4332 0%, #3a6b47 34%, #7ea16b 68%, #8c5a3c 100%)',
    glow: 'rgba(92, 156, 102, 0.34)',
    borderTint: 'rgba(126, 161, 107, 0.52)',
  },
  {
    id: 'aurora',
    name: 'Northern Lights',
    gradient:
      'linear-gradient(90deg, #141b41 0%, #2ec4b6 32%, #4ef09a 56%, #7b5cd6 82%, #1b2254 100%)',
    glow: 'rgba(78, 240, 154, 0.36)',
    borderTint: 'rgba(84, 212, 184, 0.54)',
  },
  {
    id: 'wildflower',
    name: 'Wildflower Meadow',
    gradient:
      'linear-gradient(90deg, #a78bfa 0%, #f7cf46 34%, #7eb87a 66%, #6b9ce8 100%)',
    glow: 'rgba(167, 139, 250, 0.34)',
    borderTint: 'rgba(176, 162, 224, 0.52)',
  },
  {
    id: 'darkskies',
    name: 'Dark Skies',
    gradient:
      'linear-gradient(90deg, #0f172a 0%, #28356b 36%, #cbd5e1 68%, #f3d58d 88%, #162044 100%)',
    glow: 'rgba(168, 192, 232, 0.34)',
    borderTint: 'rgba(168, 188, 220, 0.52)',
  },
  {
    id: 'hearth',
    name: 'Hearth & Ember',
    gradient:
      'linear-gradient(90deg, #5c1620 0%, #c84b1f 36%, #f0a83a 72%, #fce2a6 100%)',
    glow: 'rgba(232, 134, 48, 0.38)',
    borderTint: 'rgba(236, 164, 72, 0.56)',
  },
  {
    id: 'moonlit',
    name: 'Moonlit Silver',
    gradient:
      'linear-gradient(90deg, #222b45 0%, #7d8fb3 36%, #e2e8f0 66%, #b6a6d9 100%)',
    glow: 'rgba(186, 202, 232, 0.36)',
    borderTint: 'rgba(186, 198, 226, 0.54)',
  },
  {
    id: 'autumn',
    name: 'Autumn Harvest',
    gradient:
      'linear-gradient(90deg, #9e2a2b 0%, #d95d24 34%, #e09f3e 68%, #5b2c51 100%)',
    glow: 'rgba(217, 93, 36, 0.36)',
    borderTint: 'rgba(224, 159, 62, 0.54)',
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
