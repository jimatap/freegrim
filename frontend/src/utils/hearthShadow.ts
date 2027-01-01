import type { GameSlot, GameState, Player, PlayerGameState, Role } from '../types/game';

export interface HearthShadowTheme {
  slot: GameSlot;
  label: string;
  lookLabel: string;
  accent: string;
  bright: string;
  border: string;
  bgTint: string;
  bgStrong: string;
  ringGlow: string;
  tokenRing: string;
  badgeBg: string;
  badgeText: string;
}

export const HEARTH_SHADOW_THEMES: Record<GameSlot, HearthShadowTheme> = {
  hearth: {
    slot: 'hearth',
    label: 'Hearth',
    lookLabel: 'Day Look',
    accent: '#e5a93c',
    bright: '#fce2a6',
    border: 'rgba(235, 182, 82, 0.58)',
    bgTint: 'rgba(229, 169, 60, 0.12)',
    bgStrong: 'rgba(54, 37, 16, 0.88)',
    ringGlow: 'rgba(229, 169, 60, 0.24)',
    tokenRing: '0 0 0 2px rgba(235, 182, 82, 0.72), 0 0 14px rgba(229, 169, 60, 0.28)',
    badgeBg: 'linear-gradient(135deg, #f0c264, #b97d22)',
    badgeText: '#1c1205',
  },
  shadow: {
    slot: 'shadow',
    label: 'Shadow',
    lookLabel: 'Night Look',
    accent: '#82a9ec',
    bright: '#dce8ff',
    border: 'rgba(136, 174, 242, 0.6)',
    bgTint: 'rgba(92, 132, 214, 0.15)',
    bgStrong: 'rgba(20, 28, 49, 0.92)',
    ringGlow: 'rgba(102, 142, 224, 0.28)',
    tokenRing: '0 0 0 2px rgba(136, 174, 242, 0.78), 0 0 16px rgba(102, 142, 224, 0.34)',
    badgeBg: 'linear-gradient(135deg, #324675, #18223d)',
    badgeText: '#dce8ff',
  },
};

export function getSlotTheme(slot: GameSlot): HearthShadowTheme {
  return HEARTH_SHADOW_THEMES[slot];
}

export function getShadowPlayerState(state: GameState, playerId: string): PlayerGameState {
  const ps = state.shadow?.players?.[playerId];
  if (ps) return ps;
  return {
    isDead: false,
    hasGhostVote: true,
    reminders: [],
  };
}

export function applyRoleAlias(role: Role, aliases?: Record<string, string>): Role {
  if (!aliases) return role;
  const custom = aliases[role.id]?.trim();
  if (!custom || custom === role.name) return role;
  return { ...role, name: custom };
}

export function applyRoleAliases(roles: Role[], aliases?: Record<string, string>): Role[] {
  if (!aliases || Object.keys(aliases).length === 0) return roles;
  let changed = false;
  const next = roles.map((r) => {
    const updated = applyRoleAlias(r, aliases);
    if (updated !== r) changed = true;
    return updated;
  });
  return changed ? next : roles;
}

/**
 * Projects a GameState onto the requested slot ("hearth" or "shadow").
 * Applies table-level roleAliases so all UI views render the Storyteller's custom names.
 */
export function projectStateForSlot(state: GameState, slot: GameSlot): GameState {
  const aliases = state.roleAliases;
  const hasAliases = Boolean(aliases && Object.keys(aliases).length > 0);
  if (slot !== 'shadow' || !state.hearthShadowMode || !state.shadow) {
    if (!hasAliases) return state;
    const nextRoles = applyRoleAliases(state.script.roles || [], aliases);
    const nextWanderers = state.customWanderers
      ? applyRoleAliases(state.customWanderers, aliases)
      : state.customWanderers;
    if (nextRoles === state.script.roles && nextWanderers === state.customWanderers) {
      return state;
    }
    return {
      ...state,
      script: { ...state.script, roles: nextRoles },
      customWanderers: nextWanderers,
    };
  }
  const sh = state.shadow;
  const projectedPlayers: Player[] = state.players.map((p) => {
    const ps = getShadowPlayerState(state, p.id);
    return {
      ...p,
      isDead: ps.isDead,
      hasGhostVote: ps.hasGhostVote,
      roleId: ps.roleId,
      perceivedRoleId: ps.perceivedRoleId,
      roleRevealed: ps.roleRevealed,
      alignment: ps.alignment,
      isDeparted: ps.isDeparted,
      isSilentWitness: ps.isSilentWitness,
      reminders: ps.reminders ?? [],
    };
  });

  const baseScript = sh.script?.roles?.length
    ? sh.script
    : {
        id: 'shadow_unloaded',
        name: 'No Shadow Script Loaded',
        author: '',
        difficulty: '',
        description: 'Load a Shadow script from ST Preferences or the Table menu.',
        accentColor: '#82a9ec',
        roles: [],
      };
  const aliasedScript = hasAliases
    ? { ...baseScript, roles: applyRoleAliases(baseScript.roles || [], aliases) }
    : baseScript;
  const aliasedWanderers =
    hasAliases && sh.customWanderers
      ? applyRoleAliases(sh.customWanderers, aliases)
      : sh.customWanderers;

  return {
    ...state,
    script: aliasedScript,
    dayNumber: sh.dayNumber,
    players: projectedPlayers,
    voteHistory: sh.voteHistory ?? [],
    onTheBlock: sh.onTheBlock,
    bluffs: sh.bluffs,
    grimRevealed: sh.grimRevealed,
    winner: sh.winner,
    customWanderers: aliasedWanderers,
    editedBaseRoles: sh.editedBaseRoles,
    customRoleIds: sh.customRoleIds,
    openGraveReveal: sh.openGraveReveal,
    nightMasks: sh.nightMasks,
    nightCompletedSteps: sh.nightCompletedSteps,
  };
}

export function getRawRolesForSlot(state: GameState, slot: GameSlot, platformWanderers: Role[]): Role[] {
  const isShadow = slot === 'shadow' && state.hearthShadowMode && state.shadow;
  const scriptRoles = isShadow ? state.shadow?.script?.roles || [] : state.script.roles || [];
  const customWanderers = isShadow ? state.shadow?.customWanderers || [] : state.customWanderers || [];
  const byId = new Map<string, Role>();
  for (const r of scriptRoles) byId.set(r.id, r);
  for (const r of customWanderers) {
    if (!byId.has(r.id)) byId.set(r.id, r);
  }
  for (const r of platformWanderers) {
    if (!byId.has(r.id)) byId.set(r.id, r);
  }
  return Array.from(byId.values());
}

export function getAllRolesForSlot(state: GameState, slot: GameSlot, platformWanderers: Role[]): Role[] {
  return applyRoleAliases(getRawRolesForSlot(state, slot, platformWanderers), state.roleAliases);
}
