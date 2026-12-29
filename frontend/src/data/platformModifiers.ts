import type { Role } from '../types/game';

/**
 * Curated, 100% original GrimCircle table modifiers (Rules & Variants).
 * Storytellers can toggle these onto any game regardless of which script is loaded,
 * without editing the script JSON or bundling third-party IP.
 */
export const PLATFORM_MODIFIERS: Role[] = [
  // Table Rules (accessibility, onboarding, table management)
  {
    id: 'grim_newcomers_grace',
    name: "Newcomer's Grace",
    team: 'myth',
    subtype: 'rule',
    ability:
      'A new player is shielded from early misfortune on their first night and may ask the Storyteller private rules questions at any time.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: ['Protected'],
    setup: false,
    iconKey: 'shield',
  },
  {
    id: 'grim_departed_guest',
    name: 'Departed Guest',
    team: 'myth',
    subtype: 'rule',
    ability:
      'If a player must leave early, the Storyteller may mark their seat departed and rebalance the table without revealing their role.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: ['Departed'],
    setup: false,
    iconKey: 'lantern',
  },
  {
    id: 'grim_silent_witness',
    name: 'Silent Witness',
    team: 'myth',
    subtype: 'rule',
    ability:
      'A player who cannot speak aloud may participate fully via text whispers or Storyteller-relayed notes without penalty.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
    iconKey: 'feather',
  },
  {
    id: 'grim_hearth_keeper',
    name: 'Hearth Keeper',
    team: 'myth',
    subtype: 'rule',
    ability:
      'The Storyteller may call a brief recess or trim nomination debates to keep the session comfortable and on schedule.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
    iconKey: 'bell',
  },
  {
    id: 'grim_fair_coin',
    name: 'Fair Coin',
    team: 'myth',
    subtype: 'rule',
    ability:
      'When an ambiguous rule interaction or deadlock leaves an outcome uncertain, the Storyteller resolves it publicly with a fair coin flip or die roll.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
    iconKey: 'coin_heads',
  },

  // Table Variants (optional gameplay twists)
  {
    id: 'grim_whisper_curfew',
    name: 'Whisper Curfew',
    team: 'myth',
    subtype: 'variant',
    ability:
      'Private side-room whispers close once nominations begin; all remaining discussion takes place openly in the Town Square.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
    iconKey: 'moon',
  },
  {
    id: 'grim_swift_dusk',
    name: 'Swift Dusk',
    team: 'myth',
    subtype: 'variant',
    ability:
      'Each day phase follows a brisk Storyteller timer; when dusk is called, nominations open immediately.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
    iconKey: 'hourglass',
  },
  {
    id: 'grim_open_grave',
    name: 'Open Grave',
    team: 'myth',
    subtype: 'variant',
    ability:
      'Whenever a player is executed by town vote, their role token is revealed publicly to the circle before night falls.',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
    iconKey: 'skull',
  },
];

const CUSTOM_MODIFIERS_STORAGE_KEY = 'grimcircle_custom_modifiers_v1';

export function loadCustomModifiers(): Role[] {
  try {
    const raw = localStorage.getItem(CUSTOM_MODIFIERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r): r is Role => !!r && typeof r === 'object' && typeof r.name === 'string' && r.name.trim().length > 0)
      .map((r, idx) => ({
        id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `custom_mod_${idx + 1}`,
        name: r.name.trim(),
        team: 'myth' as const,
        subtype: r.subtype === 'variant' ? 'variant' : 'rule',
        ability: typeof r.ability === 'string' ? r.ability.trim() : '',
        firstNight: Number(r.firstNight) || 0,
        firstNightReminder: typeof r.firstNightReminder === 'string' ? r.firstNightReminder : '',
        otherNight: Number(r.otherNight) || 0,
        otherNightReminder: typeof r.otherNightReminder === 'string' ? r.otherNightReminder : '',
        reminders: Array.isArray(r.reminders) ? r.reminders.filter((x): x is string => typeof x === 'string') : [],
        setup: Boolean(r.setup),
        iconKey: typeof r.iconKey === 'string' && r.iconKey.trim() ? r.iconKey.trim() : 'star',
        imageUrl: typeof r.imageUrl === 'string' ? r.imageUrl : undefined,
      }));
  } catch {
    return [];
  }
}

export function saveCustomModifiers(modifiers: Role[]): void {
  try {
    localStorage.setItem(CUSTOM_MODIFIERS_STORAGE_KEY, JSON.stringify(modifiers));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Parse a single modifier JSON object, an array of modifier objects, or a script object
 * containing myth roles into normalized GrimCircle myth roles.
 */
export function parseModifierImport(rawJson: string): Role[] {
  const parsed = JSON.parse(rawJson);
  let candidates: unknown[] = [];
  if (Array.isArray(parsed)) {
    candidates = parsed;
  } else if (parsed && typeof parsed === 'object') {
    if (Array.isArray((parsed as { roles?: unknown[] }).roles)) {
      candidates = (parsed as { roles: unknown[] }).roles.filter(
        (r) => r && typeof r === 'object' && ((r as { team?: string }).team === 'myth' || !(r as { team?: string }).team)
      );
    } else {
      candidates = [parsed];
    }
  }

  const out: Role[] = [];
  candidates.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name) return;
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `custom_${slug || `mod_${idx + 1}`}`;
    out.push({
      id,
      name,
      team: 'myth',
      subtype: obj.subtype === 'variant' ? 'variant' : 'rule',
      ability: typeof obj.ability === 'string' ? obj.ability.trim() : '',
      firstNight: Number(obj.firstNight) || 0,
      firstNightReminder: typeof obj.firstNightReminder === 'string' ? obj.firstNightReminder : '',
      otherNight: Number(obj.otherNight) || 0,
      otherNightReminder: typeof obj.otherNightReminder === 'string' ? obj.otherNightReminder : '',
      reminders: Array.isArray(obj.reminders)
        ? obj.reminders.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [],
      setup: Boolean(obj.setup),
      iconKey: typeof obj.iconKey === 'string' && obj.iconKey.trim() ? obj.iconKey.trim() : 'star',
      imageUrl: typeof obj.imageUrl === 'string' ? obj.imageUrl : undefined,
    });
  });

  if (out.length === 0) {
    throw new Error('No valid modifier objects found. Provide a JSON object or array with at least "name" and "ability".');
  }
  return out;
}
