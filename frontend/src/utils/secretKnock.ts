const STORAGE_PREFIX = 'wt_secret_knock_';

const KNOCK_WORDS = [
  'candle',
  'velvet',
  'lantern',
  'ravens',
  'parchment',
  'chalice',
  'shadow',
  'ember',
  'belfry',
  'dagger',
  'hearth',
  'sigil',
  'garnet',
  'votive',
  'cloak',
  'steeple',
];

export function generateRandomSecretKnock(): string {
  const word = KNOCK_WORDS[Math.floor(Math.random() * KNOCK_WORDS.length)];
  const num = Math.floor(10 + Math.random() * 90);
  return `${word}${num}`;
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
