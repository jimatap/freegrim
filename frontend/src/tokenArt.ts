import { useEffect, useState } from 'react';
import type { TokenArtStyle } from './types/game';

export const DEFAULT_TOKEN_ART_STYLE: TokenArtStyle = 'woodcut';
export const TOKEN_ART_STORAGE_KEY = 'wt_token_art_style_v2';

export interface TokenArtStyleDef {
  id: TokenArtStyle;
  label: string;
  desc: string;
}

export const TOKEN_ART_STYLES: TokenArtStyleDef[] = [
  { id: 'woodcut', label: 'Etched Woodcut', desc: 'Victorian ink print' },
  { id: 'painted', label: 'Painted Emblem', desc: 'Full-color illustration' },
  { id: 'engraved_svg', label: 'Engraved Line', desc: 'Crisp vector stencils' },
];

/** Icon keys that have a generated monochrome woodcut WebP in /images/tokens/woodcut/<key>.webp (60 of 81 complete) */
export const WOODCUT_ICON_KEYS = new Set<string>([
  'anchor',
  'axe',
  'bat',
  'bell',
  'bird',
  'bolt',
  'book',
  'bow_heart',
  'bread',
  'candle',
  'cauldron',
  'chain',
  'chess',
  'claw',
  'cloak',
  'clock',
  'coin_heads',
  'coin_tails',
  'compass',
  'crossbow',
  'crown',
  'crystal_orb',
  'cup',
  'dagger',
  'dice',
  'drop',
  'eclipse',
  'eye',
  'fangs',
  'feather',
  'fist',
  'flame',
  'flask',
  'full_moon',
  'gavel',
  'gear',
  'gravestone',
  'halo',
  'horns',
  'hourglass',
  'jester',
  'key',
  'lantern',
  'leaf',
  'magnifier',
  'mask',
  'mirror',
  'moon',
  'moth',
  'mug',
  'music',
  'needle',
  'oak',
  'owl',
  'paw',
  'pitchfork',
  'quill',
  'raven',
  'ring',
  'rose',
  'scales',
  'scroll',
  'serpent',
  'shield',
  'shovel',
  'skull',
  'soap',
  'spectacles',
  'spider',
  'spiral',
  'stag',
  'star',
  'sun',
  'swords',
  'tarot',
  'tophat',
  'torch',
  'tower',
  'trowel',
  'vial',
  'wax_seal',
  'wheat',
  'wolf',
]);

/** Icon keys that have a generated full-color painted WebP in /images/tokens/painted/<key>.webp */
export const PAINTED_ICON_KEYS = new Set<string>([
  'anchor',
  'axe',
  'bat',
  'bell',
  'bird',
  'bolt',
  'book',
  'bow_heart',
  'bread',
  'candle',
  'cauldron',
  'chain',
  'chess',
  'claw',
  'cloak',
  'clock',
  'coin_heads',
  'coin_tails',
  'compass',
  'crossbow',
  'crown',
  'crystal_orb',
  'cup',
  'dagger',
  'dice',
  'drop',
  'eclipse',
  'eye',
  'fangs',
  'feather',
  'fist',
  'flame',
  'flask',
  'full_moon',
  'gavel',
  'gear',
  'gravestone',
  'halo',
  'horns',
  'hourglass',
  'jester',
  'key',
  'lantern',
  'leaf',
  'magnifier',
  'mask',
  'mirror',
  'moon',
  'moth',
  'mug',
  'music',
  'needle',
  'oak',
  'owl',
  'paw',
  'pitchfork',
  'quill',
  'raven',
  'ring',
  'rose',
  'scales',
  'scroll',
  'serpent',
  'shield',
  'shovel',
  'skull',
  'soap',
  'spectacles',
  'spider',
  'spiral',
  'stag',
  'star',
  'sun',
  'swords',
  'tarot',
  'tophat',
  'torch',
  'tower',
  'trowel',
  'vial',
  'wax_seal',
  'wheat',
  'wolf',
]);

const TOKEN_ART_EVENT = 'grimcircle:token-art-style';

export function normalizeTokenArtStyle(raw?: string | null): TokenArtStyle {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'woodcut' || s === 'painted' || s === 'engraved_svg') return s;
  return DEFAULT_TOKEN_ART_STYLE;
}

export function getTokenArtStyle(): TokenArtStyle {
  try {
    return normalizeTokenArtStyle(localStorage.getItem(TOKEN_ART_STORAGE_KEY));
  } catch {
    return DEFAULT_TOKEN_ART_STYLE;
  }
}

export function applyTokenArtStyle(style?: string | null): TokenArtStyle {
  const normalized = normalizeTokenArtStyle(style);
  try {
    localStorage.setItem(TOKEN_ART_STORAGE_KEY, normalized);
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TOKEN_ART_EVENT, { detail: normalized }));
  }
  return normalized;
}

export function useTokenArtStyle(): TokenArtStyle {
  const [style, setStyle] = useState<TokenArtStyle>(() => getTokenArtStyle());

  useEffect(() => {
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<TokenArtStyle>).detail;
      setStyle(normalizeTokenArtStyle(next));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === TOKEN_ART_STORAGE_KEY) {
        setStyle(normalizeTokenArtStyle(e.newValue));
      }
    };
    window.addEventListener(TOKEN_ART_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(TOKEN_ART_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return style;
}
