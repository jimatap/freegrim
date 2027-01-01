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

/**
 * Projects a GameState onto the requested slot ("hearth" or "shadow").
 * When Hearth & Shadow mode is off or slot is "hearth", returns the state untouched.
 */
export function projectStateForSlot(state: GameState, slot: GameSlot): GameState {
  if (slot !== 'shadow' || !state.hearthShadowMode || !state.shadow) {
    return state;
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

  return {
    ...state,
    script: sh.script?.roles?.length
      ? sh.script
      : {
          id: 'shadow_unloaded',
          name: 'No Shadow Script Loaded',
          author: '',
          difficulty: '',
          description: 'Load a Shadow script from ST Preferences or the Table menu.',
          accentColor: '#82a9ec',
          roles: [],
        },
    dayNumber: sh.dayNumber,
    players: projectedPlayers,
    voteHistory: sh.voteHistory ?? [],
    onTheBlock: sh.onTheBlock,
    bluffs: sh.bluffs,
    grimRevealed: sh.grimRevealed,
    winner: sh.winner,
    customWanderers: sh.customWanderers,
    editedBaseRoles: sh.editedBaseRoles,
    customRoleIds: sh.customRoleIds,
    openGraveReveal: sh.openGraveReveal,
    nightMasks: sh.nightMasks,
    nightCompletedSteps: sh.nightCompletedSteps,
  };
}

export function getAllRolesForSlot(state: GameState, slot: GameSlot, platformWanderers: Role[]): Role[] {
  const projected = projectStateForSlot(state, slot);
  const byId = new Map<string, Role>();
  for (const r of projected.script.roles || []) byId.set(r.id, r);
  for (const r of projected.customWanderers || []) {
    if (!byId.has(r.id)) byId.set(r.id, r);
  }
  for (const r of platformWanderers) {
    if (!byId.has(r.id)) byId.set(r.id, r);
  }
  return Array.from(byId.values());
}
