export interface BaseAvatarOption {
  key: string;
  label: string;
  url: string;
}

export const BASE_AVATARS: readonly BaseAvatarOption[] = [
  { key: 'fox_lantern', label: 'Lantern Fox', url: '/images/avatars/fox_lantern.webp' },
  { key: 'owl_keys', label: 'Keykeeper Owl', url: '/images/avatars/owl_keys.webp' },
  { key: 'black_cat_glass', label: 'Sleuth Cat', url: '/images/avatars/black_cat_glass.webp' },
  { key: 'raven_seal', label: 'Wax-Seal Raven', url: '/images/avatars/raven_seal.webp' },
  { key: 'badger_watchman', label: 'Watchman Badger', url: '/images/avatars/badger_watchman.webp' },
  { key: 'squirrel_scroll', label: 'Archivist Squirrel', url: '/images/avatars/squirrel_scroll.webp' },
  { key: 'hound_alchemist', label: 'Alchemist Hound', url: '/images/avatars/hound_alchemist.webp' },
  { key: 'hourglass_seal', label: 'Brass Hourglass', url: '/images/avatars/hourglass_seal.webp' },
  { key: 'stag_mist', label: 'Lantern Stag', url: '/images/avatars/stag_mist.webp' },
  { key: 'plague_herbalist', label: 'Herbalist Mask', url: '/images/avatars/plague_herbalist.webp' },
  { key: 'crow_magnifier', label: 'Detective Crow', url: '/images/avatars/crow_magnifier.webp' },
  { key: 'tarot_stranger', label: 'Hooded Fortune', url: '/images/avatars/tarot_stranger.webp' },
  { key: 'tuxedo_cat_cloak', label: 'Parlor Cat', url: '/images/avatars/tuxedo_cat_cloak.webp' },
  { key: 'wolf_tavern', label: 'Tavern Wolf', url: '/images/avatars/wolf_tavern.webp' },
  { key: 'hare_bell', label: 'Belfry Hare', url: '/images/avatars/hare_bell.webp' },
  { key: 'toad_vial', label: 'Apothecary Toad', url: '/images/avatars/toad_vial.webp' },
] as const;

const BASE_AVATAR_URL_SET = new Set<string>(BASE_AVATARS.map((a) => a.url));

export const LOCAL_AVATAR_STORAGE_KEY = 'wt_avatar_url';

export function isBaseAvatarUrl(url?: string | null): boolean {
  if (!url) return false;
  return BASE_AVATAR_URL_SET.has(url.trim());
}

export function loadLocalBaseAvatarUrl(): string {
  try {
    const raw = localStorage.getItem(LOCAL_AVATAR_STORAGE_KEY) || '';
    return isBaseAvatarUrl(raw) ? raw : '';
  } catch {
    return '';
  }
}

export function saveLocalBaseAvatarUrl(url: string): void {
  try {
    if (isBaseAvatarUrl(url)) {
      localStorage.setItem(LOCAL_AVATAR_STORAGE_KEY, url.trim());
    } else if (!url) {
      localStorage.removeItem(LOCAL_AVATAR_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}
