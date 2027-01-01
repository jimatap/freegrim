const graphemeSegmenter: Intl.Segmenter | null =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function splitGraphemes(str: string): string[] {
  if (graphemeSegmenter) {
    return Array.from(graphemeSegmenter.segment(str), (s) => s.segment);
  }
  return Array.from(str);
}

/**
 * Extracts 1-2 grapheme initials from a display name without splitting
 * surrogate pairs, variation selectors, or ZWJ emoji sequences.
 */
export function getInitials(name: string, fallback = '?'): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) {
    return splitGraphemes(parts[0]).slice(0, 2).join('').toUpperCase() || fallback;
  }
  const first = splitGraphemes(parts[0])[0] ?? '';
  const last = splitGraphemes(parts[parts.length - 1])[0] ?? '';
  return (first + last).toUpperCase() || fallback;
}
