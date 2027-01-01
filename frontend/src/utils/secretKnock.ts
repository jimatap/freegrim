const STORAGE_PREFIX = 'wt_secret_knock_';

// 100 in-universe 3-5 letter words. 4-word passphrases yield 100^4 = 100,000,000 combinations.
export const SECRET_KNOCK_WORDS: readonly string[] = [
  'ash', 'axe', 'balm', 'bane', 'bard', 'bark', 'bat', 'bell', 'bier', 'birch',
  'blade', 'bluff', 'boar', 'bone', 'book', 'bough', 'brine', 'briar', 'cairn', 'cape',
  'cask', 'chime', 'cider', 'cloak', 'clock', 'coal', 'coven', 'cowl', 'crag', 'creak',
  'crest', 'crow', 'crown', 'crypt', 'curse', 'dark', 'dawn', 'dew', 'dirge', 'door',
  'dusk', 'dust', 'elder', 'elm', 'ember', 'fable', 'fang', 'fen', 'fern', 'fiend',
  'flame', 'flint', 'fog', 'forge', 'fox', 'frost', 'gale', 'gate', 'ghost', 'glade',
  'gleam', 'gloom', 'grave', 'grim', 'grove', 'hall', 'hare', 'haze', 'helm', 'herb',
  'hex', 'hound', 'ink', 'iron', 'ivy', 'jade', 'key', 'knell', 'knife', 'lamp',
  'lark', 'latch', 'leaf', 'lock', 'loom', 'lore', 'lute', 'manor', 'mask', 'mist',
  'moat', 'moon', 'moss', 'moth', 'myth', 'night', 'oak', 'oath', 'owl', 'quill',
];

const SECRET_KNOCK_WORD_COUNT = 4;

function randomIndex(max: number): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / max) * max;
    let val = 0;
    do {
      crypto.getRandomValues(buf);
      val = buf[0];
    } while (val >= limit);
    return val % max;
  }
  return Math.floor(Math.random() * max);
}

export function generateRandomSecretKnock(): string {
  const words: string[] = [];
  for (let i = 0; i < SECRET_KNOCK_WORD_COUNT; i += 1) {
    words.push(SECRET_KNOCK_WORDS[randomIndex(SECRET_KNOCK_WORDS.length)]);
  }
  return words.join('-');
}

export function encodeSecretKnock(knock: string): string {
  const trimmed = knock.trim();
  if (!trimmed) return '';
  try {
    const bytes = new TextEncoder().encode(trimmed);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch {
    return '';
  }
}

export function decodeSecretKnock(encoded: string): string {
  const raw = encoded.trim();
  if (!raw) return '';
  try {
    const base64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const binary = atob(base64 + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes).trim();
  } catch {
    return '';
  }
}

export function getStoredSecretKnock(code: string): string {
  const norm = code.trim().toUpperCase();
  if (!norm) return '';
  try {
    return sessionStorage.getItem(STORAGE_PREFIX + norm) || '';
  } catch {
    return '';
  }
}

export function saveStoredSecretKnock(code: string, knock: string): void {
  const norm = code.trim().toUpperCase();
  if (!norm) return;
  try {
    const cleaned = knock.trim();
    if (cleaned) {
      sessionStorage.setItem(STORAGE_PREFIX + norm, cleaned);
    } else {
      sessionStorage.removeItem(STORAGE_PREFIX + norm);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Reads the Zoom-style base64 `?k=` query parameter from the current URL,
 * persists the decoded Secret Knock into sessionStorage for this room code,
 * and immediately strips `k` from the browser address bar via history.replaceState
 * so full-window screen shares never expose the secret.
 */
export function extractAndStripSecretKnockFromUrl(code: string): string {
  try {
    const url = new URL(window.location.href);
    const encoded = url.searchParams.get('k');
    if (!encoded) {
      return getStoredSecretKnock(code);
    }
    const decoded = decodeSecretKnock(encoded);
    if (decoded && code.trim()) {
      saveStoredSecretKnock(code, decoded);
    }
    url.searchParams.delete('k');
    const nextSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
    window.history.replaceState(null, '', nextUrl);
    return decoded || getStoredSecretKnock(code);
  } catch {
    return getStoredSecretKnock(code);
  }
}
