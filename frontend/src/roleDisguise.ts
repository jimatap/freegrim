import type { Role, TeamType } from './types/game';

/**
 * Returns the teams a deceptive role believes it belongs to when dealt
 * (e.g., Drunk -> ['citizen'], Lunatic -> ['fiend'], Marionette -> ['citizen', 'stranger']).
 * Uses explicit ParlorSpec `disguiseTeams` first, falling back to ability-text heuristics
 * so imported scripts without `disguiseTeams` still work seamlessly.
 */
export function getEffectiveDisguiseTeams(role: Role | undefined): TeamType[] {
  if (!role) return [];
  if (role.disguiseTeams && role.disguiseTeams.length > 0) {
    const out: TeamType[] = [];
    for (const raw of role.disguiseTeams) {
      const norm = String(raw).toLowerCase().trim();
      const mapped: TeamType | null =
        norm === 'townsfolk' || norm === 'citizen'
          ? 'citizen'
          : norm === 'outsider' || norm === 'stranger'
          ? 'stranger'
          : norm === 'minion' || norm === 'accomplice'
          ? 'accomplice'
          : norm === 'demon' || norm === 'fiend'
          ? 'fiend'
          : null;
      if (mapped && !out.includes(mapped)) {
        out.push(mapped);
      }
    }
    if (out.length > 0) return out;
  }

  const ability = (role.ability || '').toLowerCase();
  if (
    ability.includes('believe you are a good') ||
    ability.includes('think you are a good') ||
    ability.includes('believes they are a good')
  ) {
    return ['citizen', 'stranger'];
  }
  if (
    ability.includes('believe you are a citizen') ||
    ability.includes('think you are a townsfolk') ||
    ability.includes('believe you are a townsfolk') ||
    ability.includes('believes they are a citizen') ||
    ability.includes('do not know you are the drunk') ||
    ability.includes("don't know you are the drunk")
  ) {
    return ['citizen'];
  }
  if (
    ability.includes('believe you are a fiend') ||
    ability.includes('think you are a demon') ||
    ability.includes('believe you are a demon') ||
    ability.includes('believes they are a fiend')
  ) {
    return ['fiend'];
  }
  if (
    ability.includes('believe you are a stranger') ||
    ability.includes('think you are an outsider')
  ) {
    return ['stranger'];
  }
  return [];
}
