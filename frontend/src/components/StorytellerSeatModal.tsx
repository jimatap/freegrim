import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  BellRing,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  DoorOpen,
  Eraser,
  Eye,
  EyeOff,
  Feather,
  Gavel,
  Ghost,
  MessageSquare,
  Moon,
  Pencil,
  RotateCcw,
  Scale,
  Search,
  Settings,
  Shuffle,
  Skull,
  Sparkles,
  Sun,
  Trash2,
  UserMinus,
  X,
} from 'lucide-react';
import { getEffectiveDisguiseTeams } from '../roleDisguise';
import type { GameSlot, Player, Role, StatusEffect, TeamType } from '../types/game';
import { HEARTH_SHADOW_THEMES } from '../utils/hearthShadow';
import { GrimMinimizedPill, GrimPeekButton, useGrimPeek } from './GrimPeekControls';
import { ReminderTokenPicker, type NewReminderInput } from './ReminderTokenPicker';
import { RoleIcon, TEAM_COLORS, TEAM_LABELS } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';

type SeatModalTab = 'nominate' | 'reminders' | 'role' | 'seat';

interface Props {
  player: Player | null;
  players: Player[];
  scriptRoles: Role[];
  availableWanderers: Role[];
  roleMap: Map<string, Role>;
  scriptStatuses?: StatusEffect[];
  phase: 'day' | 'night';
  nightMasks?: Record<string, { isDead: boolean }>;
  activeMythIds: Set<string>;
  isPrimaryHost: boolean;
  confirmOpen?: boolean;
  onClose: () => void;
  onSelectPlayerId: (playerId: string) => void;
  onAssignRole: (targetId: string, roleId: string, externalRole?: Role) => void;
  onSetAlignment: (targetId: string, alignment: 'good' | 'evil' | '') => void;
  onSetPerceivedRole: (targetId: string, perceivedRoleId: string) => void;
  onToggleDead: (targetId: string) => void;
  onToggleGhostVote: (targetId: string) => void;
  onToggleDeparted: (targetId: string) => void;
  onToggleSilentWitness: (targetId: string) => void;
  onToggleRevealSeat: (player: Player) => void;
  onSendGrimoirePeek: (targetId: string) => void;
  onStartNomination: (nominatorId: string | undefined, nomineeId: string) => void;
  onStartNominationPick: (anchorId: string, anchorRole: 'nominator' | 'nominee') => void;
  onAddReminder: (targetId: string, token: NewReminderInput) => void;
  onRemoveReminder: (targetId: string, reminderId: string) => void;
  onVacateSeat: (player: Player) => void;
  onRemoveSeat: (player: Player) => void;
  onKickBan: (player: Player) => void;
  onPromoteCoStoryteller: (player: Player) => void;
  onWhisperPlayer?: (player: Player) => void;
  canInviteToRoom?: boolean;
  inviteRoomLabel?: string;
  onInviteToRoom?: (playerId: string) => void;
  hearthShadowMode?: boolean;
  activeGameSlot?: GameSlot;
  onChangeGameSlot?: (slot: GameSlot) => void;
  roleAliases?: Record<string, string>;
  defaultRoleNames?: Map<string, string>;
  canSaveAliasesToAccount?: boolean;
  onQuickRenameRole?: (roleId: string, customName: string, saveToAccount: boolean) => Promise<void> | void;
}

const SCRIPT_TEAM_ORDER: TeamType[] = ['citizen', 'stranger', 'accomplice', 'fiend'];

export const StorytellerSeatModal: React.FC<Props> = ({
  player,
  players,
  scriptRoles,
  availableWanderers,
  roleMap,
  scriptStatuses,
  phase,
  nightMasks,
  activeMythIds,
  isPrimaryHost,
  confirmOpen = false,
  onClose,
  onSelectPlayerId,
  onAssignRole,
  onSetAlignment,
  onSetPerceivedRole,
  onToggleDead,
  onToggleGhostVote,
  onToggleDeparted,
  onToggleSilentWitness,
  onToggleRevealSeat,
  onSendGrimoirePeek,
  onStartNomination,
  onStartNominationPick,
  onAddReminder,
  onRemoveReminder,
  onVacateSeat,
  onRemoveSeat,
  onKickBan,
  onPromoteCoStoryteller,
  onWhisperPlayer,
  canInviteToRoom = false,
  inviteRoomLabel,
  onInviteToRoom,
  hearthShadowMode = false,
  activeGameSlot = 'hearth',
  onChangeGameSlot,
  roleAliases,
  defaultRoleNames,
  canSaveAliasesToAccount = false,
  onQuickRenameRole,
}) => {
  const [tab, setTab] = useState<SeatModalTab>('nominate');
  const [roleSearch, setRoleSearch] = useState('');
  const [showDisguisePicker, setShowDisguisePicker] = useState(false);
  const [disguiseSearch, setDisguiseSearch] = useState('');
  const [seatNomineeDraft, setSeatNomineeDraft] = useState('');
  const [seatNominatorDraft, setSeatNominatorDraft] = useState('');
  const [invitedToRoom, setInvitedToRoom] = useState(false);
  const [renamingRoleId, setRenamingRoleId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameSaveAccount, setRenameSaveAccount] = useState(canSaveAliasesToAccount);
  const [renameSaving, setRenameSaving] = useState(false);
  const wasOpenRef = useRef(false);
  const grimPeek = useGrimPeek(Boolean(player), true);

  // When opening fresh from the Town Circle, default to Nominate (or Role for an open seat).
  // When stepping seats with prev/next arrows while already open, preserve the current tab
  // unless stepping onto an open seat from Nominate.
  useEffect(() => {
    if (!player) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      setTab(player.isEmpty ? 'role' : 'nominate');
      setRoleSearch('');
      setDisguiseSearch('');
      setShowDisguisePicker(false);
      setInvitedToRoom(false);
      setRenamingRoleId(null);
      wasOpenRef.current = true;
    } else if (player.isEmpty && tab === 'nominate') {
      setTab('role');
    } else {
      setShowDisguisePicker(false);
      setDisguiseSearch('');
      setInvitedToRoom(false);
    }
  }, [player?.id, player?.isEmpty]);

  useEffect(() => {
    if (!player || confirmOpen || grimPeek.minimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [player, confirmOpen, grimPeek.minimized, onClose]);

  const inPlayRoleIds = useMemo(
    () => players.map((p) => p.roleId).filter((id): id is string => !!id),
    [players]
  );

  const inPlayOwners = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const p of players) {
      if (!p.roleId || (player && p.id === player.id)) continue;
      const label = p.isEmpty ? `Seat ${p.seat + 1}` : p.name;
      const existing = map.get(p.roleId);
      if (existing) existing.push(label);
      else map.set(p.roleId, [label]);
    }
    return map;
  }, [players, player?.id]);

  const groupedScriptRoles = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    const groups: Array<{ team: TeamType; roles: Role[]; isWandererGroup?: boolean }> = [];
    for (const team of SCRIPT_TEAM_ORDER) {
      const matched = scriptRoles.filter(
        (r) =>
          r.team === team &&
          (!q || r.name.toLowerCase().includes(q) || (r.ability || '').toLowerCase().includes(q))
      );
      if (matched.length > 0) {
        groups.push({ team, roles: matched });
      }
    }
    const wanderers = availableWanderers.filter(
      (r) => !q || r.name.toLowerCase().includes(q) || (r.ability || '').toLowerCase().includes(q)
    );
    if (wanderers.length > 0) {
      groups.push({ team: 'wanderer', roles: wanderers, isWandererGroup: true });
    }
    return groups;
  }, [scriptRoles, availableWanderers, roleSearch]);

  if (!player) return null;

  const assignedRole = player.roleId ? roleMap.get(player.roleId) : undefined;
  const perceivedRole = player.perceivedRoleId ? roleMap.get(player.perceivedRoleId) : undefined;
  const disguiseTeams = getEffectiveDisguiseTeams(assignedRole);
  const isDisguisedRole = disguiseTeams.length > 0;
  const isWanderer = assignedRole?.team === 'wanderer';
  const defaultTeamAlignment: 'good' | 'evil' | undefined =
    assignedRole?.team === 'accomplice' || assignedRole?.team === 'fiend'
      ? 'evil'
      : assignedRole?.team === 'citizen' || assignedRole?.team === 'stranger'
      ? 'good'
      : undefined;
  const effectiveAlignment: 'good' | 'evil' =
    player.alignment === 'good' || player.alignment === 'evil'
      ? player.alignment
      : defaultTeamAlignment || 'good';
  const isAlignmentFlipped = Boolean(
    defaultTeamAlignment && player.alignment && player.alignment !== defaultTeamAlignment
  );
  const handleToggleAlignment = () => {
    const nextAlign: 'good' | 'evil' = effectiveAlignment === 'evil' ? 'good' : 'evil';
    if (!isWanderer && defaultTeamAlignment && nextAlign === defaultTeamAlignment) {
      onSetAlignment(player.id, '');
    } else {
      onSetAlignment(player.id, nextAlign);
    }
  };
  const showDisguisePanel = Boolean(assignedRole && (isDisguisedRole || perceivedRole || showDisguisePicker));

  const currentIdx = players.findIndex((p) => p.id === player.id);
  const canStepSeats = players.length > 1 && currentIdx >= 0;
  const stepSeat = (delta: number) => {
    if (!canStepSeats) return;
    const nextIdx = (currentIdx + delta + players.length) % players.length;
    onSelectPlayerId(players[nextIdx].id);
  };

  const seatedAll = players.filter((p) => !p.isEmpty);
  const seatedOthers = seatedAll.filter((p) => p.id !== player.id);
  const validTargetNominee = seatedAll.some((p) => p.id === seatNomineeDraft)
    ? seatNomineeDraft
    : seatedOthers[0]?.id || player.id;
  const validSourceNominator =
    seatNominatorDraft === '__storyteller__' || seatedAll.some((p) => p.id === seatNominatorDraft)
      ? seatNominatorDraft
      : seatedOthers[0]?.id || '__storyteller__';

  const disguiseCandidates = (() => {
    if (!assignedRole) return [];
    const q = disguiseSearch.trim().toLowerCase();
    return scriptRoles
      .filter(
        (r) =>
          r.team !== 'myth' &&
          r.id !== player.roleId &&
          (!q || r.name.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        const aMatch = disguiseTeams.includes(a.team) ? 0 : 1;
        const bMatch = disguiseTeams.includes(b.team) ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
        return a.name.localeCompare(b.name);
      });
  })();

  const isNightMaskedDeadChange =
    phase === 'night' &&
    Boolean(nightMasks?.[player.id]) &&
    nightMasks?.[player.id]?.isDead !== player.isDead;

  const reminderCount = (player.reminders || []).length;
  const displayName = player.isEmpty ? `Seat ${player.seat + 1}` : player.name;

  if (grimPeek.minimized) {
    return (
      <GrimMinimizedPill
        title={`Seat · ${displayName}`}
        subtitle={assignedRole ? `${assignedRole.name} · Click to restore` : 'Click to restore'}
        icon={<Settings size={14} />}
        offsetBottomPx={122}
        onRestore={() => grimPeek.setMinimized(false)}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="modal-backdrop" style={grimPeek.backdropStyle} onClick={onClose}>
      <div
        className="modal-panel"
        data-testid="st-seat-modal"
        data-assigned-role-id={player.roleId || ''}
        data-assigned-role-name={assignedRole?.name || ''}
        style={{
          maxWidth: '720px',
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.8rem',
          overflow: 'hidden',
          borderColor: hearthShadowMode ? HEARTH_SHADOW_THEMES[activeGameSlot].border : undefined,
          ...grimPeek.panelStyle,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {hearthShadowMode && onChangeGameSlot && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem', ...grimPeek.contentStyle }}>
            {(['hearth', 'shadow'] as GameSlot[]).map((slot) => {
              const theme = HEARTH_SHADOW_THEMES[slot];
              const isSelected = activeGameSlot === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => onChangeGameSlot(slot)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    padding: '0.38rem 0.6rem',
                    borderRadius: '8px',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: isSelected ? theme.bgStrong : 'rgba(18, 14, 12, 0.72)',
                    border: `1px solid ${isSelected ? theme.accent : 'var(--border-subtle)'}`,
                    color: isSelected ? theme.bright : 'var(--text-secondary)',
                  }}
                >
                  {slot === 'hearth' ? <Sun size={12} /> : <Moon size={12} />}
                  {theme.label} Seat State
                </button>
              );
            })}
          </div>
        )}
        {/* Header: Seat identity, assigned role summary, seat stepper, and close */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', minWidth: 0, ...grimPeek.contentStyle }}>
            {assignedRole ? (
              <RoleIcon role={assignedRole} diameter={42} alignmentOverride={player.alignment} />
            ) : (
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: '999px',
                  border: '1.5px dashed rgba(212, 195, 160, 0.35)',
                  background: 'rgba(212, 195, 160, 0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-muted)',
                  fontSize: '0.9rem',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                ?
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                <h2
                  className="display-title"
                  style={{
                    margin: 0,
                    fontSize: '1.22rem',
                    color: '#f2e6cf',
                    lineHeight: 1.15,
                  }}
                >
                  {displayName}
                </h2>
                <span
                  className="badge"
                  style={{
                    fontSize: '0.68rem',
                    color: '#e6cfa3',
                    background: 'rgba(196, 152, 82, 0.14)',
                    borderColor: 'rgba(196, 152, 82, 0.35)',
                  }}
                >
                  Seat {player.seat + 1}
                </span>
                {player.isEmpty ? (
                  <span
                    className="badge"
                    style={{
                      fontSize: '0.68rem',
                      color: 'var(--accent-brass)',
                      background: 'var(--accent-brass-dim)',
                      borderColor: 'var(--border-brass)',
                    }}
                  >
                    Open Seat
                  </span>
                ) : (
                  <span
                    className="badge"
                    style={{
                      fontSize: '0.68rem',
                      color: player.connected ? '#a5c79b' : '#f2b4ab',
                      background: player.connected ? 'var(--accent-sage-dim)' : 'var(--accent-wax-dim)',
                      borderColor: player.connected ? 'rgba(126,168,116,0.35)' : 'var(--border-wax)',
                    }}
                  >
                    {player.connected ? 'Connected' : 'Disconnected'}
                  </span>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.4rem',
                  marginTop: '0.25rem',
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                }}
              >
                {assignedRole ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <span style={{ fontWeight: 600, color: TEAM_COLORS[assignedRole.team] }}>
                      {assignedRole.name}
                    </span>
                    {onQuickRenameRole && (
                      <button
                        type="button"
                        onClick={() => {
                          if (renamingRoleId === assignedRole.id) {
                            setRenamingRoleId(null);
                          } else {
                            setRenamingRoleId(assignedRole.id);
                            setRenameDraft(roleAliases?.[assignedRole.id] ?? '');
                            setRenameSaveAccount(canSaveAliasesToAccount);
                          }
                        }}
                        title={`Rename ${assignedRole.name}`}
                        aria-label={`Rename ${assignedRole.name}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: 20,
                          height: 20,
                          padding: 0,
                          borderRadius: '4px',
                          border: '1px solid var(--border-subtle)',
                          background:
                            renamingRoleId === assignedRole.id
                              ? 'var(--accent-brass-dim)'
                              : 'rgba(255,255,255,0.04)',
                          color:
                            renamingRoleId === assignedRole.id
                              ? '#f5dfa4'
                              : 'var(--text-muted)',
                          cursor: 'pointer',
                        }}
                      >
                        <Pencil size={11} />
                      </button>
                    )}
                  </span>
                ) : (
                  <span style={{ fontStyle: 'italic', color: 'var(--text-muted)' }}>Unassigned role</span>
                )}
                {(assignedRole || player.alignment) && (
                  <span
                    className="badge"
                    style={{
                      fontSize: '0.66rem',
                      color: effectiveAlignment === 'evil' ? '#f5b0ac' : '#a8d8f8',
                      background:
                        effectiveAlignment === 'evil'
                          ? 'rgba(186, 56, 50, 0.24)'
                          : 'rgba(58, 130, 196, 0.22)',
                      borderColor:
                        effectiveAlignment === 'evil'
                          ? 'rgba(224, 96, 88, 0.5)'
                          : 'rgba(98, 164, 224, 0.45)',
                    }}
                  >
                    {effectiveAlignment === 'evil' ? 'Evil' : 'Good'}
                    {isAlignmentFlipped ? ' (Flipped)' : ''}
                  </span>
                )}
                {perceivedRole && (
                  <span
                    className="badge"
                    style={{
                      fontSize: '0.66rem',
                      color: '#f5dfa4',
                      background: 'rgba(196, 152, 82, 0.2)',
                      borderColor: 'var(--border-brass)',
                    }}
                  >
                    Sees: {perceivedRole.name}
                  </span>
                )}
                {player.isDead && (
                  <span style={{ color: '#f29b96', fontWeight: 600 }}>· Dead</span>
                )}
                {reminderCount > 0 && (
                  <span style={{ color: 'var(--text-muted)' }}>
                    · {reminderCount} reminder{reminderCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
            <GrimPeekButton
              peeking={grimPeek.peeking}
              onPeekChange={grimPeek.setPeeking}
              onMinimize={() => grimPeek.setMinimized(true)}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', ...grimPeek.contentStyle }}>
            {canStepSeats && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '0.3rem 0.42rem' }}
                  onClick={() => stepSeat(-1)}
                  title="Previous seat"
                  aria-label="Previous seat"
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '0.3rem 0.42rem' }}
                  onClick={() => stepSeat(1)}
                  title="Next seat"
                  aria-label="Next seat"
                >
                  <ChevronRight size={15} />
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginLeft: '0.15rem' }}
              onClick={onClose}
              aria-label="Close"
            >
              <X size={16} />
            </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem', flex: 1, minHeight: 0, overflow: 'hidden', ...grimPeek.contentStyle }}>
        {assignedRole && renamingRoleId === assignedRole.id && onQuickRenameRole && (() => {
          const defaultName = defaultRoleNames?.get(assignedRole.id) || assignedRole.name;
          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (renameSaving) return;
                setRenameSaving(true);
                try {
                  await onQuickRenameRole(assignedRole.id, renameDraft.trim(), renameSaveAccount);
                  setRenamingRoleId(null);
                } finally {
                  setRenameSaving(false);
                }
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
                padding: '0.55rem 0.7rem',
                borderRadius: '8px',
                background: 'rgba(196, 152, 82, 0.08)',
                border: '1px solid var(--border-brass)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  value={renameDraft}
                  maxLength={48}
                  autoFocus
                  placeholder={defaultName}
                  aria-label={`Custom name for ${defaultName}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setRenamingRoleId(null);
                    }
                  }}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  style={{
                    flex: '1 1 160px',
                    minWidth: 140,
                    padding: '0.35rem 0.6rem',
                    fontSize: '0.8rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border-subtle)',
                    background: 'rgba(14, 10, 8, 0.85)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={renameSaving}
                  title="Reset to default name"
                  onClick={async () => {
                    if (renameSaving) return;
                    setRenameSaving(true);
                    try {
                      await onQuickRenameRole(assignedRole.id, '', renameSaveAccount);
                      setRenamingRoleId(null);
                    } finally {
                      setRenameSaving(false);
                    }
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                >
                  <RotateCcw size={12} /> Default
                </button>
                <button
                  type="submit"
                  className="btn btn-sm btn-primary"
                  disabled={renameSaving}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                >
                  <Check size={12} /> {renameSaving ? 'Saving...' : 'Save'}
                </button>
              </div>
              {canSaveAliasesToAccount && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontSize: '0.73rem',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                    alignSelf: 'flex-start',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={renameSaveAccount}
                    onChange={(e) => setRenameSaveAccount(e.target.checked)}
                  />
                  <span>Save to my account</span>
                </label>
              )}
            </form>
          );
        })()}
        {/* Always-available Storyteller quick actions bar */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-start',
            gap: '0.32rem',
            padding: '0.45rem 0.55rem',
            borderRadius: '8px',
            background: 'rgba(16, 11, 9, 0.52)',
            border: '1px solid rgba(212, 195, 160, 0.14)',
          }}
        >
          {!player.isEmpty && onWhisperPlayer && (
            <button
              type="button"
              className="btn btn-sm"
              data-testid="st-seat-whisper-btn"
              style={{
                padding: '0.28rem 0.58rem',
                fontSize: '0.74rem',
                borderColor: 'var(--border-brass)',
                background: 'var(--accent-brass-dim)',
                color: '#f3d89c',
              }}
              title={`Open private whisper thread with ${player.name}`}
              onClick={() => {
                onWhisperPlayer(player);
                onClose();
              }}
            >
              <MessageSquare size={12} /> Whisper
            </button>
          )}
          {!player.isEmpty && canInviteToRoom && onInviteToRoom && (
            <button
              type="button"
              className="btn btn-sm"
              style={{
                padding: '0.28rem 0.58rem',
                fontSize: '0.72rem',
                borderColor: invitedToRoom ? 'rgba(126, 168, 116, 0.55)' : 'var(--border-brass)',
                background: invitedToRoom ? 'var(--accent-sage-dim)' : 'var(--accent-brass-dim)',
                color: invitedToRoom ? '#a5c79b' : '#f3d89c',
              }}
              disabled={invitedToRoom}
              onClick={() => {
                onInviteToRoom(player.id);
                setInvitedToRoom(true);
              }}
              title={inviteRoomLabel ? `Invite ${player.name} to ${inviteRoomLabel}` : `Invite ${player.name} to a voice/video room`}
            >
              {invitedToRoom ? <Check size={12} /> : <BellRing size={12} />}
              {invitedToRoom ? 'Invited!' : inviteRoomLabel ? `Invite to ${inviteRoomLabel}` : 'Invite to Room'}
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${player.isDead ? 'btn-danger' : ''}`}
            style={{ padding: '0.28rem 0.5rem', fontSize: '0.74rem' }}
            onClick={() => onToggleDead(player.id)}
          >
            <Skull size={12} /> {player.isDead ? 'Revive' : 'Mark Dead'}
          </button>
          {isNightMaskedDeadChange && (
            <span
              className="badge"
              style={{
                color: '#e6cfa3',
                background: 'var(--accent-brass-dim)',
                borderColor: 'var(--border-brass)',
              }}
              title="This death or revival change is hidden from players until you click Dawn"
            >
              Hidden until Dawn
            </span>
          )}
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: '0.28rem 0.5rem', fontSize: '0.74rem' }}
            onClick={() => onToggleGhostVote(player.id)}
          >
            <Ghost size={12} /> {player.hasGhostVote ? 'Spend Ghost Vote' : 'Restore Vote'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{
              padding: '0.28rem 0.5rem',
              fontSize: '0.74rem',
              borderColor:
                effectiveAlignment === 'evil'
                  ? 'rgba(98, 164, 224, 0.5)'
                  : 'rgba(224, 96, 88, 0.5)',
              color: effectiveAlignment === 'evil' ? '#b8e0fa' : '#f5b8b4',
              background:
                effectiveAlignment === 'evil'
                  ? 'rgba(42, 102, 160, 0.2)'
                  : 'rgba(168, 42, 46, 0.2)',
            }}
            title={`Switch ${displayName}'s secret alignment to ${effectiveAlignment === 'evil' ? 'Good' : 'Evil'}`}
            onClick={handleToggleAlignment}
          >
            <Scale size={12} /> {effectiveAlignment === 'evil' ? 'Change to Good' : 'Change to Evil'}
          </button>
          {(activeMythIds.has('grim_departed_guest') || player.isDeparted) && (
            <button
              type="button"
              className={`btn btn-sm ${player.isDeparted ? 'btn-primary' : ''}`}
              style={{ padding: '0.28rem 0.5rem', fontSize: '0.74rem' }}
              title="Publicly mark this seat as Departed without revealing their role"
              onClick={() => onToggleDeparted(player.id)}
            >
              <DoorOpen size={12} /> {player.isDeparted ? 'Clear Departed' : 'Mark Departed'}
            </button>
          )}
          {(activeMythIds.has('grim_silent_witness') || player.isSilentWitness) && (
            <button
              type="button"
              className={`btn btn-sm ${player.isSilentWitness ? 'btn-primary' : ''}`}
              style={{ padding: '0.28rem 0.5rem', fontSize: '0.74rem' }}
              title="Show a public Silent Witness feather badge on this seat"
              onClick={() => onToggleSilentWitness(player.id)}
            >
              <Feather size={12} /> {player.isSilentWitness ? 'Clear Text-Only' : 'Text-Only'}
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${player.roleRevealed ? 'btn-primary' : ''}`}
            style={{ padding: '0.28rem 0.5rem', fontSize: '0.74rem' }}
            title={
              player.roleRevealed
                ? "Hide this player's role token from the table"
                : "Flip and reveal this player's role token to everyone"
            }
            onClick={() => onToggleRevealSeat(player)}
          >
            {player.roleRevealed ? <EyeOff size={12} /> : <Eye size={12} />}
            {player.roleRevealed ? 'Hide Token' : 'Reveal Token'}
          </button>
          {!player.isEmpty && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '0.28rem 0.5rem', fontSize: '0.74rem' }}
              title="Send a private snapshot of the current Grimoire to this player"
              onClick={() => onSendGrimoirePeek(player.id)}
            >
              <Eye size={12} /> Grimoire Peek
            </button>
          )}
        </div>

        {/* Mode tabs (Nominate default for seated players) */}
        <div
          style={{
            display: 'flex',
            gap: '0.4rem',
            flexWrap: 'wrap',
            borderBottom: '1px solid var(--border-subtle)',
            paddingBottom: '0.55rem',
          }}
        >
          {!player.isEmpty && (
            <button
              type="button"
              className={`btn btn-sm ${tab === 'nominate' ? 'btn-primary' : ''}`}
              onClick={() => setTab('nominate')}
            >
              <Gavel size={13} /> Nominate
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${tab === 'reminders' ? 'btn-primary' : ''}`}
            onClick={() => setTab('reminders')}
          >
            <Bookmark size={13} /> Reminders
            {reminderCount > 0 && (
              <span
                style={{
                  marginLeft: '0.2rem',
                  padding: '0 0.35rem',
                  borderRadius: '999px',
                  background: 'rgba(242, 230, 207, 0.18)',
                  fontSize: '0.7rem',
                }}
              >
                {reminderCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'role' ? 'btn-primary' : ''}`}
            onClick={() => setTab('role')}
          >
            <Sparkles size={13} /> Role
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'seat' ? 'btn-primary' : ''}`}
            onClick={() => setTab('seat')}
          >
            <Settings size={13} /> Seat
          </button>
        </div>

        {/* Scrollable Tab Body */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingRight: '0.15rem' }}>
          {tab === 'nominate' && !player.isEmpty && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '0.75rem',
              }}
            >
              {/* Direction 1: This player nominates someone */}
              <div
                style={{
                  padding: '0.85rem',
                  borderRadius: '9px',
                  background: 'rgba(212, 195, 160, 0.045)',
                  border: '1px solid rgba(212, 195, 160, 0.14)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    <strong style={{ color: '#e6be70' }}>{player.name}</strong> nominates...
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.16rem 0.5rem', fontSize: '0.72rem' }}
                    disabled={seatedAll.length === 0}
                    onClick={() => {
                      onStartNominationPick(player.id, 'nominator');
                      onClose();
                    }}
                  >
                    Click on Circle
                  </button>
                </div>
                <select
                  className="input"
                  style={{ fontSize: '0.82rem', padding: '0.42rem 0.55rem' }}
                  value={validTargetNominee}
                  onChange={(e) => setSeatNomineeDraft(e.target.value)}
                >
                  {seatedAll.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Seat {p.seat + 1}){p.id === player.id ? ' - Self' : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ width: '100%', justifyContent: 'center', padding: '0.45rem' }}
                  disabled={seatedAll.length === 0}
                  onClick={() => {
                    onStartNomination(player.id, validTargetNominee);
                    onClose();
                  }}
                >
                  <Gavel size={13} /> Start Nomination
                </button>
              </div>

              {/* Direction 2: This player is nominated by someone */}
              <div
                style={{
                  padding: '0.85rem',
                  borderRadius: '9px',
                  background: 'rgba(212, 195, 160, 0.045)',
                  border: '1px solid rgba(196, 152, 82, 0.28)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    <strong style={{ color: '#f08a84' }}>{player.name}</strong> nominated by...
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.16rem 0.5rem', fontSize: '0.72rem' }}
                    disabled={seatedAll.length === 0}
                    onClick={() => {
                      onStartNominationPick(player.id, 'nominee');
                      onClose();
                    }}
                  >
                    Click on Circle
                  </button>
                </div>
                <select
                  className="input"
                  style={{ fontSize: '0.82rem', padding: '0.42rem 0.55rem' }}
                  value={validSourceNominator}
                  onChange={(e) => setSeatNominatorDraft(e.target.value)}
                >
                  {seatedAll.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Seat {p.seat + 1}){p.id === player.id ? ' - Self' : ''}
                    </option>
                  ))}
                  <option value="__storyteller__">Storyteller (Special)</option>
                </select>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ width: '100%', justifyContent: 'center', padding: '0.45rem' }}
                  disabled={seatedAll.length === 0}
                  onClick={() => {
                    onStartNomination(
                      validSourceNominator && validSourceNominator !== '__storyteller__'
                        ? validSourceNominator
                        : undefined,
                      player.id
                    );
                    onClose();
                  }}
                >
                  <Gavel size={13} /> Nominate {player.name}
                </button>
              </div>
            </div>
          )}

          {tab === 'reminders' && (
            <ReminderTokenPicker
              activeTokens={player.reminders || []}
              roles={scriptRoles}
              scriptStatuses={scriptStatuses}
              inPlayRoleIds={inPlayRoleIds}
              onAdd={(token) => onAddReminder(player.id, token)}
              onRemove={(reminderId) => onRemoveReminder(player.id, reminderId)}
            />
          )}

          {tab === 'role' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {/* Search, Disguise toggle, and Clear Role row */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                <div style={{ position: 'relative', flex: '1 1 190px' }}>
                  <Search
                    size={13}
                    style={{
                      position: 'absolute',
                      left: '0.55rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    className="input"
                    type="text"
                    value={roleSearch}
                    onChange={(e) => setRoleSearch(e.target.value)}
                    placeholder="Filter roles..."
                    style={{ width: '100%', paddingLeft: '1.85rem', paddingTop: '0.35rem', paddingBottom: '0.35rem', fontSize: '0.8rem' }}
                  />
                </div>
                {assignedRole && (
                  <button
                    type="button"
                    className={`btn btn-sm ${showDisguisePanel ? 'btn-primary' : ''}`}
                    onClick={() => setShowDisguisePicker((v) => !v)}
                  >
                    <Eye size={13} />
                    {perceivedRole ? `Sees: ${perceivedRole.name}` : 'Player Sees (Disguise)'}
                  </button>
                )}
                {assignedRole && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      onAssignRole(player.id, '');
                      setShowDisguisePicker(false);
                    }}
                  >
                    <Eraser size={13} /> Clear Role
                  </button>
                )}
              </div>

              {/* Inline Player Sees (Disguise) Panel */}
              {showDisguisePanel && assignedRole && (
                <div
                  style={{
                    padding: '0.65rem 0.75rem',
                    borderRadius: '8px',
                    background: 'rgba(196, 152, 82, 0.1)',
                    border: '1px solid var(--border-brass)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.76rem', color: '#f5dfa4' }}>
                      <strong>Player Sees (Disguise):</strong>{' '}
                      {perceivedRole ? (
                        <>
                          <strong>{perceivedRole.name}</strong> instead of {assignedRole.name}
                        </>
                      ) : (
                        <>Same as {assignedRole.name}</>
                      )}
                    </span>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '0.16rem 0.5rem', fontSize: '0.7rem' }}
                        onClick={() => onSetPerceivedRole(player.id, '__random__')}
                        title="Pick a random out-of-play disguise role"
                      >
                        <Shuffle size={11} /> Random
                      </button>
                      {perceivedRole && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '0.16rem 0.5rem', fontSize: '0.7rem' }}
                          onClick={() => onSetPerceivedRole(player.id, '')}
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    className="input"
                    type="text"
                    value={disguiseSearch}
                    onChange={(e) => setDisguiseSearch(e.target.value)}
                    placeholder="Filter disguise roles..."
                    style={{ padding: '0.28rem 0.5rem', fontSize: '0.76rem' }}
                  />
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))',
                      gap: '0.35rem',
                      maxHeight: '150px',
                      overflowY: 'auto',
                    }}
                  >
                    {disguiseCandidates.map((cand) => {
                      const active = player.perceivedRoleId === cand.id;
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => onSetPerceivedRole(player.id, cand.id)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            padding: '0.3rem 0.45rem',
                            borderRadius: '6px',
                            textAlign: 'left',
                            background: active ? 'var(--accent-brass-dim)' : 'rgba(20, 14, 11, 0.72)',
                            border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                            cursor: 'pointer',
                          }}
                        >
                          <RoleIcon role={cand} diameter={26} />
                          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#efe5d1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {cand.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Visual Role Token Grid grouped by team (matching RoleGuessModal) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {groupedScriptRoles.map(({ team, roles: teamRoles, isWandererGroup }) => {
                  const isEvil = team === 'accomplice' || team === 'fiend';
                  const isGood = team === 'citizen' || team === 'stranger';
                  const accent = TEAM_COLORS[team];
                  return (
                    <div
                      key={team}
                      style={{
                        borderLeft: `3px solid ${accent}`,
                        paddingLeft: '0.7rem',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '0.72rem',
                          textTransform: 'uppercase',
                          letterSpacing: '0.08em',
                          fontWeight: 700,
                          color: accent,
                          marginBottom: '0.45rem',
                        }}
                      >
                        {isWandererGroup
                          ? 'Wanderers · Drop-In'
                          : `${TEAM_LABELS[team]}s ${isGood ? '· Good' : isEvil ? '· Evil' : ''}`}
                      </div>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
                          gap: '0.45rem',
                        }}
                      >
                        {teamRoles.map((r) => {
                          const active = player.roleId === r.id;
                          const owners = inPlayOwners.get(r.id);
                          const isExternalWanderer =
                            r.team === 'wanderer' && !scriptRoles.some((sr) => sr.id === r.id);
                          return (
                            <RoleTooltip key={r.id} role={r} as="div" style={{ display: 'flex' }}>
                              <button
                                type="button"
                                data-role-id={r.id}
                                onClick={() =>
                                  onAssignRole(
                                    player.id,
                                    r.id,
                                    isExternalWanderer ? r : undefined
                                  )
                                }
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.5rem',
                                  padding: '0.4rem 0.5rem',
                                  borderRadius: '7px',
                                  textAlign: 'left',
                                  width: '100%',
                                  background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                                  border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                                  transition: 'border-color 0.15s ease, background 0.15s ease',
                                  cursor: 'pointer',
                                }}
                              >
                                <RoleIcon role={r} diameter={34} />
                                <span style={{ minWidth: 0, flex: 1 }}>
                                  <span
                                    style={{
                                      display: 'block',
                                      fontSize: '0.8rem',
                                      fontWeight: 600,
                                      color: '#efe5d1',
                                      lineHeight: 1.2,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {r.name}
                                  </span>
                                  {owners && owners.length > 0 && (
                                    <span
                                      style={{
                                        display: 'block',
                                        fontSize: '0.68rem',
                                        color: 'var(--text-muted)',
                                        marginTop: '0.1rem',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      In play: {owners.join(', ')}
                                    </span>
                                  )}
                                </span>
                              </button>
                            </RoleTooltip>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                {groupedScriptRoles.length === 0 && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center', padding: '1rem 0' }}>
                    No roles match "{roleSearch}".
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'seat' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {player.isEmpty ? (
                <div
                  style={{
                    padding: '0.85rem',
                    borderRadius: '9px',
                    background: 'rgba(212, 195, 160, 0.045)',
                    border: '1px solid rgba(212, 195, 160, 0.14)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.7rem',
                  }}
                >
                  <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    The next player who joins will sit here and inherit any role, death shroud, ghost vote, or reminders placed on Seat {player.seat + 1}.
                  </p>
                  <div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      title="Delete this empty seat from the Town Circle"
                      onClick={() => onRemoveSeat(player)}
                    >
                      <Trash2 size={13} /> Remove Seat
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div
                    style={{
                      padding: '0.85rem',
                      borderRadius: '9px',
                      background: 'rgba(212, 195, 160, 0.045)',
                      border: '1px solid rgba(212, 195, 160, 0.14)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.55rem',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: '#e6cfa3',
                      }}
                    >
                      Seating &amp; Table Role
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      {isPrimaryHost && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          title={`Move ${player.name} out of their seat to co-Storytell with you`}
                          onClick={() => onPromoteCoStoryteller(player)}
                        >
                          <Crown size={13} color="#c49852" /> Make Storyteller
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Remove player from this seat while keeping the seat, role, and reminders intact"
                        onClick={() => onVacateSeat(player)}
                      >
                        <UserMinus size={13} /> Vacate Seat (Keep Role)
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: '0.85rem',
                      borderRadius: '9px',
                      background: 'rgba(150, 25, 32, 0.12)',
                      border: '1px solid rgba(204, 59, 67, 0.32)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.55rem',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        color: '#f2b4ab',
                      }}
                    >
                      Remove or Moderation
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Remove both the player and the seat from the Town Circle"
                        onClick={() => onRemoveSeat(player)}
                      >
                        <Trash2 size={13} /> Remove Seat
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        title="Disconnect immediately, block from rejoining, and leave the seat open"
                        onClick={() => onKickBan(player)}
                      >
                        <Ban size={13} /> Kick &amp; Ban (Keep Seat)
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  );
};
