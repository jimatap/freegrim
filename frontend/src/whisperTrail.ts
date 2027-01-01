export type WhisperTrailStyle =
  | 'ember'
  | 'wax_note'
  | 'smoke_ribbon'
  | 'ink_raven'
  | 'brass_shimmer';

export type WhisperTrailDisplayMode = 'individual' | 'smoke';

export interface WhisperTrailOption {
  id: WhisperTrailStyle;
  label: string;
  desc: string;
}

export interface WhisperTrailDisplayOption {
  id: WhisperTrailDisplayMode;
  label: string;
  desc: string;
}

export const DEFAULT_WHISPER_TRAIL_STYLE: WhisperTrailStyle = 'ember';
export const DEFAULT_WHISPER_TRAIL_DISPLAY_MODE: WhisperTrailDisplayMode = 'individual';

export const WHISPER_TRAIL_DISPLAY_OPTIONS: readonly WhisperTrailDisplayOption[] = [
  {
    id: 'individual',
    label: "Everyone's Choice",
    desc: "See each player's chosen trail",
  },
  {
    id: 'smoke',
    label: 'All Whisper Smoke',
    desc: 'Show all whispers as subtle smoke',
  },
] as const;

export const WHISPER_TRAIL_STYLES: readonly WhisperTrailOption[] = [
  { id: 'ember', label: 'Candlelit Ember', desc: 'Warm amber spark & trailing wisp' },
  { id: 'wax_note', label: 'Wax-Sealed Note', desc: 'Folded parchment with crimson seal' },
  { id: 'smoke_ribbon', label: 'Whisper Smoke', desc: 'Translucent vellum smoke curl' },
  { id: 'ink_raven', label: 'Ink Raven', desc: 'Tiny silhouette bird swooping across' },
  { id: 'brass_shimmer', label: 'Brass Shimmer', desc: 'Minimalist golden pulse on the ring' },
] as const;

const STORAGE_KEY = 'wt_whisper_trail';
const DISPLAY_MODE_STORAGE_KEY = 'wt_whisper_trail_display';
const VALID_SET = new Set<string>(WHISPER_TRAIL_STYLES.map((s) => s.id));

export function normalizeWhisperTrailStyle(raw?: string | null): WhisperTrailStyle {
  const cleaned = (raw || '').trim().toLowerCase();
  if (VALID_SET.has(cleaned)) return cleaned as WhisperTrailStyle;
  return DEFAULT_WHISPER_TRAIL_STYLE;
}

export function getWhisperTrailStyle(): WhisperTrailStyle {
  try {
    return normalizeWhisperTrailStyle(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_WHISPER_TRAIL_STYLE;
  }
}

export function saveWhisperTrailStyle(style: WhisperTrailStyle): void {
  try {
    localStorage.setItem(STORAGE_KEY, normalizeWhisperTrailStyle(style));
  } catch {
    // ignore storage errors
  }
}

export function normalizeWhisperTrailDisplayMode(raw?: string | null): WhisperTrailDisplayMode {
  const cleaned = (raw || '').trim().toLowerCase();
  if (cleaned === 'smoke') return 'smoke';
  return DEFAULT_WHISPER_TRAIL_DISPLAY_MODE;
}

export function getWhisperTrailDisplayMode(): WhisperTrailDisplayMode {
  try {
    return normalizeWhisperTrailDisplayMode(localStorage.getItem(DISPLAY_MODE_STORAGE_KEY));
  } catch {
    return DEFAULT_WHISPER_TRAIL_DISPLAY_MODE;
  }
}

export function saveWhisperTrailDisplayMode(mode: WhisperTrailDisplayMode): void {
  try {
    localStorage.setItem(DISPLAY_MODE_STORAGE_KEY, normalizeWhisperTrailDisplayMode(mode));
  } catch {
    // ignore storage errors
  }
}
