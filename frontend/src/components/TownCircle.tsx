import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Axe, BookOpen, Check, Coffee, Crown, DoorOpen, Eraser, Eye, Feather, Flame, Hand, Headphones, ImageOff, MessageCircle, Moon, Pencil, Plus, Scale, Shield, Sparkles, Sun, Volume2, X } from 'lucide-react';
import type { MediaVideoTrack, ParticipantConnectionQuality, VoiceRoomId } from '../hooks/useMediaRoom';
import { ConnectionQualityBadge } from './ConnectionQualityBadge';
import { getNameplateTheme, getSpeakingColorPalette, getWaxSealPalette } from '../themes';
import { useTokenArtStyle } from '../tokenArt';
import {
  DEFAULT_WHISPER_TRAIL_DISPLAY_MODE,
  DEFAULT_WHISPER_TRAIL_STYLE,
  type WhisperTrailDisplayMode,
  type WhisperTrailStyle,
} from '../whisperTrail';
import { WhisperTrailOverlay } from './WhisperTrailOverlay';
import type { GameSlot, GameState, Player, PointerStyle, ReminderToken, Role } from '../types/game';
import { HEARTH_SHADOW_THEMES, applyRoleAlias } from '../utils/hearthShadow';
import { getInitials } from '../utils/initials';
import { DeadVoteBadge, GravestoneMarker } from './DeadTokenMarkers';
import { COMMON_REMINDER_PRESETS, REMINDER_COLOR_OPTIONS, ReminderArtwork, ReminderTokenBadge } from './ReminderTokenBadge';
import { ReminderTooltip } from './ReminderTooltip';
import { RoleIcon, TEAM_COLORS } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';
import { AvatarImage } from './AvatarImage';
import { VideoTile } from './VideoTile';
import { PLATFORM_WANDERERS } from '../data/platformWanderers';

export interface PlayerGuess {
  roleId?: string;
  alignment?: 'good' | 'evil';
  /** Server-assigned roleId for the local player when a self-override was saved ('' if unassigned). */
  baseRoleId?: string;
}

export interface NominationPickState {
  anchorId: string;
  anchorRole: 'nominator' | 'nominee';
}

type SeatDragTarget =
  | { kind: 'swap'; targetId: string }
  | { kind: 'insert'; gapAfterIdx: number; targetIndex: number };

interface SeatDragState {
  sourceId: string;
  sourceIdx: number;
  clientX: number;
  clientY: number;
  target: SeatDragTarget | null;
}

export interface QuickReminderTemplate {
  label: string;
  color: string;
  iconKey: string;
  roleId?: string;
  isCustom?: boolean;
}

interface Props {
  state: GameState;
  youId: string;
  isStoryteller: boolean;
  isSpectator?: boolean;
  canSeeGrim?: boolean;
  followedPlayerId?: string | null;
  selectedPlayerId: string | null;
  nominationPick?: NominationPickState | null;
  playerGuesses: Record<string, PlayerGuess>;
  playerReminders?: Record<string, ReminderToken[]>;
  quickCustomReminders?: QuickReminderTemplate[];
  onQuickAddReminder?: (targetId: string, token: QuickReminderTemplate) => void;
  onQuickRemoveReminder?: (targetId: string, reminderId: string) => void;
  onQuickEditReminder?: (targetId: string, reminderId: string, nextLabel: string) => void;
  onQuickSetAlignment?: (targetId: string, alignment: 'good' | 'evil' | '') => void;
  onQuickGrimoirePeek?: (targetId: string) => void;
  onSaveQuickCustomReminder?: (tpl: QuickReminderTemplate) => void;
  onRemoveQuickCustomReminder?: (label: string) => void;
  videoTracks?: Record<string, MediaVideoTrack>;
  speakingIds?: Set<string>;
  connectedVoiceIds?: Set<string>;
  connectionQualities?: Record<string, ParticipantConnectionQuality>;
  activeVoiceRoom?: VoiceRoomId;
  pointerStyleOverride?: PointerStyle;
  whisperTrailStyle?: WhisperTrailStyle;
  whisperTrailDisplayMode?: WhisperTrailDisplayMode;
  whisperNeighborIds?: Set<string>;
  eligibleWhisperIds?: Set<string>;
  quickChatBubblesOpen?: boolean;
  onInviteToPrivateChat?: (targetId: string) => void;
  onToggleFollow?: (targetId: string) => void;
  hiddenPortraitIds?: Set<string>;
  onToggleHidePortrait?: (targetId: string) => void;
  showBaseCounts?: boolean;
  onToggleBaseCounts?: () => void;
  activeChatPeerIds?: Set<string>;
  revealClickMode?: boolean;
  onToggleDead?: (targetId: string) => void;
  onToggleGhostVote?: (targetId: string) => void;
  onSelectPlayer: (p: Player) => void;
  onWhisperNeighbor?: (p: Player) => void;
  onRequestJoinVoiceRoom?: (roomId: VoiceRoomId) => void;
  onCancelVoiceJoinRequest?: (requestId: string) => void;
  onDirectJoinVoiceRoom?: (roomId: VoiceRoomId) => void;
  onSwapSeats?: (fromId: string, toId: string) => void;
  onMoveSeat?: (fromId: string, targetIndex: number) => void;
  hearthShadowMode?: boolean;
  activeGameSlot?: GameSlot;
  companionState?: GameState;
  onToggleGameSlot?: (nextSlot: GameSlot) => void;
}

function formatAwayVoiceLabel(roomId: string): string {
  switch (roomId) {
    case 'whisper-1':
      return 'Tavern';
    case 'whisper-2':
      return 'Library';
    case 'whisper-3':
      return 'Courtyard';
    case 'sanctum':
      return 'Sanctum';
    default:
      return 'Private';
  }
}

function describeClockwiseArc(radius: number, startDeg: number, sweepDeg: number): string {
  const clamped = Math.max(0, Math.min(359.9, sweepDeg));
  const startRad = ((startDeg - 90) * Math.PI) / 180;
  const endRad = ((startDeg + clamped - 90) * Math.PI) / 180;
  const x1 = radius * Math.cos(startRad);
  const y1 = radius * Math.sin(startRad);
  const x2 = radius * Math.cos(endRad);
  const y2 = radius * Math.sin(endRad);
  const largeArc = clamped > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export const NominationPointerGraphic: React.FC<{
  style: PointerStyle;
  nomineeAngleDeg: number;
  nominatorAngleDeg?: number;
  isSweeping?: boolean;
  isSweepMode?: boolean;
  sweepStartDeg?: number;
  sweepProgress?: number;
}> = ({
  style,
  nomineeAngleDeg,
  nominatorAngleDeg,
  isSweeping = false,
  isSweepMode = false,
  sweepStartDeg = 0,
  sweepProgress = 0,
}) => {
    const renderPrimaryHand = (opacity = 1) => (
      <>
        {style === 'clock_hand' && (
          <image
            href="/images/pointers/clock_hand.webp"
            x="-34"
            y="-84"
            width="68"
            height="168"
            preserveAspectRatio="xMidYMid meet"
            opacity={opacity}
          />
        )}

        {style === 'axe' && (
          <image
            href="/images/pointers/axe.webp"
            x="-48"
            y="-88"
            width="96"
            height="152"
            preserveAspectRatio="xMidYMid meet"
            opacity={opacity}
          />
        )}

        {style === 'dagger' && (
          <image
            href="/images/pointers/dagger.webp"
            x="-36"
            y="-90"
            width="72"
            height="148"
            preserveAspectRatio="xMidYMid meet"
            opacity={opacity}
          />
        )}
      </>
    );

    const showSweepCopy = (isSweepMode || isSweeping) && sweepProgress < 0.999;
    let sweepCopyOpacity = 0;
    if (showSweepCopy) {
      if (sweepProgress < 0.08) {
        sweepCopyOpacity = Math.max(0.15, (sweepProgress / 0.08) * 0.95);
      } else if (sweepProgress > 0.92) {
        sweepCopyOpacity = Math.max(0, ((1 - sweepProgress) / 0.08) * 0.95);
      } else {
        sweepCopyOpacity = 0.95;
      }
    }
    const sweepAngleDeg = sweepStartDeg + sweepProgress * 360;

    return (
      <svg
        data-testid="nomination-pointer-svg"
        viewBox="-100 -100 200 200"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
          zIndex: 6,
          overflow: 'visible',
          filter: 'drop-shadow(0 4px 10px rgba(0, 0, 0, 0.75))',
        }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="gc-iron" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#464b54" />
            <stop offset="42%" stopColor="#23262b" />
            <stop offset="100%" stopColor="#101215" />
          </linearGradient>
          <linearGradient id="gc-slate" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#585e68" />
            <stop offset="50%" stopColor="#2c2f35" />
            <stop offset="100%" stopColor="#17191c" />
          </linearGradient>
          <linearGradient id="gc-charcoal-haft" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#2f3136" />
            <stop offset="55%" stopColor="#1b1c1f" />
            <stop offset="100%" stopColor="#0f1012" />
          </linearGradient>
          {/* Antique burnished brass for cathedral clock filigree & bevel highlights */}
          <linearGradient id="gc-clock-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f5dfa4" />
            <stop offset="32%" stopColor="#d2a454" />
            <stop offset="70%" stopColor="#8c6326" />
            <stop offset="100%" stopColor="#4d3312" />
          </linearGradient>
          {/* Beveled dark wrought-iron blade (bright left bevel, deep shadow right bevel) */}
          <linearGradient id="gc-clock-metal" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#5c564c" />
            <stop offset="22%" stopColor="#35312d" />
            <stop offset="50%" stopColor="#23201e" />
            <stop offset="82%" stopColor="#141312" />
            <stop offset="100%" stopColor="#0b0a0a" />
          </linearGradient>
          {/* Dimmer patinated metal for secondary nominator hour hand */}
          <linearGradient id="gc-clock-hour-metal" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#47423c" />
            <stop offset="48%" stopColor="#24211f" />
            <stop offset="100%" stopColor="#111010" />
          </linearGradient>
          {/* Specular brass spine highlight running along the center ridge */}
          <linearGradient id="gc-clock-spine" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#8c6529" stopOpacity="0.45" />
            <stop offset="55%" stopColor="#e5c37a" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#fff0c4" stopOpacity="1" />
          </linearGradient>
          {/* Jeweled center pivot cap */}
          <radialGradient id="gc-clock-jewel" cx="35%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#d9544d" />
            <stop offset="45%" stopColor="#851c1d" />
            <stop offset="100%" stopColor="#330809" />
          </radialGradient>
        </defs>

        {/* Subtle engraved horological rosette dial behind the cathedral clock hands */}
        {style === 'clock_hand' && (
          <g opacity="0.52">
            <circle cx="0" cy="0" r="34" fill="none" stroke="url(#gc-clock-brass)" strokeWidth="0.7" strokeDasharray="1.8 2.4" />
            <circle cx="0" cy="0" r="28" fill="none" stroke="rgba(210, 164, 84, 0.45)" strokeWidth="0.6" />
            <circle cx="0" cy="0" r="15.5" fill="rgba(14, 12, 11, 0.42)" stroke="rgba(210, 164, 84, 0.55)" strokeWidth="0.75" />
            {Array.from({ length: 12 }).map((_, i) => {
              const deg = i * 30;
              const isCardinal = i % 3 === 0;
              return (
                <g key={i} transform={`rotate(${deg})`}>
                  <line
                    x1="0"
                    y1={isCardinal ? -33.5 : -32}
                    x2="0"
                    y2={isCardinal ? -27.5 : -28.8}
                    stroke="url(#gc-clock-brass)"
                    strokeWidth={isCardinal ? '1.15' : '0.65'}
                    strokeLinecap="round"
                  />
                  {isCardinal && (
                    <polygon
                      points="0,-24.8 1.5,-22.5 0,-20.2 -1.5,-22.5"
                      fill="rgba(229, 195, 122, 0.65)"
                    />
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* Secondary shorter pointer aimed at the nominator (hour hand, flanged mace, or parrying dagger) */}
        {nominatorAngleDeg !== undefined && (
          <g
            data-pointer-hand="nominator"
            style={{
              transform: `rotate(${nominatorAngleDeg}deg)`,
              transformOrigin: '0px 0px',
              transition: 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {style === 'clock_hand' && (
              <image
                href="/images/pointers/clock_hand.webp"
                x="-24"
                y="-56"
                width="48"
                height="112"
                preserveAspectRatio="xMidYMid meet"
                opacity="0.78"
              />
            )}

            {style === 'axe' && (
              <image
                href="/images/pointers/mace.webp"
                x="-24"
                y="-66"
                width="48"
                height="112"
                preserveAspectRatio="xMidYMid meet"
                opacity="0.92"
              />
            )}

            {style === 'dagger' && (
              <image
                href="/images/pointers/parrying_dagger.webp"
                x="-26"
                y="-66"
                width="52"
                height="108"
                preserveAspectRatio="xMidYMid meet"
                opacity="0.9"
              />
            )}
          </g>
        )}

        {/* Swept progress arc trail showing seats already passed during the timed vote */}
        {sweepProgress > 0.002 && (
          <g opacity="0.88">
            {sweepProgress >= 0.998 ? (
              <circle
                cx="0"
                cy="0"
                r="62"
                fill="none"
                stroke="rgba(217, 76, 70, 0.55)"
                strokeWidth="3.2"
              />
            ) : (
              <path
                d={describeClockwiseArc(62, sweepStartDeg, sweepProgress * 360)}
                fill="none"
                stroke="rgba(217, 76, 70, 0.65)"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            )}
          </g>
        )}

        {/* Primary pointer anchored on the nominated seat */}
        <g
          data-pointer-hand="nominee"
          style={{
            transform: `rotate(${nomineeAngleDeg}deg)`,
            transformOrigin: '0px 0px',
            transition: 'transform 0.6s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {renderPrimaryHand(showSweepCopy ? 0.72 : 1)}
        </g>

        {/* Spinning copy of the nominee pointer: fades in, sweeps 360 deg, then merges back at the end */}
        {showSweepCopy && (
          <g
            data-pointer-hand="sweep"
            data-sweep-progress={sweepProgress.toFixed(3)}
            style={{
              transform: `rotate(${sweepAngleDeg}deg)`,
              transformOrigin: '0px 0px',
              opacity: sweepCopyOpacity,
              transition: isSweeping ? 'none' : 'opacity 0.2s ease',
              filter: 'drop-shadow(0 0 6px rgba(240, 196, 112, 0.72))',
            }}
          >
            {renderPrimaryHand(1)}
          </g>
        )}

        {/* Center pivot boss: layered jeweled watchmaker's cap for clock_hand, forged iron for weapons */}
        {style === 'clock_hand' ? (
          <g>
            <circle cx="0" cy="0" r="9.4" fill="#181513" stroke="url(#gc-clock-brass)" strokeWidth="1.75" />
            <circle cx="0" cy="0" r="6.8" fill="none" stroke="rgba(245, 223, 164, 0.45)" strokeWidth="0.7" strokeDasharray="1.6 1.6" />
            <circle cx="0" cy="0" r="5" fill="url(#gc-clock-jewel)" stroke="url(#gc-clock-brass)" strokeWidth="1.1" />
            <circle cx="-1.3" cy="-1.3" r="1.2" fill="#fff0dc" opacity="0.75" />
          </g>
        ) : (
          <>
            <circle cx="0" cy="0" r="7.5" fill="#1c1e22" stroke="#626770" strokeWidth="1.4" />
            <circle cx="0" cy="0" r="2.8" fill="#4e535c" />
          </>
        )}
      </svg>
    );
  };

/**
 * Computes pure inward radial stack offsets (inward distance `d` from token center,
 * `t = 0`) so reminder tokens shingle radially inward along a single clean line
 * toward the center of the Town Circle. Gently tightens overlap for 4+ token stacks
 * so tall stacks stay clear of the center title.
 */
function computeReminderClusterOffsets(
  total: number,
  tokenRadius: number,
  discSize: number,
  _playerCount: number,
  extraRadialOffset = 0
): Array<{ d: number; t: number }> {
  if (total <= 0) return [];
  // Base 60% overlap (40% peek), tightening up to 74% overlap (26% peek) on 4-7+ stacks
  const baseOverlap = 0.6;
  const extraOverlap = total > 3 ? Math.min(0.14, (total - 3) * 0.035) : 0;
  const stepR = Math.max(11, discSize * (1 - (baseOverlap + extraOverlap)));
  const d0 = tokenRadius + discSize * 0.52 + 6 + extraRadialOffset;

  const pts: Array<{ d: number; t: number }> = [];
  for (let i = 0; i < total; i++) {
    pts.push({ d: d0 + i * stepR, t: 0 });
  }
  return pts;
}

const STANDARD_BASE_COUNTS: Record<number, { citizen: number; stranger: number; accomplice: number; fiend: number }> = {
  5: { citizen: 3, stranger: 0, accomplice: 1, fiend: 1 },
  6: { citizen: 3, stranger: 1, accomplice: 1, fiend: 1 },
  7: { citizen: 5, stranger: 0, accomplice: 1, fiend: 1 },
  8: { citizen: 5, stranger: 1, accomplice: 1, fiend: 1 },
  9: { citizen: 5, stranger: 2, accomplice: 1, fiend: 1 },
  10: { citizen: 7, stranger: 0, accomplice: 2, fiend: 1 },
  11: { citizen: 7, stranger: 1, accomplice: 2, fiend: 1 },
  12: { citizen: 7, stranger: 2, accomplice: 2, fiend: 1 },
  13: { citizen: 9, stranger: 0, accomplice: 3, fiend: 1 },
  14: { citizen: 9, stranger: 1, accomplice: 3, fiend: 1 },
  15: { citizen: 9, stranger: 2, accomplice: 3, fiend: 1 },
};

/** Bright, high-contrast team colors for the dark T-key counts summary pill. */
const BASE_COUNT_TEAM_COLORS = {
  citizen: '#7ec2ff',
  stranger: '#6fe3d5',
  accomplice: '#f7a066',
  fiend: '#ff7880',
  wanderer: '#ccaef0',
} as const;

function computeBaseTeamCounts(
  players: Player[],
  roleMap: Map<string, Role>,
  distributions?: Record<string, Record<string, number>>
) {
  const occupied = players.filter((p) => !p.isEmpty);
  let wanderers = 0;
  for (const p of occupied) {
    const r = p.roleId ? roleMap.get(p.roleId) : undefined;
    if (r?.team === 'wanderer') wanderers += 1;
  }
  const basePlayers = occupied.length - wanderers;
  if (basePlayers < 5) return null;
  const clamped = Math.min(15, basePlayers);
  const custom = distributions?.[String(basePlayers)] || distributions?.[String(clamped)];
  if (custom) {
    return {
      citizen: custom.citizen ?? 0,
      stranger: custom.stranger ?? 0,
      accomplice: custom.accomplice ?? 0,
      fiend: custom.fiend ?? 0,
      wanderer: wanderers,
    };
  }
  const std = STANDARD_BASE_COUNTS[clamped];
  return std ? { ...std, wanderer: wanderers } : null;
}

export const TownCircle: React.FC<Props> = ({
  state,
  youId,
  isStoryteller,
  isSpectator = false,
  canSeeGrim,
  followedPlayerId = null,
  selectedPlayerId,
  nominationPick = null,
  playerGuesses,
  playerReminders,
  quickCustomReminders = [],
  onQuickAddReminder,
  onQuickRemoveReminder,
  onQuickEditReminder,
  onQuickSetAlignment,
  onQuickGrimoirePeek,
  onSaveQuickCustomReminder,
  onRemoveQuickCustomReminder,
  videoTracks,
  speakingIds,
  connectedVoiceIds,
  connectionQualities,
  activeVoiceRoom,
  pointerStyleOverride,
  whisperTrailStyle = DEFAULT_WHISPER_TRAIL_STYLE,
  whisperTrailDisplayMode = DEFAULT_WHISPER_TRAIL_DISPLAY_MODE,
  whisperNeighborIds,
  eligibleWhisperIds,
  quickChatBubblesOpen = false,
  onInviteToPrivateChat,
  onToggleFollow,
  hiddenPortraitIds: hiddenPortraitIdsProp,
  onToggleHidePortrait: onToggleHidePortraitProp,
  showBaseCounts = false,
  onToggleBaseCounts,
  activeChatPeerIds,
  revealClickMode = false,
  onToggleDead,
  onToggleGhostVote,
  onSelectPlayer,
  onWhisperNeighbor,
  onRequestJoinVoiceRoom,
  onCancelVoiceJoinRequest,
  onDirectJoinVoiceRoom,
  onSwapSeats,
  onMoveSeat,
  hearthShadowMode = false,
  activeGameSlot = 'hearth',
  companionState,
  onToggleGameSlot,
}) => {
  const roleMap = new Map<string, Role>();
  for (const r of PLATFORM_WANDERERS) roleMap.set(r.id, applyRoleAlias(r, state.roleAliases));
  for (const r of state.customWanderers || []) roleMap.set(r.id, applyRoleAlias(r, state.roleAliases));
  for (const r of state.script.roles) roleMap.set(r.id, applyRoleAlias(r, state.roleAliases));
  const players = state.players;
  const count = players.length;

  const tokenArtStyle = useTokenArtStyle();
  const circleRef = useRef<HTMLDivElement | null>(null);
  const [circleSize, setCircleSize] = useState<number>(680);
  const [dragState, setDragState] = useState<SeatDragState | null>(null);
  const [localHiddenPortraitIds, setLocalHiddenPortraitIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(`wt_hidden_portraits_${state.code.toUpperCase()}`);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? new Set(parsed.filter((x): x is string => typeof x === 'string')) : new Set();
    } catch {
      return new Set();
    }
  });
  const hiddenPortraitIds = hiddenPortraitIdsProp ?? localHiddenPortraitIds;
  const toggleHidePortrait = (playerId: string) => {
    if (onToggleHidePortraitProp) {
      onToggleHidePortraitProp(playerId);
      return;
    }
    setLocalHiddenPortraitIds((prev) => {
      const next = new Set(prev);
      if (next.has(playerId)) next.delete(playerId);
      else next.add(playerId);
      try {
        localStorage.setItem(
          `wt_hidden_portraits_${state.code.toUpperCase()}`,
          JSON.stringify(Array.from(next))
        );
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [hoveredReminderSeatId, setHoveredReminderSeatId] = useState<string | null>(null);
  const [openReminderFanSeatId, setOpenReminderFanSeatId] = useState<string | null>(null);
  const [reminderFanCategory, setReminderFanCategory] = useState<string | null>(null);
  const fanOrbitRadiusRef = useRef<number>(120);
  const reminderLeaveTimerRef = useRef<number | null>(null);
  const reminderDwellTimerRef = useRef<number | null>(null);
  const cancelReminderLeaveTimer = () => {
    if (reminderLeaveTimerRef.current !== null) {
      window.clearTimeout(reminderLeaveTimerRef.current);
      reminderLeaveTimerRef.current = null;
    }
  };
  const cancelReminderDwellTimer = () => {
    if (reminderDwellTimerRef.current !== null) {
      window.clearTimeout(reminderDwellTimerRef.current);
      reminderDwellTimerRef.current = null;
    }
  };
  const scheduleReminderDwell = (seatId: string) => {
    cancelReminderDwellTimer();
    reminderDwellTimerRef.current = window.setTimeout(() => {
      cancelReminderLeaveTimer();
      setHoveredReminderSeatId(seatId);
      reminderDwellTimerRef.current = null;
    }, 220);
  };
  const scheduleReminderLeave = (seatId: string) => {
    cancelReminderDwellTimer();
    cancelReminderLeaveTimer();
    reminderLeaveTimerRef.current = window.setTimeout(() => {
      setHoveredReminderSeatId((prev) => (prev === seatId ? null : prev));
      setOpenReminderFanSeatId((prev) => (prev === seatId ? null : prev));
      reminderLeaveTimerRef.current = null;
    }, 240);
  };
  useEffect(() => () => {
    cancelReminderLeaveTimer();
    cancelReminderDwellTimer();
  }, []);

  useEffect(() => {
    setReminderFanCategory(null);
  }, [openReminderFanSeatId]);

  // Dismiss the radial reminder fan automatically when the pointer pulls outside its orbit,
  // or when pressing Escape / clicking outside. Keep it rock-solid while inside the orbit.
  useEffect(() => {
    if (!openReminderFanSeatId) return;
    const dismissFan = () => {
      cancelReminderLeaveTimer();
      setOpenReminderFanSeatId(null);
      setHoveredReminderSeatId(null);
      setReminderFanCategory(null);
    };
    const handlePointerMove = (e: PointerEvent) => {
      const root = circleRef.current;
      if (!root) return;
      const ghostEl = root.querySelector('[data-testid="ghost-reminder-add"]') as HTMLElement | null;
      if (!ghostEl) return;
      const rect = ghostEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dist = Math.hypot(e.clientX - cx, e.clientY - cy);
      const orbitLimit = fanOrbitRadiusRef.current + 58;
      if (dist <= orbitLimit) {
        cancelReminderLeaveTimer();
        return;
      }
      // Still allow hovering the parent seat token itself
      const seatIdxAttr = ghostEl.getAttribute('data-seat-index');
      if (seatIdxAttr !== null) {
        const seatTokenEl = root.querySelector(
          `[data-testid="role-token"][data-seat-index="${seatIdxAttr}"]`
        ) as HTMLElement | null;
        if (seatTokenEl) {
          const sr = seatTokenEl.getBoundingClientRect();
          const pad = 14;
          if (
            e.clientX >= sr.left - pad &&
            e.clientX <= sr.right + pad &&
            e.clientY >= sr.top - pad &&
            e.clientY <= sr.bottom + pad
          ) {
            cancelReminderLeaveTimer();
            return;
          }
        }
      }
      dismissFan();
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-testid="reminder-fan"]') ||
        target?.closest('[data-testid="ghost-reminder-add"]')
      ) {
        return;
      }
      dismissFan();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (reminderFanCategory) {
          setReminderFanCategory(null);
        } else {
          dismissFan();
        }
      }
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openReminderFanSeatId, reminderFanCategory]);
  const [reminderModalState, setReminderModalState] = useState<
    | { mode: 'create'; seatId: string; draft: string; color: string; roleId: string }
    | { mode: 'edit'; seatId: string; reminderId: string; draft: string }
    | null
  >(null);
  const canQuickEditReminders = Boolean(onQuickAddReminder && !isSpectator);

  // Build count-aware quick-add reminder pool grouped by role team
  // (citizen -> stranger -> accomplice -> fiend -> wanderer -> myth -> presets -> custom last).
  const quickReminderPool = useMemo(() => {
    type ReminderCategory = 'citizen' | 'stranger' | 'accomplice' | 'fiend' | 'wanderer' | 'myth' | 'common';
    interface PoolEntry {
      key: string;
      label: string;
      color: string;
      iconKey: string;
      roleId?: string;
      roleName?: string;
      category: ReminderCategory;
      teamOrder: number;
      maxCopies: number; // 0 = unlimited (custom / generic)
      isCustom?: boolean;
    }
    const TEAM_SORT_ORDER: Record<string, number> = {
      citizen: 0,
      stranger: 1,
      accomplice: 2,
      fiend: 3,
      wanderer: 4,
      myth: 5,
    };
    const toCategory = (team?: string): ReminderCategory => {
      if (
        team === 'citizen' ||
        team === 'stranger' ||
        team === 'accomplice' ||
        team === 'fiend' ||
        team === 'wanderer' ||
        team === 'myth'
      ) {
        return team;
      }
      return 'common';
    };
    const entries: PoolEntry[] = [];
    const byKey = new Map<string, PoolEntry>();

    if (isStoryteller) {
      for (const p of players) {
        if (p.isEmpty || !p.roleId) continue;
        const role = roleMap.get(p.roleId);
        if (!role || !role.reminders || role.reminders.length === 0) continue;
        const color = TEAM_COLORS[role.team] || '#c49852';
        const teamOrder = TEAM_SORT_ORDER[role.team] ?? 6;
        for (const rawLabel of role.reminders) {
          const label = rawLabel.trim();
          if (!label) continue;
          const k = `role:${role.id}:${label.toLowerCase()}`;
          const existing = byKey.get(k);
          if (existing) {
            existing.maxCopies += 1;
          } else {
            const entry: PoolEntry = {
              key: k,
              label,
              color,
              iconKey: role.iconKey || 'bookmark',
              roleId: role.id,
              roleName: role.name,
              category: toCategory(role.team),
              teamOrder,
              maxCopies: 1,
            };
            byKey.set(k, entry);
            entries.push(entry);
          }
        }
      }
      // Include Common presets when few role reminders exist OR when the pool is large enough
      // for the Category Pre-Dial so the "Common" dial node is always populated.
      if (entries.length < 2 || entries.length > 10) {
        const presetSlice = entries.length > 10 ? COMMON_REMINDER_PRESETS : COMMON_REMINDER_PRESETS.slice(0, 4);
        const existingLabels = new Set(entries.map((e) => e.label.toLowerCase()));
        for (const preset of presetSlice) {
          const lower = preset.label.toLowerCase();
          const k = `preset:${lower}`;
          if (!byKey.has(k) && (entries.length > 10 || !existingLabels.has(lower))) {
            const matchedRole =
              entries.length <= 10
                ? state.script.roles.find(
                    (r) =>
                      r.name.toLowerCase() === lower ||
                      (r.reminders || []).some((rm) => rm.trim().toLowerCase() === lower)
                  )
                : undefined;
            const entry: PoolEntry = {
              key: k,
              label: preset.label,
              color: matchedRole ? TEAM_COLORS[matchedRole.team] || preset.color : preset.color,
              iconKey: matchedRole?.iconKey || preset.iconKey,
              roleId: matchedRole?.id,
              roleName: matchedRole?.name,
              category: 'common',
              teamOrder: 7,
              maxCopies: 0,
            };
            byKey.set(k, entry);
            existingLabels.add(lower);
            entries.push(entry);
          }
        }
      }
    } else if (!isSpectator) {
      // Players do not know which roles are in play, so include reminders from ALL roles on the script
      // (plus any active/revealed Wanderers) with their associated role name, grouped by team.
      const scriptRolePool: Role[] = [...state.script.roles];
      const seenRoleIds = new Set(scriptRolePool.map((r) => r.id));
      for (const p of players) {
        if (p.isEmpty || !p.roleId || seenRoleIds.has(p.roleId)) continue;
        const r = roleMap.get(p.roleId);
        if (r && r.team === 'wanderer') {
          scriptRolePool.push(r);
          seenRoleIds.add(r.id);
        }
      }
      for (const role of scriptRolePool) {
        if (!role.reminders || role.reminders.length === 0) continue;
        const color = TEAM_COLORS[role.team] || '#c49852';
        const teamOrder = TEAM_SORT_ORDER[role.team] ?? 6;
        for (const rawLabel of role.reminders) {
          const label = rawLabel.trim();
          if (!label) continue;
          const k = `role:${role.id}:${label.toLowerCase()}`;
          const existing = byKey.get(k);
          if (existing) {
            existing.maxCopies += 1;
          } else {
            const entry: PoolEntry = {
              key: k,
              label,
              color,
              iconKey: role.iconKey || 'bookmark',
              roleId: role.id,
              roleName: role.name,
              category: toCategory(role.team),
              teamOrder,
              maxCopies: 1,
            };
            byKey.set(k, entry);
            entries.push(entry);
          }
        }
      }
      if (entries.length < 2 || entries.length > 10) {
        const presetSlice = entries.length > 10 ? COMMON_REMINDER_PRESETS : COMMON_REMINDER_PRESETS.slice(0, 5);
        const existingLabels = new Set(entries.map((e) => e.label.toLowerCase()));
        for (const preset of presetSlice) {
          const lower = preset.label.toLowerCase();
          const k = `preset:${lower}`;
          if (!byKey.has(k) && (entries.length > 10 || !existingLabels.has(lower))) {
            const matchedRole =
              entries.length <= 10
                ? state.script.roles.find(
                    (r) =>
                      r.name.toLowerCase() === lower ||
                      (r.reminders || []).some((rm) => rm.trim().toLowerCase() === lower)
                  )
                : undefined;
            const entry: PoolEntry = {
              key: k,
              label: preset.label,
              color: matchedRole ? TEAM_COLORS[matchedRole.team] || preset.color : preset.color,
              iconKey: matchedRole?.iconKey || preset.iconKey,
              roleId: matchedRole?.id,
              roleName: matchedRole?.name,
              category: 'common',
              teamOrder: 7,
              maxCopies: 0,
            };
            byKey.set(k, entry);
            existingLabels.add(lower);
            entries.push(entry);
          }
        }
      }
    }

    // Sort role reminders by role team first, keeping presets after roles and custom reminders always last.
    entries.sort((a, b) => a.teamOrder - b.teamOrder);

    const customEntries: PoolEntry[] = [];
    for (const custom of quickCustomReminders) {
      const label = custom.label.trim();
      if (!label) continue;
      const linkedRole = custom.roleId ? roleMap.get(custom.roleId) : undefined;
      const k = `custom:${custom.roleId || ''}:${label.toLowerCase()}`;
      if (!byKey.has(k)) {
        const entry: PoolEntry = {
          key: k,
          label,
          color: custom.color || (linkedRole ? TEAM_COLORS[linkedRole.team] : '#b88428'),
          iconKey: custom.iconKey || linkedRole?.iconKey || 'feather',
          roleId: custom.roleId || undefined,
          roleName: linkedRole ? linkedRole.name : 'Custom',
          category: 'common',
          teamOrder: 8,
          maxCopies: 0,
          isCustom: true,
        };
        byKey.set(k, entry);
        customEntries.push(entry);
      }
    }
    return [...entries, ...customEntries];
  }, [isStoryteller, isSpectator, players, state.script.roles, state.customWanderers, quickCustomReminders]);

  const findReminderHolders = (roleId: string | undefined, label: string) => {
    if (!roleId) return [];
    const targetLower = label.trim().toLowerCase();
    const out: { seatId: string; seatName: string; remId: string }[] = [];
    for (const pl of players) {
      const list = isStoryteller ? pl.reminders || [] : playerReminders?.[pl.id] || [];
      for (const rem of list) {
        if (rem.roleId === roleId && rem.label.trim().toLowerCase() === targetLower) {
          out.push({ seatId: pl.id, seatName: pl.name, remId: rem.id });
        }
      }
    }
    return out;
  };
  const pendingDragRef = useRef<{
    sourceId: string;
    sourceIdx: number;
    startX: number;
    startY: number;
    pointerId: number;
    active: boolean;
  } | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const latestDragTargetRef = useRef<SeatDragTarget | null>(null);

  useEffect(() => {
    const el = circleRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setCircleSize(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit cleanly inside the viewport height without scrolling, reserving room for the always-visible bottom control bar.
  // Because reminder tokens now cluster inward into the circle, player pods can sit closer and larger while scaling with screen size.
  const maxSize = count <= 6 ? 1840 : count <= 10 ? 1920 : count <= 14 ? 2000 : 2080;
  const scale = Math.max(0.76, Math.min(2.85, circleSize / 680));
  const tokenOrbitPct = count <= 8 ? 26.5 : count <= 12 ? 29 : count <= 15 ? 31 : 32.5;
  const podOrbitPct = count <= 8 ? 44.5 : count <= 12 ? 46 : count <= 15 ? 47.5 : 48.5;

  // Pure circular video medallions with internal name bar: zero external box corners,
  // so adjacent pods pack cleanly right up to chord distance with maximum video diameter.
  const podOrbitRadius = circleSize * (podOrbitPct / 100);
  const tokenOrbitRadius = circleSize * (tokenOrbitPct / 100);
  const adjacentChord = count > 1 ? 2 * podOrbitRadius * Math.sin(Math.PI / count) : circleSize;
  const tokenAdjacentChord = count > 1 ? 2 * tokenOrbitRadius * Math.sin(Math.PI / count) : circleSize;
  const radialGap = podOrbitRadius - tokenOrbitRadius;

  // Size character tokens as large as the ring allows while keeping just a few pixels (~4px)
  // between adjacent painted token rims (never touching).
  const targetTokenDiameter = Math.round(
    (count <= 8 ? 128 : count <= 12 ? 112 : count <= 15 ? 98 : 80) * scale
  );
  const maxTokenByChord = Math.max(40, Math.floor(tokenAdjacentChord - 4));
  const tokenDiameter = Math.min(targetTokenDiameter, maxTokenByChord);
  const ringMidPct = (tokenOrbitPct + podOrbitPct) / 2;

  const maxByChord = Math.floor(adjacentChord - 6);
  const maxByRadial = Math.floor((radialGap - tokenDiameter / 2 - 6) * 2);
  const maxPortraitFit = Math.max(44, Math.floor(Math.min(maxByChord, maxByRadial)));

  const targetAvatarSize = Math.round((count <= 8 ? 144 : count <= 12 ? 128 : count <= 15 ? 124 : 104) * scale);
  const avatarSize = Math.min(targetAvatarSize, maxPortraitFit);
  const videoDiameter = avatarSize;

  const activeNomination = state.nomination?.active ? state.nomination : null;
  const nomineeIdx = activeNomination
    ? players.findIndex((p) => p.id === activeNomination.nomineeId)
    : -1;
  const nominatorIdx = activeNomination
    ? players.findIndex((p) => p.id === activeNomination.nominatorId)
    : -1;
  const showPointer = Boolean(activeNomination && nomineeIdx >= 0);

  // Pivot sits at true geometric center (50%, 50%) of the Town Circle so every pointer aligns radially.
  const angleFromCenter = (seatIdx: number) => (seatIdx / Math.max(count, 1)) * 360;
  const lastAnglesRef = useRef<{ nominee: number; nominator?: number }>({ nominee: 0 });
  if (showPointer) {
    lastAnglesRef.current = {
      nominee: angleFromCenter(nomineeIdx),
      nominator: nominatorIdx >= 0 ? angleFromCenter(nominatorIdx) : undefined,
    };
  }
  const nomineeAngleDeg = lastAnglesRef.current.nominee;
  const nominatorAngleDeg = lastAnglesRef.current.nominator;
  const pointerStyle: PointerStyle = pointerStyleOverride || state.pointerStyle || 'clock_hand';

  // Smooth 60fps sweep progress synced to server-reported voteElapsedMs (immune to client/server clock skew).
  const voteStatus = activeNomination?.voteStatus || (activeNomination?.locked ? 'locked' : 'ready');
  const voteTotalMs = activeNomination?.voteTotalMs || 0;
  const serverElapsedMs = activeNomination?.voteElapsedMs || 0;
  const countedSeats = activeNomination?.countedSeats || 0;
  const isSweepMode =
    !!activeNomination &&
    (voteStatus === 'running' || voteStatus === 'paused' || (voteStatus === 'locked' && countedSeats > 0));

  const syncRef = useRef<{ elapsedMs: number; syncedAt: number }>({
    elapsedMs: serverElapsedMs,
    syncedAt: typeof performance !== 'undefined' ? performance.now() : 0,
  });
  const [liveProgress, setLiveProgress] = useState<number>(0);

  useEffect(() => {
    syncRef.current = {
      elapsedMs: serverElapsedMs,
      syncedAt: performance.now(),
    };
    if (!activeNomination || !isSweepMode || voteTotalMs <= 0) {
      setLiveProgress(0);
      return;
    }
    if (voteStatus === 'locked') {
      setLiveProgress(1);
      return;
    }
    if (voteStatus === 'paused') {
      setLiveProgress(Math.max(0, Math.min(1, serverElapsedMs / voteTotalMs)));
      return;
    }
    let rafId = 0;
    const tick = () => {
      const now = performance.now();
      const elapsed = Math.min(voteTotalMs, syncRef.current.elapsedMs + (now - syncRef.current.syncedAt));
      setLiveProgress(Math.max(0, Math.min(1, elapsed / voteTotalMs)));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [activeNomination?.nomineeId, voteStatus, voteTotalMs, serverElapsedMs, countedSeats, isSweepMode]);

  const sweepProgress = isSweepMode ? liveProgress : 0;
  const tokenInnerEdgePct = tokenOrbitPct - (tokenDiameter / (2 * Math.max(circleSize, 1))) * 100;
  // Size the pointer stage so the longest tip (y=-90 in -100..100 SVG) clears the inner edge of role tokens.
  const pointerStagePct = Math.max(20, Math.min(48, ((tokenInnerEdgePct - 3.6) * 2) / 0.9));
  const nextSeatIdx =
    voteStatus === 'running' && nomineeIdx >= 0 && count > 0 && countedSeats < count
      ? (nomineeIdx + countedSeats + 1) % count
      : -1;

  const isSweepActive = !!activeNomination && (voteStatus === 'running' || voteStatus === 'paused');
  const canDragSeats = Boolean(
    isStoryteller && (onSwapSeats || onMoveSeat) && !nominationPick && !isSweepActive && count > 1
  );

  const dragContextRef = useRef({
    players,
    count,
    podOrbitPct,
    tokenOrbitPct,
    avatarSize,
    tokenDiameter,
    onSwapSeats,
    onMoveSeat,
  });
  dragContextRef.current = {
    players,
    count,
    podOrbitPct,
    tokenOrbitPct,
    avatarSize,
    tokenDiameter,
    onSwapSeats,
    onMoveSeat,
  };

  useEffect(() => {
    if (!canDragSeats) {
      pendingDragRef.current = null;
      latestDragTargetRef.current = null;
      setDragState(null);
      return;
    }

    const computeTarget = (clientX: number, clientY: number, sourceIdx: number): SeatDragTarget | null => {
      const el = circleRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      const ctx = dragContextRef.current;
      if (ctx.count < 2) return null;

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = rect.width / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const distFromCenter = Math.hypot(dx, dy);

      if (distFromCenter < radius * 0.14 || distFromCenter > radius * 1.48) {
        return null;
      }

      // 1. Check direct hit on another seat's pod or token -> Swap seats
      if (ctx.onSwapSeats) {
        const podOrbitPx = rect.width * (ctx.podOrbitPct / 100);
        const tokenOrbitPx = rect.width * (ctx.tokenOrbitPct / 100);
        const chordPx = 2 * podOrbitPx * Math.sin(Math.PI / ctx.count);
        const podHitRadius = Math.min(Math.max(ctx.avatarSize * 0.48, 22), chordPx * 0.32);
        const tokenHitRadius = Math.min(Math.max(ctx.tokenDiameter * 0.46, 18), chordPx * 0.28);

        let bestIdx = -1;
        let bestDist = Infinity;
        for (let i = 0; i < ctx.count; i++) {
          if (i === sourceIdx) continue;
          const angle = (i / ctx.count) * Math.PI * 2 - Math.PI / 2;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          const dPod = Math.hypot(clientX - (cx + cos * podOrbitPx), clientY - (cy + sin * podOrbitPx));
          const dTok = Math.hypot(clientX - (cx + cos * tokenOrbitPx), clientY - (cy + sin * tokenOrbitPx));
          if (dPod <= podHitRadius && dPod < bestDist) {
            bestDist = dPod;
            bestIdx = i;
          }
          if (dTok <= tokenHitRadius && dTok < bestDist) {
            bestDist = dTok;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0 && ctx.players[bestIdx]) {
          return { kind: 'swap', targetId: ctx.players[bestIdx].id };
        }
      }

      // 2. Otherwise, check gap between two adjacent seats -> Insert / reshuffle
      if (ctx.onMoveSeat) {
        const step = (Math.PI * 2) / ctx.count;
        const rawAngle = Math.atan2(dy, dx) + Math.PI / 2;
        const normAngle = ((rawAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const gapAfterIdx = Math.floor(normAngle / step) % ctx.count;

        if (gapAfterIdx === sourceIdx || (gapAfterIdx + 1) % ctx.count === sourceIdx) {
          return null;
        }
        const rawInsert = gapAfterIdx + 1;
        const targetIndex = sourceIdx < rawInsert ? rawInsert - 1 : rawInsert;
        return { kind: 'insert', gapAfterIdx, targetIndex };
      }

      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (!pending || e.pointerId !== pending.pointerId) return;
      if (!pending.active) {
        if (Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY) < 6) {
          return;
        }
        pending.active = true;
        suppressClickRef.current = true;
      }
      e.preventDefault();
      const target = computeTarget(e.clientX, e.clientY, pending.sourceIdx);
      latestDragTargetRef.current = target;
      setDragState({
        sourceId: pending.sourceId,
        sourceIdx: pending.sourceIdx,
        clientX: e.clientX,
        clientY: e.clientY,
        target,
      });
    };

    const finishDrag = (e: PointerEvent, commit: boolean) => {
      const pending = pendingDragRef.current;
      if (!pending || e.pointerId !== pending.pointerId) return;
      pendingDragRef.current = null;
      const target = latestDragTargetRef.current;
      latestDragTargetRef.current = null;
      setDragState(null);

      if (pending.active) {
        if (commit && target) {
          const ctx = dragContextRef.current;
          if (target.kind === 'swap') {
            ctx.onSwapSeats?.(pending.sourceId, target.targetId);
          } else {
            ctx.onMoveSeat?.(pending.sourceId, target.targetIndex);
          }
        }
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };

    const handlePointerUp = (e: PointerEvent) => finishDrag(e, true);
    const handlePointerCancel = (e: PointerEvent) => finishDrag(e, false);

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [canDragSeats]);

  const handleSeatClick = (p: Player) => {
    if (suppressClickRef.current) return;
    onSelectPlayer(p);
  };

  const makeSeatPointerHandlers = (playerId: string, seatIdx: number) => {
    if (!canDragSeats) return {};
    return {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return;
        pendingDragRef.current = {
          sourceId: playerId,
          sourceIdx: seatIdx,
          startX: e.clientX,
          startY: e.clientY,
          pointerId: e.pointerId,
          active: false,
        };
        latestDragTargetRef.current = null;
      },
    };
  };

  const seatDisplayName = (p: Player | undefined) =>
    !p ? '' : p.isEmpty ? `Seat ${p.seat + 1}` : p.name;

  return (
    <div
      ref={circleRef}
      style={{
        position: 'relative',
        width: `min(100%, ${maxSize}px, calc(100vh - 208px), calc((100vh - 156px) * 0.88))`,
        aspectRatio: '1 / 1',
        margin: '0 auto',
        display: 'grid',
        placeItems: 'center',
      }}
    >
      {/* Engraved table edge separating inner Grimoire tokens from outer seated players */}
      <div
        style={{
          position: 'absolute',
          width: `${ringMidPct * 2}%`,
          height: `${ringMidPct * 2}%`,
          borderRadius: '999px',
          border: `1.5px solid ${state.phase === 'night' ? 'var(--table-ring-night)' : 'var(--table-ring-day)'
            }`,
          boxShadow:
            state.phase === 'night'
              ? 'var(--table-ring-shadow-night)'
              : 'var(--table-ring-shadow-day)',
          pointerEvents: 'none',
          transition: 'border-color 0.6s ease, box-shadow 0.6s ease',
        }}
      />

      {/* Inner dotted grimoire compass track */}
      <div
        style={{
          position: 'absolute',
          width: `${(ringMidPct - 2.5) * 2}%`,
          height: `${(ringMidPct - 2.5) * 2}%`,
          borderRadius: '999px',
          border: `1px dotted ${state.phase === 'night' ? 'var(--table-compass-night)' : 'var(--table-compass-day)'
            }`,
          pointerEvents: 'none',
          transition: 'border-color 0.6s ease',
        }}
      />

      {/* Warm sunlight / cool moonlit center aura */}
      <div
        className="wt-center-aura"
        style={{
          position: 'absolute',
          width: '260px',
          height: '260px',
          borderRadius: '999px',
          background:
            state.phase === 'night'
              ? 'radial-gradient(circle, var(--table-aura-night) 0%, transparent 72%)'
              : 'radial-gradient(circle, var(--table-aura-day) 0%, transparent 72%)',
          pointerEvents: 'none',
          transition: 'background 0.6s ease',
        }}
      />

      {/* Single large Sun (Day) or Crescent Moon & Stars (Night) watermark behind center details */}
      <div
        aria-hidden="true"
        className={state.phase === 'night' ? 'wt-celestial-moon' : 'wt-celestial-sun'}
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          zIndex: 3,
          pointerEvents: 'none',
          opacity: showPointer
            ? 0
            : tokenArtStyle === 'painted'
              ? 0.28
              : tokenArtStyle === 'woodcut'
                ? 0.22
                : 0.24,
          transition: 'opacity 0.45s ease',
        }}
      >
        {tokenArtStyle === 'painted' ? (
          <img
            src={state.phase === 'night' ? '/images/tokens/painted/moon.webp' : '/images/tokens/painted/sun.webp'}
            alt=""
            draggable={false}
            style={{
              width: Math.round(
                state.phase === 'night'
                  ? Math.min(520, Math.max(134, circleSize * 0.28))
                  : Math.min(560, Math.max(142, circleSize * 0.3))
              ),
              height: Math.round(
                state.phase === 'night'
                  ? Math.min(520, Math.max(134, circleSize * 0.28))
                  : Math.min(560, Math.max(142, circleSize * 0.3))
              ),
              objectFit: 'contain',
              display: 'block',
              filter:
                state.phase === 'night'
                  ? 'drop-shadow(0 0 14px rgba(176, 198, 232, 0.3))'
                  : 'drop-shadow(0 0 16px rgba(242, 206, 126, 0.32))',
            }}
          />
        ) : tokenArtStyle === 'woodcut' ? (
          <div
            style={{
              width: Math.round(
                state.phase === 'night'
                  ? Math.min(520, Math.max(134, circleSize * 0.28))
                  : Math.min(560, Math.max(142, circleSize * 0.3))
              ),
              height: Math.round(
                state.phase === 'night'
                  ? Math.min(520, Math.max(134, circleSize * 0.28))
                  : Math.min(560, Math.max(142, circleSize * 0.3))
              ),
              backgroundColor:
                state.phase === 'night' ? 'var(--table-celestial-night)' : 'var(--table-celestial-day)',
              WebkitMaskImage: `url(${state.phase === 'night' ? '/images/tokens/woodcut/moon.webp' : '/images/tokens/woodcut/sun.webp'})`,
              maskImage: `url(${state.phase === 'night' ? '/images/tokens/woodcut/moon.webp' : '/images/tokens/woodcut/sun.webp'})`,
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
              WebkitMaskPosition: 'center',
              maskPosition: 'center',
              WebkitMaskSize: 'contain',
              maskSize: 'contain',
            }}
          />
        ) : state.phase === 'night' ? (
          <svg
            width={Math.round(Math.min(196, Math.max(128, circleSize * 0.27)))}
            height={Math.round(Math.min(196, Math.max(128, circleSize * 0.27)))}
            viewBox="0 0 64 64"
            fill="none"
          >
            <path
              d="M39.5 11.5C28.2 12.2 19.2 21.6 19.2 33.1C19.2 45 28.9 54.7 40.8 54.7C45.4 54.7 49.7 53.2 53.2 50.7C49.6 51.8 45.6 51.5 41.9 49.6C33.4 45.2 30.1 34.8 34.5 26.3C36.6 22.2 40.1 19.3 44.1 17.8C42.8 15.4 41.2 13.3 39.5 11.5Z"
              fill="var(--table-celestial-night)"
              fillOpacity="0.8"
              stroke="var(--table-celestial-night)"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <path
              d="M47 16L48.4 19.6L52 21L48.4 22.4L47 26L45.6 22.4L42 21L45.6 19.6L47 16Z"
              fill="var(--table-celestial-night)"
            />
            <circle cx="53" cy="32" r="1.8" fill="var(--table-celestial-night)" opacity="0.85" />
            <circle cx="15" cy="18" r="1.4" fill="var(--table-celestial-night)" opacity="0.65" />
          </svg>
        ) : (
          <svg
            width={Math.round(Math.min(208, Math.max(136, circleSize * 0.29)))}
            height={Math.round(Math.min(208, Math.max(136, circleSize * 0.29)))}
            viewBox="0 0 64 64"
            fill="none"
          >
            <g stroke="var(--table-celestial-day)" strokeWidth="2.3" strokeLinecap="round">
              <line x1="32" y1="4" x2="32" y2="12" />
              <line x1="32" y1="52" x2="32" y2="60" />
              <line x1="4" y1="32" x2="12" y2="32" />
              <line x1="52" y1="32" x2="60" y2="32" />
              <line x1="12.2" y1="12.2" x2="17.8" y2="17.8" />
              <line x1="46.2" y1="46.2" x2="51.8" y2="51.8" />
              <line x1="51.8" y1="12.2" x2="46.2" y2="17.8" />
              <line x1="17.8" y1="46.2" x2="12.2" y2="51.8" />
            </g>
            <g stroke="var(--table-celestial-day)" strokeWidth="1.3" strokeLinecap="round" opacity="0.72">
              <line x1="21.3" y1="6.2" x2="23.6" y2="11.7" />
              <line x1="40.4" y1="52.3" x2="42.7" y2="57.8" />
              <line x1="6.2" y1="42.7" x2="11.7" y2="40.4" />
              <line x1="52.3" y1="23.6" x2="57.8" y2="21.3" />
              <line x1="42.7" y1="6.2" x2="40.4" y2="11.7" />
              <line x1="23.6" y1="52.3" x2="21.3" y2="57.8" />
              <line x1="6.2" y1="21.3" x2="11.7" y2="23.6" />
              <line x1="52.3" y1="40.4" x2="57.8" y2="42.7" />
            </g>
            <circle
              cx="32"
              cy="32"
              r="13"
              fill="var(--table-celestial-day)"
              fillOpacity="0.22"
              stroke="var(--table-celestial-day)"
              strokeWidth="2.3"
            />
            <circle cx="32" cy="32" r="7.5" fill="var(--table-celestial-day)" fillOpacity="0.72" />
          </svg>
        )}
      </div>

      {/* Permanent Day/Night Count Pill: rests above script title normally, glides above clock dial during nominations */}
      <div
        className="display-title"
        style={{
          position: 'absolute',
          top: showPointer ? '31%' : 'calc(50% - 0.5rem)',
          left: '50%',
          transform: showPointer ? 'translate(-50%, -50%)' : 'translate(-50%, -100%)',
          zIndex: 7,
          pointerEvents: 'none',
          display: 'inline-flex',
          alignItems: 'center',
          padding: '0.2rem 0.72rem',
          borderRadius: '999px',
          background:
            state.phase === 'night'
              ? 'var(--table-phase-bg-night)'
              : 'var(--table-phase-bg-day)',
          border: `1px solid ${state.phase === 'night' ? 'var(--table-phase-border-night)' : 'var(--table-phase-border-day)'
            }`,
          color: state.phase === 'night' ? 'var(--table-phase-text-night)' : 'var(--table-phase-text-day)',
          fontSize: '0.68rem',
          fontWeight: 600,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
          boxShadow: showPointer ? '0 3px 12px rgba(0, 0, 0, 0.72)' : '0 2px 6px rgba(0, 0, 0, 0.35)',
          transition: 'top 0.4s var(--ease-spring), transform 0.4s var(--ease-spring), box-shadow 0.4s ease, background 0.4s ease, border-color 0.4s ease, color 0.4s ease',
        }}
      >
        {state.phase === 'night'
          ? `Night ${state.dayNumber}`
          : state.dayNumber === 0
            ? 'Pregame'
            : `Day ${state.dayNumber}`}
      </div>

      {/* Center Table Details: script name & living count, anchored cleanly below Day/Night pill and fades out during nominations */}
      <div
        aria-hidden={showPointer}
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          zIndex: 4,
          textAlign: 'center',
          padding: '0.15rem 0.8rem 0.5rem',
          width: '220px',
          maxWidth: '58%',
          pointerEvents: 'none',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          opacity: showPointer ? 0 : 1,
          transform: showPointer ? 'translate(-50%, 0) scale(0.94)' : 'translate(-50%, 0) scale(1)',
          textShadow: '0 2px 10px rgba(0, 0, 0, 0.88), 0 0 18px rgba(0, 0, 0, 0.72)',
          transition: 'opacity 0.4s ease, transform 0.4s var(--ease-spring)',
        }}
      >
        <div
          className="display-title"
          style={{
            fontSize: '1.08rem',
            fontWeight: 700,
            lineHeight: 1.18,
            color: hearthShadowMode
              ? activeGameSlot === 'shadow'
                ? '#dce8ff'
                : '#fce2a6'
              : '#f2e6cf',
            textShadow: '0 2px 8px rgba(0, 0, 0, 0.78)',
          }}
        >
          {state.script.name}
        </div>
        {hearthShadowMode && (
          <div
            style={{
              marginTop: '0.25rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              pointerEvents: 'auto',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.24rem',
                padding: '0.12rem 0.48rem',
                borderRadius: '999px',
                fontSize: '0.66rem',
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                background: HEARTH_SHADOW_THEMES[activeGameSlot].bgStrong,
                border: `1px solid ${HEARTH_SHADOW_THEMES[activeGameSlot].border}`,
                color: HEARTH_SHADOW_THEMES[activeGameSlot].bright,
              }}
            >
              {activeGameSlot === 'shadow' ? <Moon size={10} /> : <Sun size={10} />}
              {HEARTH_SHADOW_THEMES[activeGameSlot].label}
            </span>
            {onToggleGameSlot && (
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  fontSize: '0.64rem',
                  padding: '0.12rem 0.45rem',
                  borderRadius: '999px',
                  borderColor: HEARTH_SHADOW_THEMES[activeGameSlot === 'hearth' ? 'shadow' : 'hearth'].border,
                  background: HEARTH_SHADOW_THEMES[activeGameSlot === 'hearth' ? 'shadow' : 'hearth'].bgStrong,
                  color: HEARTH_SHADOW_THEMES[activeGameSlot === 'hearth' ? 'shadow' : 'hearth'].bright,
                }}
                onClick={() => onToggleGameSlot(activeGameSlot === 'hearth' ? 'shadow' : 'hearth')}
                title="Flip between Hearth and Shadow boards (Tab)"
              >
                Flip to {activeGameSlot === 'hearth' ? 'Shadow' : 'Hearth'}
              </button>
            )}
          </div>
        )}
        {(() => {
          const occupiedPlayers = players.filter((p) => !p.isEmpty);
          const occupiedCount = occupiedPlayers.length;
          const aliveCount = occupiedPlayers.filter((p) => !p.isDead).length;
          const deadCount = occupiedCount - aliveCount;
          let wandererCount = 0;
          for (const p of occupiedPlayers) {
            const r = p.roleId ? roleMap.get(p.roleId) : undefined;
            if (r?.team === 'wanderer') wandererCount += 1;
          }
          const baseSeatedCount = occupiedCount - wandererCount;
          const totalBaseSeats = players.length - wandererCount;
          const baseCounts = computeBaseTeamCounts(players, roleMap, state.script.distributions);
          return (
            <>
              <div
                className="serif-body"
                style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.16rem' }}
              >
                {aliveCount} living ·{' '}
                {players.some((p) => p.isEmpty)
                  ? `${baseSeatedCount}/${totalBaseSeats} seated`
                  : `${baseSeatedCount} seated`}
                {wandererCount > 0 && (
                  <span style={{ color: TEAM_COLORS.wanderer, fontWeight: 600 }}>
                    {' '}
                    (+{wandererCount}W)
                  </span>
                )}
              </div>
              {occupiedCount > 0 && (
                <div style={{ marginTop: '0.3rem', pointerEvents: 'auto', display: 'flex', justifyContent: 'center' }}>
                  {showBaseCounts ? (
                    <button
                      type="button"
                      data-testid="base-counts-pill"
                      onClick={onToggleBaseCounts}
                      title="Player & base character counts (press T to hide)"
                      style={{
                        display: 'inline-flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.22rem',
                        padding: '0.32rem 0.74rem',
                        borderRadius: '10px',
                        background: 'rgba(12, 9, 7, 0.95)',
                        border: '1px solid rgba(226, 186, 114, 0.78)',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        lineHeight: 1.2,
                        letterSpacing: '0.02em',
                        cursor: 'pointer',
                        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.82), inset 0 1px 0 rgba(255, 240, 205, 0.14)',
                        textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
                      }}
                    >
                      {baseCounts && (
                        <>
                          <span
                            data-testid="base-counts-teams"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', whiteSpace: 'nowrap' }}
                          >
                            <span style={{ color: BASE_COUNT_TEAM_COLORS.citizen }}>{baseCounts.citizen}C</span>
                            <span style={{ color: 'rgba(240, 228, 204, 0.55)' }}>·</span>
                            <span style={{ color: BASE_COUNT_TEAM_COLORS.stranger }}>{baseCounts.stranger}S</span>
                            <span style={{ color: 'rgba(240, 228, 204, 0.55)' }}>·</span>
                            <span style={{ color: BASE_COUNT_TEAM_COLORS.accomplice }}>{baseCounts.accomplice}A</span>
                            <span style={{ color: 'rgba(240, 228, 204, 0.55)' }}>·</span>
                            <span style={{ color: BASE_COUNT_TEAM_COLORS.fiend }}>{baseCounts.fiend}F</span>
                            {baseCounts.wanderer > 0 && (
                              <>
                                <span style={{ color: 'rgba(240, 228, 204, 0.55)' }}>·</span>
                                <span style={{ color: BASE_COUNT_TEAM_COLORS.wanderer }}>+{baseCounts.wanderer}W</span>
                              </>
                            )}
                          </span>
                          <span
                            aria-hidden="true"
                            style={{
                              width: '100%',
                              height: '1px',
                              background: 'rgba(226, 186, 114, 0.28)',
                            }}
                          />
                        </>
                      )}
                      <span
                        data-testid="base-counts-vitality"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.42rem',
                          whiteSpace: 'nowrap',
                          fontSize: '0.76rem',
                        }}
                      >
                        <span data-testid="base-counts-alive" style={{ color: '#9ce6b3' }}>
                          {aliveCount} Alive
                        </span>
                        <span style={{ color: 'rgba(240, 228, 204, 0.55)' }}>·</span>
                        <span data-testid="base-counts-dead" style={{ color: '#f5a9a9' }}>
                          {deadCount} Dead
                        </span>
                      </span>
                    </button>
                  ) : onToggleBaseCounts ? (
                    <button
                      type="button"
                      data-testid="base-counts-toggle"
                      onClick={onToggleBaseCounts}
                      title="Show player & base character counts (shortcut: T)"
                      style={{
                        background: 'rgba(14, 10, 8, 0.82)',
                        border: '1px solid rgba(218, 176, 106, 0.5)',
                        borderRadius: '999px',
                        padding: '0.16rem 0.58rem',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        letterSpacing: '0.02em',
                        color: '#f0e4cc',
                        cursor: 'pointer',
                        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.55)',
                        textShadow: '0 1px 2px rgba(0, 0, 0, 0.85)',
                      }}
                    >
                      Counts (T)
                    </button>
                  ) : null}
                </div>
              )}
            </>
          );
        })()}
        {count === 0 && (
          <div
            style={{
              marginTop: '0.6rem',
              padding: '0.42rem 0.72rem',
              borderRadius: '8px',
              background: 'linear-gradient(180deg, rgba(28, 21, 16, 0.92), rgba(16, 12, 9, 0.94))',
              border: '1px solid var(--border-brass)',
              boxShadow: '0 4px 14px rgba(0, 0, 0, 0.65)',
              fontSize: '0.78rem',
              lineHeight: 1.38,
              color: '#efe5d1',
              textShadow: '0 1px 3px rgba(0, 0, 0, 0.7)',
            }}
          >
            Waiting for players to join with code{' '}
            <strong
              style={{
                color: '#f5d99b',
                letterSpacing: '0.06em',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
            >
              {state.code}
            </strong>
          </div>
        )}
      </div>

      {/* Centered Nomination Pointer Stage: dead-center at (50%, 50%), fades in/out smoothly */}
      <div
        data-testid="nomination-pointer-stage"
        data-pointer-visible={showPointer ? 'true' : 'false'}
        data-pointer-style={pointerStyle}
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: `${pointerStagePct.toFixed(2)}%`,
          height: `${pointerStagePct.toFixed(2)}%`,
          pointerEvents: 'none',
          zIndex: 5,
          display: 'grid',
          placeItems: 'center',
          opacity: showPointer ? 1 : 0,
          transform: showPointer
            ? 'translate(-50%, -50%) scale(1)'
            : 'translate(-50%, -50%) scale(0.88)',
          transition: 'opacity 0.4s ease, transform 0.45s var(--ease-spring)',
        }}
      >
        {/* Subtle engraved slate compass dial ring behind the centered pointer */}
        <div
          style={{
            position: 'absolute',
            width: '40%',
            height: '40%',
            borderRadius: '999px',
            border: '1px dashed rgba(130, 136, 148, 0.32)',
            background: 'radial-gradient(circle, rgba(20, 22, 26, 0.24), transparent 72%)',
          }}
        />
        <NominationPointerGraphic
          style={pointerStyle}
          nomineeAngleDeg={nomineeAngleDeg}
          nominatorAngleDeg={nominatorAngleDeg}
          isSweeping={voteStatus === 'running'}
          isSweepMode={isSweepMode}
          sweepStartDeg={nomineeAngleDeg}
          sweepProgress={sweepProgress}
        />
      </div>

      {/* Animated Neighbor Whisper Trails (Day & Night, zero message text exposed) */}
      <WhisperTrailOverlay
        pulses={state.whisperPulses}
        players={players}
        podOrbitPct={podOrbitPct}
        style={whisperTrailStyle}
        displayMode={whisperTrailDisplayMode}
      />

      {/* Player Seats: Inner Role Token + Separate Outer Identity Pod */}
      {players.map((p, idx) => {
        const angle = (idx / Math.max(count, 1)) * Math.PI * 2 - Math.PI / 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);

        const tokenX = 50 + cos * tokenOrbitPct;
        const tokenY = 50 + sin * tokenOrbitPct;
        const podX = 50 + cos * podOrbitPct;
        const podY = 50 + sin * podOrbitPct;

        const showGrim = canSeeGrim ?? isStoryteller;
        const seatRevealed = !!p.roleRevealed || !!state.grimRevealed;
        const actualRole = p.roleId ? roleMap.get(p.roleId) : undefined;
        const defaultRoleAlign: 'good' | 'evil' | undefined =
          actualRole?.team === 'accomplice' || actualRole?.team === 'fiend'
            ? 'evil'
            : actualRole?.team === 'citizen' || actualRole?.team === 'stranger'
              ? 'good'
              : undefined;
        const explicitAlignment =
          p.alignment === 'good' || p.alignment === 'evil' ? p.alignment : undefined;
        const isAlignmentFlipped = Boolean(
          explicitAlignment &&
          actualRole &&
          (actualRole.team === 'wanderer' || (defaultRoleAlign && explicitAlignment !== defaultRoleAlign))
        );
        const rawSelfGuess =
          !showGrim && !seatRevealed && p.id === youId ? playerGuesses[p.id] : undefined;
        const selfOverride =
          rawSelfGuess &&
          (rawSelfGuess.baseRoleId === undefined || rawSelfGuess.baseRoleId === (p.roleId || ''))
            ? rawSelfGuess
            : undefined;
        const guess =
          selfOverride || (!showGrim && !seatRevealed && !actualRole ? playerGuesses[p.id] : undefined);
        const guessedRole = guess?.roleId ? roleMap.get(guess.roleId) : undefined;
        const displayRole = selfOverride?.roleId ? guessedRole || actualRole : actualRole || guessedRole;
        const isGuess = Boolean(
          selfOverride?.roleId || selfOverride?.alignment || (!actualRole && (!!guessedRole || !!guess?.alignment))
        );
        const displayRoleDefaultAlign: 'good' | 'evil' | undefined =
          displayRole?.team === 'accomplice' || displayRole?.team === 'fiend'
            ? 'evil'
            : displayRole?.team === 'citizen' || displayRole?.team === 'stranger'
              ? 'good'
              : undefined;
        const effectiveAlignmentOverride: 'good' | 'evil' | undefined = selfOverride?.alignment
          ? selfOverride.alignment
          : actualRole
            ? explicitAlignment
            : guess?.alignment;
        const showAlignmentPill = Boolean(
          displayRole &&
            effectiveAlignmentOverride &&
            (displayRole.team === 'wanderer' ||
              (displayRoleDefaultAlign && effectiveAlignmentOverride !== displayRoleDefaultAlign))
        );
        const pillAlignment = effectiveAlignmentOverride;

        const isYou = p.id === youId;
        const selected = p.id === selectedPlayerId;
        const voted = !!state.nomination?.votes?.[p.id];
        const isCounted = !!activeNomination?.counted?.[p.id];
        const isNextUp = nextSeatIdx === idx;
        const handUp = !!p.handRaised || voted;
        const isUniformVoteHand = Boolean(handUp && (activeNomination || voted));
        const customWax = isUniformVoteHand ? null : getWaxSealPalette(p.waxSealColor);
        const isNominee = !!activeNomination && activeNomination.nomineeId === p.id;
        const isNominator = !!activeNomination && activeNomination.nominatorId === p.id;
        const isPickAnchor = !!nominationPick && nominationPick.anchorId === p.id;
        const isPickTarget = !!nominationPick && !p.isEmpty && nominationPick.anchorId !== p.id;
        const isDraggingSeat = dragState?.sourceId === p.id;
        const isDropTarget =
          dragState?.target?.kind === 'swap' && dragState.target.targetId === p.id;
        const seatPointerHandlers = makeSeatPointerHandlers(p.id, idx);
        const isActiveChatPeer = Boolean(!p.isEmpty && !isYou && activeChatPeerIds?.has(p.id));
        const isBlankCanvasHidden = Boolean(
          revealClickMode && isStoryteller && !p.isEmpty && !p.roleRevealed && !state.grimRevealed
        );
        const isBlankCanvasRevealed = Boolean(
          revealClickMode && isStoryteller && !p.isEmpty && (p.roleRevealed || state.grimRevealed)
        );

        // Distinct Blue (Good) vs Red (Evil) outer halo when marked Good/Evil without a specific role
        const alignmentRing =
          !displayRole && effectiveAlignmentOverride === 'good'
            ? '#2e78ba'
            : !displayRole && effectiveAlignmentOverride === 'evil'
              ? '#b8252d'
              : null;

        const isFollowed = Boolean(
          (isStoryteller || (isSpectator && canSeeGrim)) && followedPlayerId && p.id === followedPlayerId
        );
        const isNonClickableWanderer = Boolean(
          !isStoryteller && !isSpectator && !p.isEmpty && actualRole?.team === 'wanderer'
        );

        const tokenOuterRing = isDropTarget
          ? '#f0cb75'
          : isNextUp
            ? '#f3d89c'
            : isSweepMode && isCounted && voted
              ? '#8db582'
              : isNominee || (isPickAnchor && nominationPick?.anchorRole === 'nominee')
                ? '#f2b94b'
                : isNominator || (isPickAnchor && nominationPick?.anchorRole === 'nominator')
                  ? '#d4aa5a'
                  : isPickTarget
                    ? 'rgba(212, 170, 90, 0.72)'
                    : handUp
                      ? (customWax ? customWax.ring : '#e03e36')
                      : isBlankCanvasRevealed
                        ? '#e6c278'
                        : isBlankCanvasHidden
                          ? 'rgba(180, 165, 145, 0.35)'
                          : isActiveChatPeer
                            ? '#4fd1c5'
                        : isFollowed
                          ? '#f3d89c'
                          : selected
                            ? '#d4aa5a'
                            : alignmentRing
                              ? alignmentRing
                              : isYou
                                ? 'rgba(196, 152, 82, 0.8)'
                                : 'transparent';

        return (
          <React.Fragment key={p.id}>
            {/* 1. INNER CIRCLE: Role Token + Shroud + Wax Vote Seal + Reminders (always layered above player pods) */}
            <div
              className="wt-seat wt-seat-token"
              data-fan-open={openReminderFanSeatId === p.id ? 'true' : 'false'}
              onMouseLeave={() => {
                scheduleReminderLeave(p.id);
              }}
              style={{
                position: 'absolute',
                left: `${tokenX}%`,
                top: `${tokenY}%`,
                transform: 'translate(-50%, -50%)',
                animationDelay: `${idx * 35}ms`,
                zIndex:
                  openReminderFanSeatId === p.id
                    ? 45
                    : hoveredReminderSeatId === p.id
                      ? 40
                      : selected
                        ? 38
                        : p.roleRevealed && !state.grimRevealed
                          ? 37
                          : isBlankCanvasHidden
                            ? 34
                            : 35,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.18rem',
              }}
            >
              <div
                style={{ position: 'relative', display: 'inline-flex' }}
                onMouseEnter={() => {
                  if (canQuickEditReminders && !p.isEmpty) {
                    cancelReminderDwellTimer();
                    cancelReminderLeaveTimer();
                    setHoveredReminderSeatId(p.id);
                  }
                }}
              >
              <RoleTooltip
                role={displayRole}
                subtitle={isGuess ? 'Your speculative guess' : undefined}
                showStorytellerMeta={isStoryteller}
              >
                <button
                  data-testid="role-token"
                  data-seat-index={idx}
                  data-display-role-id={displayRole?.id || ''}
                  data-is-guess={isGuess ? 'true' : 'false'}
                  data-reveal-hidden={isBlankCanvasHidden ? 'true' : 'false'}
                  data-role-revealed={p.roleRevealed || state.grimRevealed ? 'true' : 'false'}
                  className={`wt-seat-btn ${voted ? 'is-voted' : ''}`}
                  onClick={() => handleSeatClick(p)}
                  {...seatPointerHandlers}
                  style={{
                    position: 'relative',
                    background: 'transparent',
                    border: `2px solid ${tokenOuterRing}`,
                    borderRadius: '999px',
                    padding: '0px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: isDraggingSeat
                      ? 'grabbing'
                      : canDragSeats
                        ? 'grab'
                        : isNonClickableWanderer
                          ? 'help'
                          : undefined,
                    touchAction: canDragSeats ? 'none' : undefined,
                    userSelect: canDragSeats ? 'none' : undefined,
                    opacity: isDraggingSeat ? 0.42 : 1,
                    transform: isDropTarget ? 'scale(1.08)' : undefined,
                    boxShadow: isDropTarget
                      ? '0 0 22px rgba(240, 203, 117, 0.85), 0 0 10px rgba(212, 170, 90, 0.65)'
                      : isNextUp
                        ? '0 0 22px rgba(243, 216, 156, 0.9), 0 0 10px rgba(217, 76, 70, 0.65)'
                        : isSweepMode && isCounted && voted
                          ? '0 0 18px rgba(141, 181, 130, 0.8), 0 4px 14px rgba(0, 0, 0, 0.7)'
                          : isNominee
                            ? '0 0 22px rgba(242, 185, 75, 0.9), 0 0 0 2px rgba(255, 232, 168, 0.75)'
                            : handUp
                              ? `0 0 22px ${customWax ? customWax.glow : 'rgba(224, 62, 54, 0.85)'}, 0 4px 14px rgba(0, 0, 0, 0.75)`
                              : isActiveChatPeer
                                ? '0 0 18px rgba(79, 209, 197, 0.85), 0 0 0 2px rgba(79, 209, 197, 0.88)'
                                : isFollowed
                                  ? '0 0 18px rgba(243, 216, 156, 0.75), 0 4px 14px rgba(0, 0, 0, 0.7)'
                                  : selected
                                    ? '0 0 14px rgba(212, 170, 90, 0.55)'
                                    : alignmentRing
                                    ? `0 0 12px ${alignmentRing}77`
                                    : hearthShadowMode
                                      ? HEARTH_SHADOW_THEMES[activeGameSlot].tokenRing
                                      : '0 6px 14px rgba(0, 0, 0, 0.65)',
                  }}
                  title={
                    isSpectator
                      ? canSeeGrim
                        ? isFollowed
                          ? `${p.name} (following) - click to stop following`
                          : `${p.name} - click to follow into voice rooms`
                        : p.name
                      : revealClickMode && isStoryteller && !p.isEmpty
                        ? p.roleRevealed || state.grimRevealed
                          ? `${p.name}: click to hide role from table`
                          : `${p.name}: click to reveal role to table`
                        : displayRole
                        ? canDragSeats
                          ? `${p.name}: click to inspect, drag to move or swap`
                          : undefined
                        : isStoryteller
                          ? canDragSeats
                            ? `${p.name}: click to inspect seat, drag to move or swap`
                            : `${p.name}: click to inspect seat & place reminder tokens`
                          : isYou
                            ? `${p.name} (you): click to place private reminder tokens`
                            : `${p.name}: click to mark role guess & reminder tokens`
                  }
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: isBlankCanvasHidden ? 0.45 : p.isDead && !seatRevealed ? 0.68 : 1,
                      filter: isBlankCanvasHidden
                        ? 'grayscale(1) brightness(0.58) contrast(0.95)'
                        : p.isDead && !seatRevealed
                          ? 'grayscale(0.72) brightness(0.78) contrast(1.06)'
                          : 'none',
                      transition: 'opacity 0.2s ease, filter 0.2s ease',
                    }}
                  >
                    <RoleIcon
                      role={displayRole}
                      diameter={tokenDiameter}
                      showName={!!displayRole}
                      isGuess={isGuess}
                      alignmentOverride={effectiveAlignmentOverride}
                    />
                  </div>

                  {/* Storyteller Grimoire badge when player believes they are a different role (e.g. Drunk, Lunatic) */}
                  {isFollowed && (
                    <span
                      data-testid="token-attr"
                      data-attr-kind="following"
                      style={{
                        position: 'absolute',
                        top: -10,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.18rem',
                        padding: '0.08rem 0.36rem',
                        borderRadius: '999px',
                        background: 'rgba(26, 20, 14, 0.94)',
                        border: '1px solid var(--border-brass)',
                        color: '#f3d89c',
                        fontSize: '0.58rem',
                        fontWeight: 700,
                        letterSpacing: '0.03em',
                        whiteSpace: 'nowrap',
                        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.65)',
                        pointerEvents: 'none',
                        zIndex: 8,
                      }}
                    >
                      <Eye size={9} /> Following
                    </span>
                  )}
                  {canSeeGrim && p.perceivedRoleId && p.perceivedRoleId !== p.roleId && (() => {
                    const perceived = roleMap.get(p.perceivedRoleId);
                    if (!perceived) return null;
                    return (
                      <span
                        data-testid="token-attr"
                        data-attr-kind="disguise"
                        style={{
                          position: 'absolute',
                          bottom: -10,
                          left: '50%',
                          transform: 'translateX(-50%)',
                          maxWidth: `${Math.max(82, tokenDiameter + 22)}px`,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          fontSize: '8.5px',
                          fontWeight: 700,
                          letterSpacing: '0.02em',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          background: 'rgba(26, 19, 14, 0.94)',
                          color: '#f0cf88',
                          border: '1px solid var(--border-brass)',
                          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.7)',
                          zIndex: 8,
                          pointerEvents: 'none',
                        }}
                        title={`Player believes they are ${perceived.name}`}
                      >
                        Sees: {perceived.name}
                      </span>
                    );
                  })()}

                  {/* Alignment pill when a role's alignment (real or guessed) is flipped or Wanderer alignment is visible */}
                  {showAlignmentPill && pillAlignment && (
                    <span
                      data-testid="token-attr"
                      data-attr-kind="alignment"
                      className="display-title"
                      style={{
                        position: 'absolute',
                        top: isFollowed ? 8 : p.isDead ? 6 : -9,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        fontSize: '7.5px',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                        padding: '1px 5px',
                        borderRadius: '999px',
                        background: pillAlignment === 'good' ? '#1c5385' : '#961920',
                        color: '#f5ebd8',
                        border: '1px solid rgba(255,245,228,0.45)',
                        boxShadow: '0 2px 5px rgba(0, 0, 0, 0.65)',
                        pointerEvents: 'none',
                        zIndex: 8,
                      }}
                      title={`Alignment: ${pillAlignment === 'good' ? 'Good' : 'Evil'}`}
                    >
                      {pillAlignment}
                    </span>
                  )}

                  {/* Alignment-only pill when marked Good (Blue) or Evil (Red) without a specific role */}
                  {!displayRole && effectiveAlignmentOverride && (
                    <span
                      data-testid="token-attr"
                      data-attr-kind="alignment"
                      className="display-title"
                      style={{
                        position: 'absolute',
                        bottom: 4,
                        fontSize: '7.5px',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                        padding: '1px 5px',
                        borderRadius: '999px',
                        background: effectiveAlignmentOverride === 'good' ? '#1c5385' : '#961920',
                        color: '#f5ebd8',
                        border: '1px solid rgba(255,245,228,0.4)',
                        pointerEvents: 'none',
                      }}
                    >
                      {effectiveAlignmentOverride}
                    </span>
                  )}

                  {/* Subtle player-note badge when role is a personal guess */}
                  {isGuess && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: -3,
                        left: -3,
                        width: 18,
                        height: 18,
                        borderRadius: '999px',
                        background: '#241b15',
                        border: '1px solid var(--border-brass)',
                        color: '#e6cfa3',
                        display: 'grid',
                        placeItems: 'center',
                        boxShadow: '0 2px 5px rgba(0,0,0,0.6)',
                        zIndex: 7,
                      }}
                      title="Your private note"
                    >
                      <Pencil size={9} />
                    </div>
                  )}

                  {/* Storyteller indicator showing this token is currently revealed to all players */}
                  {canSeeGrim && p.roleRevealed && !state.grimRevealed && (
                    <div
                      data-testid="token-attr"
                      data-attr-kind="revealed"
                      style={{
                        position: 'absolute',
                        top: p.isSilentWitness ? 16 : -4,
                        left: -4,
                        width: 19,
                        height: 19,
                        borderRadius: '999px',
                        background: '#241b15',
                        border: '1.5px solid #c49852',
                        color: '#e6cfa3',
                        display: 'grid',
                        placeItems: 'center',
                        boxShadow: '0 2px 5px rgba(0,0,0,0.65)',
                        zIndex: 14,
                      }}
                      title="Token revealed to all players"
                    >
                      <Eye size={10} />
                    </div>
                  )}

                  {/* Engraved gravestone marker at the top of dead tokens */}
                  {p.isDead && (
                    <span data-testid="token-attr" data-attr-kind="gravestone" style={{ display: 'contents' }}>
                      <GravestoneMarker tokenDiameter={tokenDiameter} />
                    </span>
                  )}

                  {/* Distinct gold Nominee badge so the nominee never blends in with red voting hands */}
                  {isNominee && (
                    <span
                      data-testid="token-attr"
                      data-attr-kind="nominee"
                      className="display-title"
                      style={{
                        position: 'absolute',
                        bottom: -10,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        padding: '1px 6px',
                        borderRadius: '999px',
                        background: 'linear-gradient(180deg, #c98f24, #84580d)',
                        border: '1px solid #ffe7a8',
                        color: '#fff8e6',
                        fontSize: '7.5px',
                        fontWeight: 800,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        whiteSpace: 'nowrap',
                        boxShadow: '0 0 10px rgba(242, 185, 75, 0.75), 0 2px 6px rgba(0, 0, 0, 0.8)',
                        pointerEvents: 'none',
                        zIndex: 11,
                      }}
                    >
                      Nominee
                    </span>
                  )}

                  {/* Grim-only death day/night badge (e.g. D2, N3) for Storyteller & Grim-approved spectators */}
                  {canSeeGrim && p.isDead && p.diedPhase && (
                    <span
                      data-testid="death-day-badge"
                      className="display-title"
                      title={`Died ${p.diedPhase === 'night' ? 'Night' : 'Day'} ${p.diedDay ?? 0}`}
                      style={{
                        position: 'absolute',
                        bottom: -4,
                        left: -4,
                        padding: '1px 5px',
                        borderRadius: '999px',
                        background: p.diedPhase === 'night' ? 'rgba(20, 26, 42, 0.96)' : 'rgba(42, 29, 18, 0.96)',
                        border: `1px solid ${p.diedPhase === 'night' ? '#8ea8d8' : '#d4aa5a'}`,
                        color: p.diedPhase === 'night' ? '#dbe8ff' : '#f7e4bc',
                        fontSize: '8.5px',
                        fontWeight: 800,
                        letterSpacing: '0.04em',
                        lineHeight: 1.25,
                        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.85)',
                        pointerEvents: 'none',
                        zIndex: 10,
                      }}
                    >
                      {p.diedPhase === 'night' ? 'N' : 'D'}{p.diedDay ?? 0}
                    </span>
                  )}

                  {/* Stamped wax seal for raised hand / active vote / counted vote */}
                  {handUp && (
                    <div
                      data-testid="token-attr"
                      data-attr-kind="hand"
                      className="wt-hand-badge wt-wax-seal"
                      style={{
                        position: 'absolute',
                        top: -8,
                        right: -8,
                        width: 30,
                        height: 30,
                        borderRadius: '999px',
                        background:
                          isSweepMode && isCounted && voted
                            ? 'radial-gradient(circle at 35% 30%, #6f9e64, #3b5f34)'
                            : customWax
                              ? customWax.background
                              : 'radial-gradient(circle at 35% 30%, #e8453c, #9a1418)',
                        border: `2px solid ${isSweepMode && isCounted && voted
                            ? '#d8f0cf'
                            : customWax
                              ? customWax.border
                              : '#ffe6d6'
                          }`,
                        boxShadow: `0 0 16px ${isSweepMode && isCounted && voted
                            ? 'rgba(141, 181, 130, 0.88)'
                            : customWax
                              ? customWax.glow
                              : 'rgba(224, 62, 54, 0.92)'
                          }, 0 3px 10px rgba(0, 0, 0, 0.78)`,
                        display: 'grid',
                        placeItems: 'center',
                        zIndex: 11,
                      }}
                      title={
                        isSweepMode
                          ? isCounted && voted
                            ? 'Vote counted'
                            : 'Hand raised (awaiting dial)'
                          : voted
                            ? 'Vote cast'
                            : 'Hand raised'
                      }
                    >
                      {isSweepMode && isCounted && voted ? (
                        <Check size={15} strokeWidth={3} color="#f5fff2" />
                      ) : (
                        <Hand size={15} strokeWidth={2.6} color="#fff6e6" />
                      )}
                    </div>
                  )}

                  {/* Dead vote indicator (red with skull when available, black when spent; ST clicks to toggle) */}
                  {p.isDead && (
                    <span data-testid="token-attr" data-attr-kind="dead-vote" style={{ display: 'contents' }}>
                      <DeadVoteBadge
                        hasGhostVote={p.hasGhostVote}
                        onClick={
                          isStoryteller && onToggleGhostVote
                            ? () => onToggleGhostVote(p.id)
                            : undefined
                        }
                      />
                    </span>
                  )}

                  {/* Silent Witness public badge (text-only participant) */}
                  {p.isSilentWitness && !p.isEmpty && (
                    <div
                      data-testid="token-attr"
                      data-attr-kind="silent-witness"
                      title="Silent Witness: communicates via text chat or Storyteller relay"
                      style={{
                        position: 'absolute',
                        top: -5,
                        left: -5,
                        width: 22,
                        height: 22,
                        borderRadius: '999px',
                        background: 'linear-gradient(180deg, #3c3248, #221b2b)',
                        border: '1.5px solid #d7c0f2',
                        display: 'grid',
                        placeItems: 'center',
                        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.65)',
                        zIndex: 6,
                      }}
                    >
                      <Feather size={11} color="#f1e4ff" />
                    </div>
                  )}

                  {/* Departed Guest public badge */}
                  {p.isDeparted && !p.isEmpty && (
                    <div
                      data-testid="token-attr"
                      data-attr-kind="departed"
                      title="Departed Guest: player left early"
                      style={{
                        position: 'absolute',
                        bottom:
                          canSeeGrim && p.perceivedRoleId && p.perceivedRoleId !== p.roleId && roleMap.has(p.perceivedRoleId)
                            ? 6
                            : -7,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        padding: '0.04rem 0.34rem',
                        borderRadius: '999px',
                        background: 'linear-gradient(180deg, #4b3928, #281d14)',
                        border: '1px solid #d4a66a',
                        color: '#f5dfc0',
                        fontSize: '0.54rem',
                        fontWeight: 700,
                        letterSpacing: '0.05em',
                        textTransform: 'uppercase',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.16rem',
                        whiteSpace: 'nowrap',
                        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.7)',
                        zIndex: 7,
                      }}
                    >
                      <DoorOpen size={9} /> Departed
                    </div>
                  )}
                </button>
              </RoleTooltip>

              {/* Hearth & Shadow companion mini-token with its own rich RoleTooltip */}
              {hearthShadowMode && companionState && onToggleGameSlot && (() => {
                const otherSlot: GameSlot = activeGameSlot === 'hearth' ? 'shadow' : 'hearth';
                const otherTheme = HEARTH_SHADOW_THEMES[otherSlot];
                const compPlayer = companionState.players.find((cp) => cp.id === p.id);
                if (!compPlayer) return null;
                const compRoleRaw = compPlayer.roleId
                  ? (companionState.script.roles.find((r) => r.id === compPlayer.roleId) ||
                      companionState.customWanderers?.find((r) => r.id === compPlayer.roleId) ||
                      PLATFORM_WANDERERS.find((r) => r.id === compPlayer.roleId))
                  : undefined;
                const compRole = compRoleRaw ? applyRoleAlias(compRoleRaw, companionState.roleAliases) : undefined;
                const compRevealed = Boolean(companionState.grimRevealed || compPlayer.roleRevealed);
                const compVisible = Boolean(compRole && (showGrim || isYou || compRevealed));
                const compRemCount = showGrim ? (compPlayer.reminders?.length || 0) : 0;
                const compStatus = compPlayer.isDead
                  ? compPlayer.hasGhostVote
                    ? 'Dead, Ghost Vote'
                    : 'Dead, No Vote'
                  : 'Alive';
                const compRemLabels = showGrim && compPlayer.reminders?.length
                  ? ` · Reminders: ${compPlayer.reminders.map((r) => r.label).join(', ')}`
                  : '';
                const compSubtitle = `${otherTheme.label} (${compStatus})${compRemLabels} · Click to flip`;
                const badgeSize = Math.max(26, Math.min(32, Math.round(tokenDiameter * 0.45)));
                const innerDiameter = badgeSize - 4;
                return (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: -6,
                      right: -7,
                      zIndex: 14,
                      display: 'inline-flex',
                    }}
                  >
                    <RoleTooltip
                      role={compVisible ? compRole : undefined}
                      subtitle={compSubtitle}
                      showStorytellerMeta={isStoryteller}
                    >
                      <button
                        type="button"
                        data-testid="hearth-shadow-companion-badge"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleGameSlot(otherSlot);
                        }}
                        title={
                          compVisible && compRole
                            ? undefined
                            : `${otherTheme.label}: Hidden (${compStatus}) - Click to flip to ${otherTheme.label}`
                        }
                        style={{
                          position: 'relative',
                          boxSizing: 'border-box',
                          padding: 0,
                          width: `${badgeSize}px`,
                          height: `${badgeSize}px`,
                          borderRadius: '999px',
                          background: otherTheme.badgeBg,
                          border: `2px solid ${otherTheme.accent}`,
                          color: otherTheme.badgeText,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          boxShadow: `0 2px 7px rgba(0, 0, 0, 0.8), 0 0 8px ${otherTheme.ringGlow}`,
                          opacity: compPlayer.isDead && !compRevealed ? 0.62 : 1,
                          filter: compPlayer.isDead && !compRevealed ? 'grayscale(0.7)' : 'none',
                          cursor: 'pointer',
                          transition: 'transform 0.16s ease',
                        }}
                      >
                        {compVisible && compRole ? (
                          <RoleIcon role={compRole} diameter={innerDiameter} />
                        ) : otherSlot === 'shadow' ? (
                          <Moon size={Math.max(11, innerDiameter - 8)} />
                        ) : (
                          <Sun size={Math.max(11, innerDiameter - 8)} />
                        )}
                        {compRemCount > 0 && (
                          <span
                            aria-label={`${compRemCount} ${otherTheme.label} reminders`}
                            style={{
                              position: 'absolute',
                              bottom: 0,
                              right: 0,
                              minWidth: 11,
                              height: 11,
                              padding: '0 2px',
                              borderRadius: '999px',
                              background: '#b01c24',
                              color: '#fff6e6',
                              fontSize: '7.5px',
                              fontWeight: 800,
                              lineHeight: '11px',
                              textAlign: 'center',
                              border: '1px solid #f5ebd8',
                            }}
                          >
                            {compRemCount}
                          </span>
                        )}
                      </button>
                    </RoleTooltip>
                  </div>
                );
              })()}
              {/* Storyteller hover-only Quick Kill / Revive axe button (lower-left of role token) */}
              {isStoryteller && !p.isEmpty && !revealClickMode && !dragState && onToggleDead && (
                <button
                  type="button"
                  className="wt-pod-hover-action"
                  data-testid="token-quick-kill-btn"
                  aria-label={
                    p.isDead
                      ? `Revive ${actualRole?.name || p.name}`
                      : `Kill ${actualRole?.name || p.name}`
                  }
                  title={
                    p.isDead
                      ? `Revive ${actualRole?.name || p.name}`
                      : `Kill ${actualRole?.name || p.name}`
                  }
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onToggleDead(p.id);
                  }}
                  style={{
                    position: 'absolute',
                    bottom: -4,
                    left: -4,
                    width: 24,
                    height: 24,
                    borderRadius: '999px',
                    padding: 0,
                    display: 'grid',
                    placeItems: 'center',
                    background: p.isDead
                      ? 'linear-gradient(180deg, #3c7a52, #234d33)'
                      : 'linear-gradient(180deg, #b82929, #781515)',
                    border: `1.5px solid ${p.isDead ? '#b4e6bc' : '#f7c5be'}`,
                    color: '#fff6f2',
                    boxShadow: p.isDead
                      ? '0 3px 10px rgba(0, 0, 0, 0.8), 0 0 10px rgba(110, 188, 134, 0.45)'
                      : '0 3px 10px rgba(0, 0, 0, 0.8), 0 0 10px rgba(217, 54, 50, 0.55)',
                    cursor: 'pointer',
                    zIndex: 15,
                  }}
                >
                  <Axe size={12} strokeWidth={2.4} />
                </button>
              )}
              </div>

              {/* Visual Reminder Tokens + Ghost "+" Fan-Out Quick-Add (clustered inward along seat radius) */}
              {(() => {
                const visibleReminders = showGrim
                  ? p.reminders || []
                  : playerReminders?.[p.id] || [];
                const canDwellInZone = Boolean(canQuickEditReminders && !p.isEmpty && !dragState);
                const showGhostAdd = Boolean(
                  canDwellInZone &&
                    (hoveredReminderSeatId === p.id || openReminderFanSeatId === p.id)
                );
                if (visibleReminders.length === 0 && !canDwellInZone) return null;
                const remDiscSize = Math.round((count <= 10 ? 44 : 40) * Math.max(0.92, Math.min(1.85, scale)));
                const hasPerceivedPill = Boolean(
                  showGrim && p.perceivedRoleId && p.perceivedRoleId !== p.roleId && roleMap.has(p.perceivedRoleId)
                );
                const extraClearance = hasPerceivedPill && sin < -0.5 ? 11 : 0;
                const offsets = computeReminderClusterOffsets(
                  visibleReminders.length,
                  tokenDiameter / 2,
                  remDiscSize,
                  count,
                  extraClearance
                );
                const inX = -cos;
                const inY = -sin;
                const tanX = -sin;
                const tanY = cos;
                const maxPlacedD = offsets.reduce((m, pt) => Math.max(m, pt.d), 0);
                const ghostD =
                  visibleReminders.length > 0
                    ? maxPlacedD + remDiscSize * 0.72 + 12
                    : tokenDiameter / 2 + remDiscSize / 2 + 18 + extraClearance;
                const ghostDx = inX * ghostD;
                const ghostDy = inY * ghostD;
                const fanOpen = showGhostAdd && openReminderFanSeatId === p.id;

                // Top-to-bottom shingle z-index: higher on screen (smaller dy) sits in front
                // so lower tokens tuck behind and their bottom labels stay readable at both
                // the top and bottom of the circle.
                const placedCoords = visibleReminders.map((_, rIdx) => {
                  const pt = offsets[rIdx] || { d: tokenDiameter / 2 + remDiscSize / 2 + 6, t: 0 };
                  return {
                    rIdx,
                    dx: inX * pt.d + tanX * pt.t,
                    dy: inY * pt.d + tanY * pt.t,
                  };
                });
                const shingleZByIdx = new Map<number, number>();
                [...placedCoords]
                  .sort((a, b) => b.dy - a.dy || b.rIdx - a.rIdx)
                  .forEach((item, rank) => {
                    shingleZByIdx.set(item.rIdx, 14 + rank);
                  });

                return (
                  <>
                    {/* Passive inner reminder-zone dwell sensor: lingering here reveals the ghost "+" without hovering the main token */}
                    {canDwellInZone && !showGhostAdd && (
                      <div
                        aria-hidden="true"
                        data-testid="reminder-dwell-zone"
                        data-seat-index={idx}
                        onMouseEnter={() => scheduleReminderDwell(p.id)}
                        onMouseLeave={() => cancelReminderDwellTimer()}
                        style={{
                          position: 'absolute',
                          left: `calc(50% + ${ghostDx.toFixed(1)}px)`,
                          top: `calc(50% + ${ghostDy.toFixed(1)}px)`,
                          transform: 'translate(-50%, -50%)',
                          width: remDiscSize + 36,
                          height: remDiscSize + 36,
                          borderRadius: '999px',
                          pointerEvents: 'auto',
                          zIndex: 1,
                        }}
                      />
                    )}

                    {/* Invisible hover bridge inward so moving from token -> placed tokens -> ghost "+" -> fan never drops hover */}
                    {showGhostAdd && (
                      <div
                        aria-hidden="true"
                        onMouseEnter={() => cancelReminderLeaveTimer()}
                        style={{
                          position: 'absolute',
                          left: '50%',
                          top: '50%',
                          width: `${Math.max(130, ghostD + 85)}px`,
                          height: '96px',
                          transformOrigin: '0 50%',
                          transform: `translate(0, -50%) rotate(${((angle * 180) / Math.PI) + 180}deg)`,
                          pointerEvents: 'auto',
                          zIndex: 1,
                        }}
                      />
                    )}

                    {visibleReminders.map((rem, rIdx) => {
                      const coord = placedCoords[rIdx] || { dx: 0, dy: 0 };
                      const dx = coord.dx;
                      const dy = coord.dy;
                      const shingleZ = shingleZByIdx.get(rIdx) ?? 14;
                      const isEditableCustom = Boolean(onQuickEditReminder && (rem.isCustom || !rem.roleId));
                      return (
                        <div
                          key={rem.id}
                          className="wt-rem-hover"
                          data-testid="grim-reminder-token"
                          data-seat-index={idx}
                          data-reminder-label={rem.label}
                          onMouseEnter={() => {
                            if (canQuickEditReminders && !p.isEmpty) {
                              cancelReminderDwellTimer();
                              cancelReminderLeaveTimer();
                              setHoveredReminderSeatId(p.id);
                            }
                          }}
                          style={{
                            position: 'absolute',
                            left: `calc(50% + ${dx.toFixed(1)}px)`,
                            top: `calc(50% + ${dy.toFixed(1)}px)`,
                            transform: 'translate(-50%, -50%)',
                            zIndex: shingleZ,
                            pointerEvents: 'auto',
                          }}
                        >
                          <div style={{ position: 'relative', display: 'inline-flex' }}>
                            <ReminderTokenBadge
                              token={rem}
                              role={rem.roleId ? roleMap.get(rem.roleId) : undefined}
                              variant="circle"
                              size={remDiscSize}
                              showLabel
                              isPrivateNote={!canSeeGrim}
                              onRemove={
                                canQuickEditReminders && onQuickRemoveReminder
                                  ? () => onQuickRemoveReminder(p.id, rem.id)
                                  : undefined
                              }
                            />
                            {canQuickEditReminders && isEditableCustom && (
                              <button
                                type="button"
                                className="wt-rem-hover-action"
                                data-testid="grim-reminder-edit"
                                aria-label={`Edit ${rem.label}`}
                                title={`Edit "${rem.label}"`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReminderModalState({
                                    mode: 'edit',
                                    seatId: p.id,
                                    reminderId: rem.id,
                                    draft: rem.label,
                                  });
                                }}
                                style={{
                                  position: 'absolute',
                                  top: -5,
                                  left: -5,
                                  width: 16,
                                  height: 16,
                                  borderRadius: '999px',
                                  border: '1px solid rgba(255, 238, 212, 0.85)',
                                  background: '#6e5224',
                                  color: '#fff6e6',
                                  display: 'grid',
                                  placeItems: 'center',
                                  padding: 0,
                                  cursor: 'pointer',
                                  zIndex: 18,
                                  boxShadow: '0 2px 6px rgba(0, 0, 0, 0.75)',
                                }}
                              >
                                <Pencil size={9} strokeWidth={2.6} />
                              </button>
                            )}
                            {canQuickEditReminders && onQuickRemoveReminder && (
                              <button
                                type="button"
                                className="wt-rem-hover-action"
                                data-testid="grim-reminder-remove"
                                aria-label={`Remove ${rem.label}`}
                                title={`Remove ${rem.label}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onQuickRemoveReminder(p.id, rem.id);
                                }}
                                style={{
                                  position: 'absolute',
                                  top: -5,
                                  right: -5,
                                  width: 16,
                                  height: 16,
                                  borderRadius: '999px',
                                  border: '1px solid rgba(255, 238, 212, 0.85)',
                                  background: '#9e2626',
                                  color: '#fff6e6',
                                  display: 'grid',
                                  placeItems: 'center',
                                  padding: 0,
                                  cursor: 'pointer',
                                  zIndex: 18,
                                  boxShadow: '0 2px 6px rgba(0, 0, 0, 0.75)',
                                }}
                              >
                                <X size={10} strokeWidth={2.8} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Ghost "+" Reminder Token (switches to "<- Back" hub when drilled into a Pre-Dial category) */}
                    {showGhostAdd && (() => {
                      const inCategorySubmenu = Boolean(fanOpen && reminderFanCategory);
                      return (
                        <button
                          type="button"
                          className="wt-centered-pop"
                          data-testid="ghost-reminder-add"
                          data-seat-index={idx}
                          aria-label={
                            inCategorySubmenu
                              ? 'Back to reminder categories'
                              : `Quick-add reminder to ${p.name}`
                          }
                          title={
                            inCategorySubmenu
                              ? 'Back to reminder categories (Esc)'
                              : `Hover or click to quick-add a reminder token to ${p.name}`
                          }
                          onMouseEnter={() => {
                            cancelReminderLeaveTimer();
                            setHoveredReminderSeatId(p.id);
                            setOpenReminderFanSeatId(p.id);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (inCategorySubmenu) {
                              setReminderFanCategory(null);
                              return;
                            }
                            setOpenReminderFanSeatId((prev) => (prev === p.id ? null : p.id));
                          }}
                          style={{
                            position: 'absolute',
                            left: `calc(50% + ${ghostDx.toFixed(1)}px)`,
                            top: `calc(50% + ${ghostDy.toFixed(1)}px)`,
                            transform: 'translate(-50%, -50%)',
                            width: inCategorySubmenu ? Math.max(remDiscSize, 52) : remDiscSize,
                            height: inCategorySubmenu ? Math.max(remDiscSize, 52) : remDiscSize,
                            borderRadius: '999px',
                            border: fanOpen
                              ? '1.5px solid #f5d284'
                              : '1.5px dashed rgba(243, 216, 156, 0.72)',
                            background: inCategorySubmenu
                              ? 'rgba(32, 23, 17, 0.94)'
                              : fanOpen
                                ? 'rgba(196, 152, 82, 0.34)'
                                : 'rgba(22, 16, 12, 0.68)',
                            color: '#f5dfa4',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '1px',
                            padding: 0,
                            cursor: 'pointer',
                            zIndex: 48,
                            pointerEvents: 'auto',
                            boxShadow: fanOpen
                              ? '0 0 14px rgba(212, 170, 90, 0.5)'
                              : '0 2px 8px rgba(0, 0, 0, 0.6)',
                            transition: 'all 0.16s ease',
                          }}
                        >
                          {inCategorySubmenu ? (
                            <>
                              <ArrowLeft size={15} strokeWidth={2.5} />
                              <span
                                style={{
                                  fontSize: '8px',
                                  fontWeight: 700,
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.05em',
                                  lineHeight: 1,
                                }}
                              >
                                Back
                              </span>
                            </>
                          ) : (
                            <Plus size={16} strokeWidth={2.5} />
                          )}
                        </button>
                      );
                    })()}

                    {/* Radial Fan Quick-Add Menu (Single ring for <=12 tokens, or 2-step Pre-Dial -> Category ring) */}
                    {fanOpen && (() => {
                      const canQuickSetAlignment = Boolean(
                        onQuickSetAlignment && !isSpectator && !p.isEmpty && (isStoryteller || !seatRevealed)
                      );
                      const canQuickGrimPeek = Boolean(isStoryteller && onQuickGrimoirePeek && !p.isEmpty);
                      const hasRoleForAlignment = Boolean(displayRole);
                      const isWandererDisplay = displayRole?.team === 'wanderer';
                      const effectiveSeatAlignment: 'good' | 'evil' | undefined = hasRoleForAlignment
                        ? effectiveAlignmentOverride || displayRoleDefaultAlign || 'good'
                        : effectiveAlignmentOverride;
                      const nextFlipAlignment: 'good' | 'evil' =
                        effectiveSeatAlignment === 'evil' ? 'good' : 'evil';
                      const nextFlipPayload: 'good' | 'evil' | '' =
                        hasRoleForAlignment &&
                        !isWandererDisplay &&
                        displayRoleDefaultAlign &&
                        nextFlipAlignment === displayRoleDefaultAlign
                          ? ''
                          : nextFlipAlignment;
                      const currentQuickAlignment: 'good' | 'evil' | undefined = effectiveSeatAlignment;
                      const alignmentNodeLabel = hasRoleForAlignment
                        ? nextFlipAlignment === 'evil'
                          ? 'To Evil'
                          : 'To Good'
                        : 'Alignment';
                      const alignmentNodeColor = hasRoleForAlignment
                        ? nextFlipAlignment === 'evil'
                          ? '#b01c24'
                          : '#24629c'
                        : currentQuickAlignment === 'good'
                          ? '#24629c'
                          : currentQuickAlignment === 'evil'
                            ? '#b01c24'
                            : '#c49852';
                      const alignmentNodeTitle = hasRoleForAlignment
                        ? nextFlipAlignment === 'evil'
                          ? 'Change to Evil'
                          : 'Change to Good'
                        : currentQuickAlignment === 'good'
                          ? 'Alignment: Good (click to mark Evil or clear)'
                          : currentQuickAlignment === 'evil'
                            ? 'Alignment: Evil (click to mark Good or clear)'
                            : 'Quickly mark alignment as Good or Evil';
                      const seatLabelsLower = new Set(
                        visibleReminders.map((r) => r.label.trim().toLowerCase())
                      );
                      // Hide tokens that have already been played on the circle:
                      // - Role tokens hide once all available copies are placed on the board.
                      // - Generic presets / custom tokens hide if already placed on this seat.
                      const availablePool = quickReminderPool.filter((entry) => {
                        if (entry.roleId) {
                          const holders = findReminderHolders(entry.roleId, entry.label);
                          const allowedCopies = entry.maxCopies > 0 ? entry.maxCopies : 1;
                          return holders.length < allowedCopies;
                        }
                        return !seatLabelsLower.has(entry.label.trim().toLowerCase());
                      });

                      const extraRootNodes = 1 + (canQuickSetAlignment ? 1 : 0) + (canQuickGrimPeek ? 1 : 0);
                      const needsPreDial = availablePool.length + extraRootNodes > 12;
                      const activeCat =
                        needsPreDial &&
                        reminderFanCategory &&
                        reminderFanCategory !== '__alignment__' &&
                        availablePool.some((e) => e.category === reminderFanCategory)
                          ? reminderFanCategory
                          : null;
                      const baseAngle = angle + Math.PI; // start pointing inward toward center

                      if (canQuickSetAlignment && !hasRoleForAlignment && reminderFanCategory === '__alignment__') {
                        const alignmentOptions: Array<{
                          value: 'good' | 'evil' | '';
                          label: string;
                          color: string;
                          title: string;
                        }> =
                          currentQuickAlignment === 'good'
                            ? [
                                { value: 'evil', label: 'Evil', color: '#b01c24', title: 'Mark as Evil (Red)' },
                                { value: '', label: 'Clear', color: '#7a7066', title: 'Clear alignment mark' },
                              ]
                            : currentQuickAlignment === 'evil'
                              ? [
                                  { value: 'good', label: 'Good', color: '#24629c', title: 'Mark as Good (Blue)' },
                                  { value: '', label: 'Clear', color: '#7a7066', title: 'Clear alignment mark' },
                                ]
                              : [
                                  { value: 'good', label: 'Good', color: '#24629c', title: 'Mark as Good (Blue)' },
                                  { value: 'evil', label: 'Evil', color: '#b01c24', title: 'Mark as Evil (Red)' },
                                ];
                        const alignRadius = 78;
                        fanOrbitRadiusRef.current = alignRadius;

                        return (
                          <div
                            data-testid="reminder-fan"
                            data-fan-level="alignment"
                            className="wt-fan-pop"
                            style={{ position: 'absolute', left: '50%', top: '50%', pointerEvents: 'none', zIndex: 42 }}
                          >
                            {alignmentOptions.map((opt, oIdx) => {
                              const a = baseAngle + (oIdx === 0 ? -Math.PI / 3 : Math.PI / 3);
                              const fx = ghostDx + Math.cos(a) * alignRadius;
                              const fy = ghostDy + Math.sin(a) * alignRadius;
                              const IconComp = opt.value === 'good' ? Shield : opt.value === 'evil' ? Flame : Eraser;
                              return (
                                <div
                                  key={opt.value || 'clear'}
                                  className="wt-rem-hover"
                                  style={{
                                    position: 'absolute',
                                    left: `${fx.toFixed(1)}px`,
                                    top: `${fy.toFixed(1)}px`,
                                    transform: 'translate(-50%, -50%)',
                                    pointerEvents: 'auto',
                                    display: 'inline-flex',
                                  }}
                                >
                                  <button
                                    type="button"
                                    data-testid="reminder-fan-alignment-option"
                                    data-alignment-action={opt.value || 'clear'}
                                    title={opt.title}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onQuickSetAlignment?.(p.id, opt.value);
                                      setOpenReminderFanSeatId(null);
                                      setReminderFanCategory(null);
                                    }}
                                    style={{
                                      position: 'relative',
                                      width: 64,
                                      height: 64,
                                      borderRadius: '999px',
                                      border: `2px solid ${opt.color}`,
                                      background: `radial-gradient(circle at 35% 28%, ${opt.color}ee, #18110e 92%)`,
                                      color: '#fff6e6',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: '3px',
                                      padding: '3px',
                                      cursor: 'pointer',
                                      boxShadow: `0 6px 18px rgba(0, 0, 0, 0.85), inset 0 0 10px ${opt.color}66`,
                                    }}
                                  >
                                    <IconComp size={20} strokeWidth={2.2} />
                                    <span
                                      style={{
                                        fontSize: '9.5px',
                                        fontWeight: 700,
                                        lineHeight: 1.05,
                                        textShadow: '0 1px 2px rgba(0, 0, 0, 0.85)',
                                      }}
                                    >
                                      {opt.label}
                                    </span>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        );
                      }

                      if (needsPreDial && !activeCat) {
                        const CATEGORY_META: Array<{
                          id: 'citizen' | 'stranger' | 'accomplice' | 'fiend' | 'wanderer' | 'myth' | 'common';
                          label: string;
                          color: string;
                          iconKey: string;
                        }> = [
                          { id: 'citizen', label: 'Citizens', color: TEAM_COLORS.citizen || '#24629c', iconKey: 'shield' },
                          { id: 'stranger', label: 'Strangers', color: TEAM_COLORS.stranger || '#277870', iconKey: 'moon' },
                          { id: 'accomplice', label: 'Accomplices', color: TEAM_COLORS.accomplice || '#b3441c', iconKey: 'flame' },
                          { id: 'fiend', label: 'Fiends', color: TEAM_COLORS.fiend || '#b01c24', iconKey: 'skull' },
                          { id: 'wanderer', label: 'Wanderers', color: TEAM_COLORS.wanderer || '#73449e', iconKey: 'crown' },
                          { id: 'myth', label: 'Myths', color: TEAM_COLORS.myth || '#b88428', iconKey: 'eye' },
                          { id: 'common', label: 'Common', color: '#b88428', iconKey: 'bookmark' },
                        ];

                        const preDialNodes: Array<{
                          id: string;
                          label: string;
                          color: string;
                          iconKey: string;
                          count: number | null;
                          badgeText?: string;
                          isAlignment?: boolean;
                          isGrimPeek?: boolean;
                          isCustomNew?: boolean;
                        }> = [];

                        for (const meta of CATEGORY_META) {
                          const countInCat = availablePool.filter((e) => e.category === meta.id).length;
                          if (countInCat > 0) {
                            preDialNodes.push({ ...meta, count: countInCat });
                          }
                        }
                        if (canQuickSetAlignment) {
                          preDialNodes.push({
                            id: '__alignment__',
                            label: alignmentNodeLabel,
                            color: alignmentNodeColor,
                            iconKey: 'scale',
                            count: null,
                            badgeText:
                              !hasRoleForAlignment && currentQuickAlignment
                                ? currentQuickAlignment === 'good'
                                  ? 'Good'
                                  : 'Evil'
                                : undefined,
                            isAlignment: true,
                          });
                        }
                        if (canQuickGrimPeek) {
                          preDialNodes.push({
                            id: '__grim_peek__',
                            label: 'Grim Peek',
                            color: '#b88428',
                            iconKey: 'eye',
                            count: null,
                            isGrimPeek: true,
                          });
                        }
                        preDialNodes.push({
                          id: '__custom_new__',
                          label: 'Custom...',
                          color: '#5e554d',
                          iconKey: 'feather',
                          count: null,
                          isCustomNew: true,
                        });

                        const preDialRadius = Math.max(88, Math.ceil((preDialNodes.length * 76) / (2 * Math.PI)));
                        fanOrbitRadiusRef.current = preDialRadius;

                        return (
                          <div
                            data-testid="reminder-fan"
                            data-fan-level="predial"
                            className="wt-fan-pop"
                            style={{ position: 'absolute', left: '50%', top: '50%', pointerEvents: 'none', zIndex: 42 }}
                          >
                            {preDialNodes.map((node, nIdx) => {
                              const a = baseAngle + (nIdx / Math.max(preDialNodes.length, 1)) * Math.PI * 2;
                              const fx = ghostDx + Math.cos(a) * preDialRadius;
                              const fy = ghostDy + Math.sin(a) * preDialRadius;
                              const nodeBg =
                                node.isAlignment && !hasRoleForAlignment && !currentQuickAlignment
                                  ? 'linear-gradient(135deg, rgba(36, 98, 156, 0.92) 0%, rgba(24, 17, 14, 0.96) 50%, rgba(176, 28, 36, 0.92) 100%)'
                                  : `radial-gradient(circle at 35% 28%, ${node.color}ee, #18110e 92%)`;
                              return (
                                <div
                                  key={node.id}
                                  className="wt-rem-hover"
                                  style={{
                                    position: 'absolute',
                                    left: `${fx.toFixed(1)}px`,
                                    top: `${fy.toFixed(1)}px`,
                                    transform: 'translate(-50%, -50%)',
                                    pointerEvents: 'auto',
                                    display: 'inline-flex',
                                  }}
                                >
                                  <button
                                    type="button"
                                    data-testid={
                                      node.isCustomNew
                                        ? 'reminder-fan-custom'
                                        : node.isAlignment
                                          ? 'reminder-fan-alignment'
                                          : node.isGrimPeek
                                            ? 'reminder-fan-grim-peek'
                                            : 'reminder-fan-category'
                                    }
                                    data-reminder-category={node.id}
                                    data-alignment-mode={node.isAlignment ? (hasRoleForAlignment ? 'flip' : 'pick') : undefined}
                                    data-alignment-action={node.isAlignment && hasRoleForAlignment ? nextFlipAlignment : undefined}
                                    data-current-alignment={node.isAlignment ? currentQuickAlignment || 'none' : undefined}
                                    title={
                                      node.isCustomNew
                                        ? 'Create a custom reminder token'
                                        : node.isAlignment
                                          ? alignmentNodeTitle
                                          : node.isGrimPeek
                                            ? `Send a private Grimoire Peek snapshot to ${p.name}`
                                            : `Show ${node.label} reminder tokens (${node.count})`
                                    }
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (node.isCustomNew) {
                                        setOpenReminderFanSeatId(null);
                                        setReminderFanCategory(null);
                                        setReminderModalState({
                                          mode: 'create',
                                          seatId: p.id,
                                          draft: '',
                                          color: REMINDER_COLOR_OPTIONS[4].hex,
                                          roleId: '',
                                        });
                                        return;
                                      }
                                      if (node.isAlignment && hasRoleForAlignment) {
                                        onQuickSetAlignment?.(p.id, nextFlipPayload);
                                        setOpenReminderFanSeatId(null);
                                        setReminderFanCategory(null);
                                        return;
                                      }
                                      if (node.isGrimPeek) {
                                        onQuickGrimoirePeek?.(p.id);
                                        setOpenReminderFanSeatId(null);
                                        setReminderFanCategory(null);
                                        return;
                                      }
                                      setReminderFanCategory(node.id);
                                    }}
                                    style={{
                                      position: 'relative',
                                      width: 64,
                                      height: 64,
                                      borderRadius: '999px',
                                      border: `2px solid ${node.color}`,
                                      background: nodeBg,
                                      color: '#fff6e6',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      gap: '2px',
                                      padding: '3px',
                                      cursor: 'pointer',
                                      boxShadow: `0 6px 18px rgba(0, 0, 0, 0.85), inset 0 0 10px ${node.color}66`,
                                    }}
                                  >
                                    {node.isAlignment ? (
                                      <Scale size={20} strokeWidth={2.1} />
                                    ) : node.isGrimPeek ? (
                                      <Eye size={20} strokeWidth={2.1} />
                                    ) : (
                                      <ReminderArtwork
                                        iconKey={node.iconKey}
                                        label={node.label}
                                        size={21}
                                        tintColor="#fff6e6"
                                      />
                                    )}
                                    <span
                                      style={{
                                        fontSize: '9px',
                                        fontWeight: 700,
                                        lineHeight: 1.05,
                                        maxWidth: '54px',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        textShadow: '0 1px 2px rgba(0, 0, 0, 0.85)',
                                      }}
                                    >
                                      {node.label}
                                    </span>
                                    {(node.count !== null || node.badgeText) && (
                                      <span
                                        style={{
                                          position: 'absolute',
                                          top: -4,
                                          right: -4,
                                          minWidth: 19,
                                          height: 19,
                                          padding: '0 4px',
                                          borderRadius: '999px',
                                          background: '#18110e',
                                          border: `1.5px solid ${node.color}`,
                                          color: '#f5dfa4',
                                          fontSize: node.badgeText ? '8.5px' : '9.5px',
                                          fontWeight: 800,
                                          display: 'grid',
                                          placeItems: 'center',
                                          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.85)',
                                        }}
                                      >
                                        {node.badgeText ?? node.count}
                                      </span>
                                    )}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        );
                      }

                      const scopedEntries = activeCat
                        ? availablePool.filter((e) => e.category === activeCat)
                        : availablePool;
                      const fanItems: Array<{
                        key: string;
                        label: string;
                        color: string;
                        iconKey: string;
                        roleId?: string;
                        roleName?: string;
                        maxCopies: number;
                        isCustom?: boolean;
                        isCustomNew?: boolean;
                        isAlignment?: boolean;
                        isGrimPeek?: boolean;
                      }> = activeCat
                        ? [...scopedEntries]
                        : [
                            ...scopedEntries,
                            ...(canQuickSetAlignment
                              ? [
                                  {
                                    key: '__alignment__',
                                    label: alignmentNodeLabel,
                                    color: alignmentNodeColor,
                                    iconKey: 'scale',
                                    maxCopies: 0,
                                    isAlignment: true,
                                  },
                                ]
                              : []),
                            ...(canQuickGrimPeek
                              ? [
                                  {
                                    key: '__grim_peek__',
                                    label: 'Grim Peek',
                                    color: '#b88428',
                                    iconKey: 'eye',
                                    maxCopies: 0,
                                    isGrimPeek: true,
                                  },
                                ]
                              : []),
                            {
                              key: '__custom_new__',
                              label: 'Custom...',
                              color: '#5e554d',
                              iconKey: 'feather',
                              maxCopies: 0,
                              isCustomNew: true,
                            },
                          ];
                      // 1 ring for <=12 tokens, or 2 staggered concentric rings for large categories (e.g. Citizens on heavy scripts).
                      const totalFan = fanItems.length;
                      const ringCounts: number[] =
                        totalFan <= 12
                          ? [totalFan]
                          : totalFan <= 26
                            ? [Math.min(10, Math.ceil(totalFan * 0.42)), totalFan - Math.min(10, Math.ceil(totalFan * 0.42))]
                            : [8, 14, totalFan - 22];
                      const ringRadii: number[] = [];
                      ringCounts.forEach((rc, rIdx) => {
                        const prevR = rIdx > 0 ? ringRadii[rIdx - 1] : 0;
                        const minR = rIdx === 0 ? (ringCounts.length === 1 ? 82 : 84) : prevR + 68;
                        ringRadii.push(Math.max(minR, Math.ceil((rc * 64) / (2 * Math.PI))));
                      });
                      const outerRadius = ringRadii[ringRadii.length - 1] || 82;
                      fanOrbitRadiusRef.current = outerRadius;
                      return (
                        <div
                          data-testid="reminder-fan"
                          data-fan-level={activeCat ? `category:${activeCat}` : 'direct'}
                          className="wt-fan-pop"
                          style={{ position: 'absolute', left: '50%', top: '50%', pointerEvents: 'none', zIndex: 42 }}
                        >
                          {fanItems.map((entry, fIdx) => {
                            let ringIdx = 0;
                            let idxInRing = fIdx;
                            while (ringIdx < ringCounts.length - 1 && idxInRing >= ringCounts[ringIdx]) {
                              idxInRing -= ringCounts[ringIdx];
                              ringIdx += 1;
                            }
                            const ringCount = ringCounts[ringIdx];
                            const ringRadius = ringRadii[ringIdx];
                            const ringPhaseOffset = ringIdx % 2 === 1 ? Math.PI / Math.max(ringCount, 1) : 0;
                            const a = baseAngle + ringPhaseOffset + (idxInRing / Math.max(ringCount, 1)) * Math.PI * 2;
                            const fx = ghostDx + Math.cos(a) * ringRadius;
                            const fy = ghostDy + Math.sin(a) * ringRadius;
                            const isCustomNew = 'isCustomNew' in entry && entry.isCustomNew;
                            const isAlignmentNode = 'isAlignment' in entry && entry.isAlignment;
                            const isGrimPeekNode = 'isGrimPeek' in entry && entry.isGrimPeek;
                            const rolePrefix = entry.roleName ? `${entry.roleName} - ` : '';
                            const remainingCopies =
                              !isCustomNew && !isAlignmentNode && !isGrimPeekNode && entry.roleId && entry.maxCopies > 1
                                ? Math.max(0, entry.maxCopies - findReminderHolders(entry.roleId, entry.label).length)
                                : 0;

                            const linkedRole = entry.roleId ? roleMap.get(entry.roleId) : undefined;
                            const fanBtnBg =
                              isAlignmentNode && !hasRoleForAlignment && !currentQuickAlignment
                                ? 'linear-gradient(135deg, rgba(36, 98, 156, 0.92) 0%, rgba(24, 17, 14, 0.96) 50%, rgba(176, 28, 36, 0.92) 100%)'
                                : `radial-gradient(circle at 35% 30%, ${entry.color}e6, #18110e)`;
                            const fanButton = (
                                <button
                                  type="button"
                                  data-testid={
                                    isCustomNew
                                      ? 'reminder-fan-custom'
                                      : isAlignmentNode
                                        ? 'reminder-fan-alignment'
                                        : isGrimPeekNode
                                          ? 'reminder-fan-grim-peek'
                                          : 'reminder-fan-item'
                                  }
                                  data-reminder-label={isAlignmentNode || isGrimPeekNode ? undefined : entry.label}
                                  data-alignment-mode={isAlignmentNode ? (hasRoleForAlignment ? 'flip' : 'pick') : undefined}
                                  data-alignment-action={isAlignmentNode && hasRoleForAlignment ? nextFlipAlignment : undefined}
                                  data-current-alignment={isAlignmentNode ? currentQuickAlignment || 'none' : undefined}
                                  title={
                                    isCustomNew
                                      ? 'Create a custom reminder token'
                                      : isAlignmentNode
                                        ? alignmentNodeTitle
                                        : isGrimPeekNode
                                          ? `Send a private Grimoire Peek snapshot to ${p.name}`
                                          : undefined
                                  }
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (isCustomNew) {
                                      setOpenReminderFanSeatId(null);
                                      setReminderFanCategory(null);
                                      setReminderModalState({
                                        mode: 'create',
                                        seatId: p.id,
                                        draft: '',
                                        color: REMINDER_COLOR_OPTIONS[4].hex,
                                        roleId: '',
                                      });
                                      return;
                                    }
                                    if (isAlignmentNode) {
                                      if (hasRoleForAlignment) {
                                        onQuickSetAlignment?.(p.id, nextFlipPayload);
                                        setOpenReminderFanSeatId(null);
                                        setReminderFanCategory(null);
                                        return;
                                      }
                                      setReminderFanCategory('__alignment__');
                                      return;
                                    }
                                    if (isGrimPeekNode) {
                                      onQuickGrimoirePeek?.(p.id);
                                      setOpenReminderFanSeatId(null);
                                      setReminderFanCategory(null);
                                      return;
                                    }
                                    onQuickAddReminder?.(p.id, {
                                      label: entry.label,
                                      color: entry.color,
                                      iconKey: entry.iconKey,
                                      roleId: entry.roleId,
                                      isCustom: entry.isCustom,
                                    });
                                    setOpenReminderFanSeatId(null);
                                    setReminderFanCategory(null);
                                  }}
                                  style={{
                                    position: 'relative',
                                    width: 56,
                                    height: 56,
                                    borderRadius: '999px',
                                    border: `2px solid ${entry.color}`,
                                    background: fanBtnBg,
                                    color: '#fff6e6',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: '1px',
                                    padding: '2px',
                                    cursor: 'pointer',
                                    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.85)',
                                  }}
                                >
                                  {isAlignmentNode ? (
                                    <Scale size={19} strokeWidth={2.1} />
                                  ) : isGrimPeekNode ? (
                                    <Eye size={19} strokeWidth={2.1} />
                                  ) : (
                                    <ReminderArtwork
                                      iconKey={entry.iconKey}
                                      label={entry.label}
                                      size={22}
                                      tintColor="#fff6e6"
                                    />
                                  )}
                                  <span
                                    style={{
                                      fontSize: entry.label.length > 12 ? '6.8px' : '7.5px',
                                      fontWeight: 700,
                                      lineHeight: 1.05,
                                      maxWidth: '46px',
                                      textAlign: 'center',
                                      display: '-webkit-box',
                                      WebkitLineClamp: 2,
                                      WebkitBoxOrient: 'vertical',
                                      overflow: 'hidden',
                                      overflowWrap: 'anywhere',
                                      wordBreak: 'break-word',
                                      textShadow: '0 1px 2px rgba(0, 0, 0, 0.85)',
                                    }}
                                  >
                                    {entry.label}
                                  </span>
                                  {isAlignmentNode && !hasRoleForAlignment && currentQuickAlignment && (
                                    <span
                                      style={{
                                        position: 'absolute',
                                        top: -4,
                                        right: -4,
                                        minWidth: 18,
                                        height: 18,
                                        padding: '0 4px',
                                        borderRadius: '999px',
                                        background: '#18110e',
                                        border: `1.5px solid ${entry.color}`,
                                        color: '#f5dfa4',
                                        fontSize: '8px',
                                        fontWeight: 800,
                                        display: 'grid',
                                        placeItems: 'center',
                                        boxShadow: '0 2px 5px rgba(0, 0, 0, 0.85)',
                                        pointerEvents: 'none',
                                      }}
                                    >
                                      {currentQuickAlignment === 'good' ? 'Good' : 'Evil'}
                                    </span>
                                  )}
                                  {remainingCopies > 1 && (
                                    <span
                                      data-testid="reminder-fan-copies-badge"
                                      style={{
                                        position: 'absolute',
                                        top: -4,
                                        right: -4,
                                        minWidth: 18,
                                        height: 18,
                                        padding: '0 4px',
                                        borderRadius: '999px',
                                        background: '#18110e',
                                        border: `1.5px solid ${entry.color}`,
                                        color: '#f5dfa4',
                                        fontSize: '9px',
                                        fontWeight: 800,
                                        display: 'grid',
                                        placeItems: 'center',
                                        boxShadow: '0 2px 5px rgba(0, 0, 0, 0.85)',
                                        pointerEvents: 'none',
                                      }}
                                    >
                                      ×{remainingCopies}
                                    </span>
                                  )}
                                  {entry.roleName && (
                                    <span
                                      data-testid="reminder-fan-role-badge"
                                      style={{
                                        position: 'absolute',
                                        bottom: -10,
                                        left: '50%',
                                        transform: 'translateX(-50%)',
                                        padding: '1px 6px',
                                        borderRadius: '999px',
                                        background: 'rgba(18, 13, 10, 0.98)',
                                        border: `1px solid ${entry.color}`,
                                        color: '#f5dfa4',
                                        fontSize: '8.5px',
                                        fontWeight: 700,
                                        lineHeight: 1.25,
                                        maxWidth: '92px',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        pointerEvents: 'none',
                                        zIndex: 5,
                                        boxShadow: '0 1px 5px rgba(0, 0, 0, 0.85)',
                                      }}
                                    >
                                      {entry.roleName}
                                    </span>
                                  )}
                                </button>
                            );

                            return (
                              <div
                                key={entry.key}
                                className="wt-rem-hover"
                                style={{
                                  position: 'absolute',
                                  left: `${fx.toFixed(1)}px`,
                                  top: `${fy.toFixed(1)}px`,
                                  transform: 'translate(-50%, -50%)',
                                  pointerEvents: 'auto',
                                  display: 'inline-flex',
                                }}
                              >
                                {isCustomNew || isAlignmentNode || isGrimPeekNode ? (
                                  fanButton
                                ) : (
                                  <ReminderTooltip
                                    token={{
                                      label: entry.label,
                                      color: entry.color,
                                      iconKey: entry.iconKey,
                                      roleId: entry.roleId,
                                    }}
                                    role={linkedRole}
                                    isPrivateNote={!canSeeGrim}
                                    delayMs={120}
                                    hint={
                                      remainingCopies > 1
                                        ? `Click to add ${rolePrefix}"${entry.label}" to ${p.name} (${remainingCopies} left)`
                                        : `Click to add ${rolePrefix}"${entry.label}" to ${p.name}`
                                    }
                                  >
                                    {fanButton}
                                  </ReminderTooltip>
                                )}
                                {entry.isCustom && !isCustomNew && onRemoveQuickCustomReminder && (
                                  <button
                                    type="button"
                                    className="wt-rem-hover-action"
                                    data-testid="reminder-fan-remove-custom"
                                    data-reminder-label={entry.label}
                                    aria-label={`Delete custom preset ${entry.label}`}
                                    title={`Remove "${entry.label}" from quick-add fan`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onRemoveQuickCustomReminder(entry.label);
                                    }}
                                    style={{
                                      position: 'absolute',
                                      top: -4,
                                      right: -4,
                                      width: 15,
                                      height: 15,
                                      borderRadius: '999px',
                                      border: '1px solid rgba(255, 238, 212, 0.85)',
                                      background: '#9e2626',
                                      color: '#fff6e6',
                                      display: 'grid',
                                      placeItems: 'center',
                                      padding: 0,
                                      cursor: 'pointer',
                                      zIndex: 20,
                                      boxShadow: '0 2px 6px rgba(0, 0, 0, 0.75)',
                                    }}
                                  >
                                    <X size={9} strokeWidth={2.8} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </>
                );
              })()}
            </div>

            {/* 2. OUTSIDE THE CIRCLE: Separate Player Pod (Underlayed beneath tokens; top-arc names sit above) */}
            {(() => {
              const videoTrack = videoTracks?.[p.id];
              const hasVideo = Boolean(videoTrack);
              const isSpeaking = speakingIds?.has(p.id) ?? false;
              const inVoice = connectedVoiceIds?.has(p.id) ?? false;
              const awayVoiceRoom = (!p.isEmpty && state.voicePresence?.[p.id]) || '';
              const isAwayInVoice = Boolean(awayVoiceRoom && awayVoiceRoom !== 'town-square');
              const isDisconnected = !p.isEmpty && !p.connected;
              const inSameAwayRoom = Boolean(activeVoiceRoom && awayVoiceRoom && activeVoiceRoom === awayVoiceRoom);
              const isPrivateAwayRoom = awayVoiceRoom.startsWith('private-');
              const canPrivilegeJoin = Boolean(isStoryteller || canSeeGrim);
              const canPlayerEnterBreakout = Boolean(
                !isSpectator && !state.whisperCurfewActive && state.phase !== 'night'
              );
              const myPendingVoiceReq =
                isAwayInVoice && isPrivateAwayRoom
                  ? state.voiceJoinRequests?.find((r) => r.requesterId === youId && r.roomId === awayVoiceRoom)
                  : undefined;
              const awayActionKind: 'direct' | 'request' | 'pending' | null =
                !isAwayInVoice || isYou || inSameAwayRoom
                  ? null
                  : canPrivilegeJoin && onDirectJoinVoiceRoom
                    ? 'direct'
                    : canPlayerEnterBreakout
                      ? isPrivateAwayRoom
                        ? myPendingVoiceReq && onCancelVoiceJoinRequest
                          ? 'pending'
                          : onRequestJoinVoiceRoom
                            ? 'request'
                            : null
                        : onDirectJoinVoiceRoom
                          ? 'direct'
                          : null
                      : null;
              const speakingPalette = getSpeakingColorPalette(p.speakingColor);
              const nameplateTheme = !p.isEmpty ? getNameplateTheme(p.nameplateTheme) : null;
              const nameplateStyle = p.nameplateStyle || 'halo';
              const usePodOutline = Boolean(
                nameplateTheme && nameplateStyle === 'pod' && !handUp && !isNominee
              );
              const useHaloPill = Boolean(nameplateTheme && nameplateStyle === 'halo');
              const useBarPill = Boolean(nameplateTheme && nameplateStyle === 'bar');
              const portraitDiameter = hasVideo ? videoDiameter : avatarSize;
              const nameAbove = sin < -0.15;
              const isOnTheBlock = Boolean(
                !p.isEmpty &&
                  state.onTheBlock &&
                  !state.onTheBlock.tied &&
                  state.onTheBlock.playerId === p.id
              );
              const canQuickWhisper = Boolean(
                !p.isEmpty && !isYou && !dragState && eligibleWhisperIds?.has(p.id) && onWhisperNeighbor
              );
              const showWhisperBubble = Boolean(
                !p.isEmpty && whisperNeighborIds?.has(p.id) && onWhisperNeighbor
              );
              const inActiveBreakoutRoom = Boolean(activeVoiceRoom && activeVoiceRoom !== 'town-square');
              const canQuickPrivateChat = Boolean(
                !p.isEmpty &&
                  !isYou &&
                  !isSpectator &&
                  !inSameAwayRoom &&
                  (!isAwayInVoice || inActiveBreakoutRoom) &&
                  !dragState &&
                  onInviteToPrivateChat &&
                  (isStoryteller || (state.phase !== 'night' && !state.whisperCurfewActive))
              );
              const quickPrivateChatLabel = inActiveBreakoutRoom
                ? `Invite ${p.name} to ${formatAwayVoiceLabel(activeVoiceRoom!)}`
                : `Request private chat with ${p.name}`;
              const canQuickFollow = Boolean(
                !p.isEmpty && !isYou && !dragState && onToggleFollow && (isStoryteller || (isSpectator && canSeeGrim))
              );
              const showEnterPrivateChatBubble = Boolean(quickChatBubblesOpen && canQuickPrivateChat);
              const showEnterFollowBubble = Boolean(quickChatBubblesOpen && canQuickFollow);
              const showAnyQuickBubble = showWhisperBubble || showEnterPrivateChatBubble || showEnterFollowBubble;
              return (
                <div
                  className="wt-seat wt-seat-pod"
                  style={{
                    position: 'absolute',
                    left: `${podX}%`,
                    top: `${podY}%`,
                    transform: 'translate(-50%, -50%)',
                    animationDelay: `${idx * 35 + 40}ms`,
                    zIndex: showAnyQuickBubble
                      ? 39
                      : selected || isNominee || isNominator || isPickAnchor || isOnTheBlock
                        ? 14
                        : isSpeaking
                          ? 12
                          : hasVideo
                            ? 9
                            : 7,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.2rem',
                  }}
                >
                  {showAnyQuickBubble && (
                    <div
                      className="wt-tab-content"
                      style={{
                        position: 'absolute',
                        bottom: handUp ? 'calc(100% + 22px)' : 'calc(100% + 8px)',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        zIndex: 29,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                      }}
                    >
                      {showWhisperBubble && (
                        <button
                          type="button"
                          data-testid="neighbor-whisper-bubble"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onWhisperNeighbor?.(p);
                          }}
                          title={`Whisper ${p.name}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.26rem',
                            padding: '0.22rem 0.56rem',
                            borderRadius: '999px',
                            background: 'linear-gradient(180deg, #b88836, #7d571c)',
                            border: '1.5px solid #f5dfa4',
                            color: '#fff8ea',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            letterSpacing: '0.02em',
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.75), 0 0 12px rgba(230, 194, 120, 0.5)',
                          }}
                        >
                          <MessageCircle size={12} strokeWidth={2.4} />
                          <span>Whisper</span>
                        </button>
                      )}
                      {showEnterPrivateChatBubble && (
                        <button
                          type="button"
                          data-testid="private-chat-bubble"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onInviteToPrivateChat?.(p.id);
                          }}
                          title={`Request private voice/chat room with ${p.name}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.24rem',
                            padding: '0.22rem 0.52rem',
                            borderRadius: '999px',
                            background: 'linear-gradient(180deg, #2d7a72, #1b4f4a)',
                            border: '1.5px solid #7ee6dc',
                            color: '#f0fffd',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            letterSpacing: '0.02em',
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.75), 0 0 12px rgba(79, 209, 197, 0.45)',
                          }}
                        >
                          <Volume2 size={12} strokeWidth={2.4} />
                          <span>{showWhisperBubble ? 'Chat' : 'Private Chat'}</span>
                        </button>
                      )}
                      {showEnterFollowBubble && (
                        <button
                          type="button"
                          data-testid="follow-seat-bubble"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFollow?.(p.id);
                          }}
                          title={isFollowed ? `Stop following ${p.name}` : `Auto-follow ${p.name} into voice/chat rooms`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.22rem',
                            padding: '0.22rem 0.5rem',
                            borderRadius: '999px',
                            background: isFollowed
                              ? 'linear-gradient(180deg, #c98f24, #84580d)'
                              : 'linear-gradient(180deg, #4b3860, #2c1f3b)',
                            border: `1.5px solid ${isFollowed ? '#ffe7a8' : '#c9b3e8'}`,
                            color: '#fff8ea',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.75)',
                          }}
                        >
                          <Eye size={12} strokeWidth={2.4} />
                          <span>{isFollowed ? 'Following' : 'Follow'}</span>
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    data-testid="player-pod"
                    data-seat-index={idx}
                    data-has-video={hasVideo ? 'true' : 'false'}
                    data-name-position={nameAbove ? 'above' : 'below'}
                    className={[
                      usePodOutline && !isDropTarget ? 'wt-nameplate-shimmer-border' : '',
                      isSpeaking ? 'wt-portrait-speaking' : '',
                    ]
                      .filter(Boolean)
                      .join(' ') || undefined}
                    onClick={() => handleSeatClick(p)}
                    {...seatPointerHandlers}
                    style={
                      {
                        '--speaking-rgb': speakingPalette.rgb,
                        position: 'relative',
                        width: portraitDiameter,
                        height: portraitDiameter,
                        padding: 0,
                        borderRadius: '999px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: isDraggingSeat
                          ? 'grabbing'
                          : canDragSeats
                            ? 'grab'
                            : isNonClickableWanderer
                              ? 'default'
                              : undefined,
                        touchAction: canDragSeats ? 'none' : undefined,
                        userSelect: canDragSeats ? 'none' : undefined,
                        transform: isDropTarget ? 'scale(1.06)' : undefined,
                        background: usePodOutline && nameplateTheme && !isDropTarget && !isDisconnected
                          ? `radial-gradient(circle at 35% 30%, var(--pod-avatar-top), var(--pod-avatar-bottom)) padding-box, ${nameplateTheme.gradient} border-box`
                          : p.isEmpty
                            ? 'rgba(20, 16, 14, 0.72)'
                            : 'radial-gradient(circle at 35% 30%, var(--pod-avatar-top), var(--pod-avatar-bottom))',
                        border: isDropTarget
                          ? '2.5px solid #f0cb75'
                          : usePodOutline && !isDisconnected
                            ? '3px solid transparent'
                            : `2.5px ${p.isEmpty || isAwayInVoice || isDisconnected ? 'dashed' : 'solid'} ${handUp
                              ? (customWax ? customWax.ring : '#e03e36')
                              : isNominee
                                ? '#f2b94b'
                                : isActiveChatPeer
                                  ? '#4fd1c5'
                                  : isSpeaking
                                    ? speakingPalette.bright
                                    : isDisconnected
                                      ? '#8a7f7a'
                                      : isAwayInVoice
                                        ? 'rgba(196, 152, 82, 0.72)'
                                        : selected
                                          ? 'var(--accent-brass)'
                                          : isYou
                                            ? 'var(--border-brass)'
                                            : p.isEmpty
                                              ? 'var(--border-subtle)'
                                              : 'var(--pod-avatar-border)'
                            }`,
                        boxShadow: isDropTarget
                          ? '0 0 20px rgba(240, 203, 117, 0.85), 0 6px 16px rgba(0, 0, 0, 0.75)'
                          : isNominee
                            ? '0 0 22px rgba(242, 185, 75, 0.85), 0 6px 14px rgba(0, 0, 0, 0.72)'
                            : handUp
                              ? `0 0 22px ${customWax ? customWax.glow : 'rgba(224, 62, 54, 0.82)'}, 0 6px 14px rgba(0, 0, 0, 0.72)`
                              : isActiveChatPeer
                                ? '0 0 18px rgba(79, 209, 197, 0.82), 0 0 0 2px rgba(79, 209, 197, 0.75), 0 6px 14px rgba(0, 0, 0, 0.7)'
                                : isSpeaking
                                  ? `0 0 18px rgba(${speakingPalette.rgb}, 0.65), 0 6px 14px rgba(0, 0, 0, 0.68)`
                                  : usePodOutline && nameplateTheme && !isDisconnected
                                    ? `0 0 14px ${nameplateTheme.glow}, 0 6px 14px rgba(0, 0, 0, 0.68)`
                                    : '0 6px 16px rgba(0, 0, 0, 0.68)',
                        opacity: isDraggingSeat ? 0.45 : p.isDead ? 0.68 : p.isEmpty ? 0.82 : 1,
                        transition: 'width 0.22s ease, height 0.22s ease, border-color 0.2s ease, box-shadow 0.2s ease, transform 0.16s ease, opacity 0.16s ease',
                      } as React.CSSProperties
                    }
                    title={
                      p.isEmpty
                        ? isStoryteller
                          ? canDragSeats
                            ? `Seat ${p.seat + 1} (open seat; click to manage, drag to move or swap)`
                            : `Seat ${p.seat + 1} (open seat; click to manage)`
                          : `Seat ${p.seat + 1} (open seat; click to claim)`
                        : canDragSeats
                          ? `${p.name}${p.pronouns ? ` (${p.pronouns})` : ''} (drag to move or swap)`
                          : `${p.name}${p.pronouns ? ` (${p.pronouns})` : ''}`
                    }
                  >
                    {/* Circular Video Medallion + Internal Bottom Name Bar */}
                    <div
                      data-testid="player-avatar"
                      data-speaking={isSpeaking ? 'true' : 'false'}
                      className="display-title"
                      style={{
                        position: 'relative',
                        width: '100%',
                        height: '100%',
                        borderRadius: '999px',
                        overflow: 'hidden',
                        color: p.isEmpty ? 'var(--text-muted)' : 'var(--text-primary)',
                        fontSize:
                          portraitDiameter >= 110
                            ? '1.35rem'
                            : portraitDiameter >= 85
                              ? '1.1rem'
                              : portraitDiameter >= 65
                                ? '0.95rem'
                                : '0.82rem',
                        fontWeight: 700,
                        display: 'grid',
                        placeItems: 'center',
                        paddingBottom: (!hiddenPortraitIds.has(p.id) && (videoTrack || p.avatarUrl)) ? 0 : '22%',
                        filter: isDisconnected
                          ? 'grayscale(1) brightness(0.55)'
                          : p.isDead
                            ? 'grayscale(0.95) brightness(0.64) contrast(1.08)'
                            : undefined,
                      }}
                    >
                      {p.isEmpty ? (
                        p.seat + 1
                      ) : hiddenPortraitIds.has(p.id) ? (
                        <span
                          style={
                            isAwayInVoice
                              ? { opacity: 0.45, transition: 'opacity 0.18s ease' }
                              : undefined
                          }
                        >
                          {getInitials(p.name)}
                        </span>
                      ) : videoTrack ? (
                        <VideoTile track={videoTrack} mirrored={isYou} />
                      ) : p.avatarUrl ? (
                        <AvatarImage
                          src={p.avatarUrl}
                          alt={p.name}
                          draggable={false}
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            display: 'block',
                            opacity: isAwayInVoice || p.isBrb ? 0.45 : 1,
                            filter: isAwayInVoice || p.isBrb ? 'saturate(0.45)' : undefined,
                            transition: 'opacity 0.18s ease, filter 0.18s ease',
                          }}
                        />
                      ) : (
                        <span
                          style={
                            isAwayInVoice
                              ? { opacity: 0.45, transition: 'opacity 0.18s ease' }
                              : undefined
                          }
                        >
                          {getInitials(p.name)}
                        </span>
                      )}

                      {/* Internal Bottom Name + Pronouns Bar inside the circular medallion (non-halo styles) */}
                      {!(useHaloPill && nameplateTheme) && (
                      <div
                        className="serif-body"
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          bottom: 0,
                          padding:
                            portraitDiameter >= 110
                              ? '12px 10px 8px'
                              : portraitDiameter >= 85
                                ? '9px 8px 6px'
                                : '7px 6px 5px',
                          background:
                            'linear-gradient(180deg, rgba(14, 10, 7, 0) 0%, rgba(14, 10, 7, 0.84) 36%, rgba(12, 8, 6, 0.96) 100%)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'flex-end',
                          lineHeight: 1.08,
                          textAlign: 'center',
                          pointerEvents: 'none',
                        }}
                      >
                        {useBarPill && nameplateTheme && (
                          <span
                            className="wt-nameplate-shimmer-bar"
                            aria-hidden="true"
                            style={{
                              width: '62%',
                              height: 3,
                              borderRadius: '999px',
                              marginBottom: 3,
                              background: nameplateTheme.gradient,
                            }}
                          />
                        )}
                        <div
                          style={{
                            display: 'inline-flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            maxWidth: '86%',
                          }}
                        >
                          <div
                            style={{
                              fontSize:
                                portraitDiameter >= 110
                                  ? '0.8rem'
                                  : portraitDiameter >= 85
                                    ? '0.73rem'
                                    : '0.66rem',
                              fontWeight: 600,
                              color: '#f4e8d2',
                              whiteSpace: 'nowrap',
                              maxWidth: '100%',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '0.18rem',
                              textShadow: '0 1px 4px rgba(0, 0, 0, 0.9)',
                            }}
                          >
                            <span
                              style={{
                                color: p.isEmpty ? 'var(--text-secondary)' : undefined,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {p.isEmpty ? `Seat ${p.seat + 1}` : p.name}
                            </span>
                            {!p.isEmpty && p.supporterTier === 'storyteller' && (
                              <span
                                title="Storyteller Supporter"
                                style={{ display: 'inline-flex', alignItems: 'center', color: '#e6c278', flexShrink: 0 }}
                              >
                                <BookOpen size={9} />
                              </span>
                            )}
                            {!p.isEmpty && p.supporterTier === 'player_pro' && (
                              <span
                                title="Inner Circle Supporter"
                                style={{ display: 'inline-flex', alignItems: 'center', color: '#d99a52', flexShrink: 0 }}
                              >
                                <Flame size={9} />
                              </span>
                            )}
                            {isSpeaking && (
                              <span className="wt-eq" aria-label="Speaking" style={{ color: speakingPalette.bright, flexShrink: 0 }}>
                                <span />
                                <span />
                                <span />
                              </span>
                            )}
                            {isYou && (
                              <span style={{ color: '#d4aa5a', fontSize: '0.62rem', fontStyle: 'italic', flexShrink: 0 }}>
                                (you)
                              </span>
                            )}
                          </div>
                          {p.pronouns && (
                            <div
                              style={{
                                fontSize: portraitDiameter >= 100 ? '0.64rem' : '0.58rem',
                                fontStyle: 'italic',
                                color: '#cbb48a',
                                whiteSpace: 'nowrap',
                                maxWidth: '100%',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                textShadow: '0 1px 3px rgba(0, 0, 0, 0.9)',
                              }}
                            >
                              {p.pronouns}
                            </div>
                          )}
                        </div>
                      </div>
                      )}
                    </div>

                    {/* Halo Pill Nameplate: overlaps the bottom edge of the circular medallion & speaking ring */}
                    {useHaloPill && nameplateTheme && (
                      <div
                        className="serif-body wt-nameplate-shimmer-border"
                        style={{
                          position: 'absolute',
                          bottom: -7,
                          left: '50%',
                          transform: 'translateX(-50%)',
                          zIndex: 5,
                          display: 'inline-flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          lineHeight: 1.08,
                          textAlign: 'center',
                          maxWidth: `${Math.max(88, Math.round(portraitDiameter * 0.96))}px`,
                          padding: portraitDiameter >= 100 ? '3px 9px' : '2px 7px',
                          borderRadius: '10px',
                          border: '2px solid transparent',
                          background: `linear-gradient(180deg, rgba(24, 17, 12, 0.96), rgba(14, 10, 8, 0.98)) padding-box, ${nameplateTheme.gradient} border-box`,
                          boxShadow: `0 0 10px ${nameplateTheme.glow}, 0 3px 8px rgba(0, 0, 0, 0.78)`,
                          pointerEvents: 'none',
                        }}
                      >
                        <div
                          style={{
                            fontSize:
                              portraitDiameter >= 110
                                ? '0.78rem'
                                : portraitDiameter >= 85
                                  ? '0.72rem'
                                  : '0.65rem',
                            fontWeight: 600,
                            color: '#f4e8d2',
                            whiteSpace: 'nowrap',
                            maxWidth: '100%',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.18rem',
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {p.name}
                          </span>
                          {p.supporterTier === 'storyteller' && (
                            <span title="Storyteller Supporter" style={{ display: 'inline-flex', alignItems: 'center', color: '#e6c278', flexShrink: 0 }}>
                              <BookOpen size={9} />
                            </span>
                          )}
                          {p.supporterTier === 'player_pro' && (
                            <span title="Inner Circle Supporter" style={{ display: 'inline-flex', alignItems: 'center', color: '#d99a52', flexShrink: 0 }}>
                              <Flame size={9} />
                            </span>
                          )}
                          {isSpeaking && (
                            <span className="wt-eq" aria-label="Speaking" style={{ color: speakingPalette.bright, flexShrink: 0 }}>
                              <span />
                              <span />
                              <span />
                            </span>
                          )}
                          {isYou && (
                            <span style={{ color: '#d4aa5a', fontSize: '0.6rem', fontStyle: 'italic', flexShrink: 0 }}>
                              (you)
                            </span>
                          )}
                        </div>
                        {p.pronouns && (
                          <div
                            style={{
                              fontSize: portraitDiameter >= 100 ? '0.62rem' : '0.56rem',
                              fontStyle: 'italic',
                              color: '#cbb48a',
                              whiteSpace: 'nowrap',
                              maxWidth: '100%',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {p.pronouns}
                          </div>
                        )}
                      </div>
                    )}

                    <ConnectionQualityBadge
                      quality={connectionQualities?.[p.id]}
                      inVoice={inVoice}
                      size="sm"
                      style={{ position: 'absolute', top: '50%', right: -9, transform: 'translateY(-50%)', zIndex: 4 }}
                    />

                    {/* Disconnected diagonal stripe hatch + crisp red Offline pill */}
                    {isDisconnected && (
                      <>
                        <div
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            inset: 0,
                            borderRadius: '999px',
                            backgroundImage:
                              'repeating-linear-gradient(-45deg, rgba(12, 10, 10, 0.42), rgba(12, 10, 10, 0.42) 5px, transparent 5px, transparent 10px)',
                            pointerEvents: 'none',
                            zIndex: 4,
                          }}
                        />
                        <span
                          data-testid="pod-offline-badge"
                          title={`${p.name} is offline (disconnected)`}
                          style={{
                            position: 'absolute',
                            top: '50%',
                            left: '50%',
                            transform: 'translate(-50%, -50%)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '0.16rem 0.48rem',
                            borderRadius: '999px',
                            fontSize: '0.66rem',
                            fontWeight: 700,
                            letterSpacing: '0.03em',
                            background: 'rgba(28, 14, 14, 0.94)',
                            border: '1.5px solid #c96862',
                            color: '#f7b9b5',
                            boxShadow: '0 3px 10px rgba(0, 0, 0, 0.85)',
                            zIndex: 6,
                            pointerEvents: 'none',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Offline
                        </span>
                      </>
                    )}

                    {/* BRB status badge anchored on pod (similar to Out / away in private room) */}
                    {!p.isEmpty && p.isBrb && !isDisconnected && (
                      <span
                        data-testid="pod-brb-badge"
                        title={`${p.name} is away (Be Right Back)`}
                        style={{
                          position: 'absolute',
                          top: '50%',
                          left: '50%',
                          transform: 'translate(-50%, -50%)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.2rem',
                          padding: '0.16rem 0.46rem',
                          borderRadius: '999px',
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          letterSpacing: '0.05em',
                          textTransform: 'uppercase',
                          background: 'rgba(28, 18, 10, 0.92)',
                          border: '1.5px solid #e6b85c',
                          color: '#ffe5ad',
                          boxShadow: '0 3px 10px rgba(0, 0, 0, 0.85)',
                          zIndex: 5,
                          pointerEvents: 'none',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <Coffee size={11} strokeWidth={2.5} />
                        BRB
                      </span>
                    )}

                    {/* Unmistakable Raised Hand / Counted Vote badge anchored at top of medallion */}
                    {handUp && (
                      <span
                        className="wt-wax-seal"
                        style={{
                          position: 'absolute',
                          top: -11,
                          left: '50%',
                          transform: 'translateX(-50%)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.2rem',
                          padding: '0.18rem 0.52rem',
                          borderRadius: '999px',
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          color: '#fff6e6',
                          background:
                            isSweepMode && isCounted && voted
                              ? 'radial-gradient(circle at 35% 30%, #6f9e64, #3b5f34)'
                              : customWax
                                ? customWax.background
                                : 'radial-gradient(circle at 35% 30%, #e8453c, #9a1418)',
                          border: `1.5px solid ${isSweepMode && isCounted && voted
                              ? '#d8f0cf'
                              : customWax
                                ? customWax.border
                                : '#ffe6d6'
                            }`,
                          boxShadow: `0 0 14px ${isSweepMode && isCounted && voted
                              ? 'rgba(141, 181, 130, 0.85)'
                              : customWax
                                ? customWax.glow
                                : 'rgba(224, 62, 54, 0.9)'
                            }, 0 3px 10px rgba(0, 0, 0, 0.78)`,
                          whiteSpace: 'nowrap',
                          zIndex: 6,
                          flexShrink: 0,
                        }}
                        title={
                          isSweepMode
                            ? isCounted && voted
                              ? 'Vote counted'
                              : 'Hand raised (awaiting dial)'
                            : voted
                              ? 'Vote cast'
                              : 'Hand raised'
                        }
                      >
                        {isSweepMode && isCounted && voted ? (
                          <>
                            <Check size={12} strokeWidth={3} />
                            Counted
                          </>
                        ) : (
                          <>
                            <Hand size={12} strokeWidth={2.6} />
                            {isSweepMode ? 'Ready' : voted ? 'Vote' : 'Up'}
                          </>
                        )}
                      </span>
                    )}
                  </button>

                  {/* Hover Hide/Show Portrait & Camera button (upper-left of pod, local per-viewer toggle) */}
                  {!p.isEmpty && !isYou && (
                    <button
                      type="button"
                      className={hiddenPortraitIds.has(p.id) ? undefined : 'wt-pod-hover-action'}
                      data-testid="pod-hide-portrait-btn"
                      aria-label={
                        hiddenPortraitIds.has(p.id)
                          ? `Show ${p.name}'s portrait and camera`
                          : `Hide ${p.name}'s portrait and camera`
                      }
                      title={
                        hiddenPortraitIds.has(p.id)
                          ? `Portrait & camera hidden for ${p.name} (click to show)`
                          : `Hide ${p.name}'s portrait & camera (local only)`
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        toggleHidePortrait(p.id);
                      }}
                      style={{
                        position: 'absolute',
                        top: 2,
                        left: 2,
                        width: 24,
                        height: 24,
                        borderRadius: '999px',
                        padding: 0,
                        display: 'grid',
                        placeItems: 'center',
                        background: hiddenPortraitIds.has(p.id)
                          ? 'linear-gradient(180deg, #5d4b3a, #3a2d22)'
                          : 'linear-gradient(180deg, #3a3430, #221d1a)',
                        border: `1.5px solid ${hiddenPortraitIds.has(p.id) ? '#e6c280' : '#b8a993'}`,
                        color: hiddenPortraitIds.has(p.id) ? '#ffe8b8' : '#efe5d1',
                        boxShadow: '0 3px 10px rgba(0, 0, 0, 0.8)',
                        cursor: 'pointer',
                        zIndex: 12,
                      }}
                    >
                      <ImageOff size={12} strokeWidth={hiddenPortraitIds.has(p.id) ? 2.4 : 2.2} />
                    </button>
                  )}

                  {/* Option C: Hover corner speaker icon on player pod for 1-click Private Chat / Current Room invite */}
                  {canQuickPrivateChat && !showEnterPrivateChatBubble && (
                    <button
                      type="button"
                      className="wt-pod-hover-action"
                      data-testid="pod-private-chat-btn"
                      aria-label={quickPrivateChatLabel}
                      title={quickPrivateChatLabel}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        onInviteToPrivateChat?.(p.id);
                      }}
                      style={{
                        position: 'absolute',
                        bottom: 2,
                        right: 2,
                        width: 24,
                        height: 24,
                        borderRadius: '999px',
                        padding: 0,
                        display: 'grid',
                        placeItems: 'center',
                        background: 'linear-gradient(180deg, #2d7a72, #1b4f4a)',
                        border: '1.5px solid #7ee6dc',
                        color: '#f0fffd',
                        boxShadow: '0 3px 10px rgba(0, 0, 0, 0.8), 0 0 10px rgba(79, 209, 197, 0.5)',
                        cursor: 'pointer',
                        zIndex: 12,
                      }}
                    >
                      <Volume2 size={12} strokeWidth={2.4} />
                    </button>
                  )}

                  {/* Option C: Hover Follow icon on player pod for STs & Grim-approved spectators */}
                  {canQuickFollow && !showEnterFollowBubble && (
                    <button
                      type="button"
                      className={isFollowed ? undefined : 'wt-pod-hover-action'}
                      data-testid="pod-follow-btn"
                      aria-label={isFollowed ? `Stop following ${p.name}` : `Follow ${p.name}`}
                      title={isFollowed ? `Following ${p.name} (click to stop)` : `Auto-follow ${p.name} into voice/chat rooms`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        onToggleFollow?.(p.id);
                      }}
                      style={{
                        position: 'absolute',
                        bottom: 2,
                        left: 2,
                        width: 24,
                        height: 24,
                        borderRadius: '999px',
                        padding: 0,
                        display: 'grid',
                        placeItems: 'center',
                        background: isFollowed
                          ? 'linear-gradient(180deg, #c98f24, #84580d)'
                          : 'linear-gradient(180deg, #4b3860, #2c1f3b)',
                        border: `1.5px solid ${isFollowed ? '#ffe7a8' : '#c9b3e8'}`,
                        color: '#fff8ea',
                        boxShadow: isFollowed
                          ? '0 0 12px rgba(242, 185, 75, 0.75), 0 3px 10px rgba(0, 0, 0, 0.8)'
                          : '0 3px 10px rgba(0, 0, 0, 0.8)',
                        cursor: 'pointer',
                        zIndex: 12,
                      }}
                    >
                      <Eye size={12} strokeWidth={2.4} />
                    </button>
                  )}

                  {/* Hover Whisper text-chat button (upper-right of pod; neighbors only for players, all seats for ST) */}
                  {canQuickWhisper && !showWhisperBubble && (
                    <button
                      type="button"
                      className="wt-pod-hover-action"
                      data-testid="pod-whisper-btn"
                      aria-label={`Whisper ${p.name}`}
                      title={`Whisper ${p.name}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        onWhisperNeighbor?.(p);
                      }}
                      style={{
                        position: 'absolute',
                        top: 2,
                        right: 2,
                        width: 24,
                        height: 24,
                        borderRadius: '999px',
                        padding: 0,
                        display: 'grid',
                        placeItems: 'center',
                        background: 'linear-gradient(180deg, #b88836, #7d571c)',
                        border: '1.5px solid #f5dfa4',
                        color: '#fff8ea',
                        boxShadow: '0 3px 10px rgba(0, 0, 0, 0.8), 0 0 10px rgba(230, 194, 120, 0.45)',
                        cursor: 'pointer',
                        zIndex: 12,
                      }}
                    >
                      <MessageCircle size={12} strokeWidth={2.4} />
                    </button>
                  )}

                  {/* Option B: Center ribbon overlay when player is away in a voice/whisper room */}
                  {isAwayInVoice && (
                    <div
                      data-testid="seat-away-voice-badge"
                      style={{
                        position: 'absolute',
                        top: Math.round(portraitDiameter / 2),
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        zIndex: 18,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '3px',
                        pointerEvents: 'none',
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.22rem',
                          padding: portraitDiameter >= 80 ? '0.14rem 0.46rem' : '0.1rem 0.36rem',
                          borderRadius: '999px',
                          background: 'linear-gradient(180deg, rgba(50, 36, 58, 0.96) 0%, rgba(28, 19, 36, 0.98) 100%)',
                          border: '1px solid rgba(196, 152, 82, 0.72)',
                          color: '#f3dfb8',
                          fontSize: portraitDiameter >= 80 ? '0.64rem' : '0.58rem',
                          fontWeight: 700,
                          letterSpacing: '0.02em',
                          whiteSpace: 'nowrap',
                          boxShadow: '0 3px 10px rgba(0, 0, 0, 0.72)',
                        }}
                        title={`${p.name} is currently in ${formatAwayVoiceLabel(awayVoiceRoom)}`}
                      >
                        <Headphones size={portraitDiameter >= 80 ? 10 : 9} color="#c49852" />
                        <span>{formatAwayVoiceLabel(awayVoiceRoom)}</span>
                      </span>

                      {awayActionKind === 'request' && onRequestJoinVoiceRoom && (
                        <button
                          type="button"
                          data-testid="seat-request-join-btn"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onRequestJoinVoiceRoom(awayVoiceRoom as VoiceRoomId);
                          }}
                          title={`Request to join ${p.name} in ${formatAwayVoiceLabel(awayVoiceRoom)}`}
                          style={{
                            pointerEvents: 'auto',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem',
                            padding: portraitDiameter >= 80 ? '0.12rem 0.44rem' : '0.08rem 0.34rem',
                            borderRadius: '999px',
                            background: 'linear-gradient(180deg, #b88836, #7d571c)',
                            border: '1px solid #f5dfa4',
                            color: '#fff8ea',
                            fontSize: portraitDiameter >= 80 ? '0.6rem' : '0.55rem',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            boxShadow: '0 3px 10px rgba(0, 0, 0, 0.72)',
                          }}
                        >
                          {portraitDiameter >= 76 ? 'Request to Join' : 'Request'}
                        </button>
                      )}

                      {awayActionKind === 'pending' && myPendingVoiceReq && onCancelVoiceJoinRequest && (
                        <button
                          type="button"
                          data-testid="seat-cancel-join-btn"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCancelVoiceJoinRequest(myPendingVoiceReq.id);
                          }}
                          title="Cancel join request"
                          style={{
                            pointerEvents: 'auto',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.18rem',
                            padding: portraitDiameter >= 80 ? '0.12rem 0.42rem' : '0.08rem 0.32rem',
                            borderRadius: '999px',
                            background: 'rgba(34, 24, 18, 0.94)',
                            border: '1px solid rgba(230, 194, 120, 0.72)',
                            color: '#f3d89c',
                            fontSize: portraitDiameter >= 80 ? '0.6rem' : '0.55rem',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            boxShadow: '0 3px 10px rgba(0, 0, 0, 0.72)',
                          }}
                        >
                          <span>Requested</span>
                          <X size={9} />
                        </button>
                      )}

                      {awayActionKind === 'direct' && onDirectJoinVoiceRoom && (
                        <button
                          type="button"
                          data-testid="seat-direct-join-btn"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDirectJoinVoiceRoom(awayVoiceRoom as VoiceRoomId);
                          }}
                          title={`Join ${p.name} in ${formatAwayVoiceLabel(awayVoiceRoom)}`}
                          style={{
                            pointerEvents: 'auto',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem',
                            padding: portraitDiameter >= 80 ? '0.12rem 0.48rem' : '0.08rem 0.36rem',
                            borderRadius: '999px',
                            background: 'linear-gradient(180deg, #b88836, #7d571c)',
                            border: '1px solid #f5dfa4',
                            color: '#fff8ea',
                            fontSize: portraitDiameter >= 80 ? '0.6rem' : '0.55rem',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            boxShadow: '0 3px 10px rgba(0, 0, 0, 0.72)',
                          }}
                        >
                          Join
                        </button>
                      )}
                    </div>
                  )}

                  {isDropTarget && (
                    <span
                      data-testid="seat-swap-badge"
                      style={{
                        fontSize: '0.6rem',
                        fontWeight: 700,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        padding: '0.08rem 0.44rem',
                        borderRadius: '999px',
                        color: '#fff6e6',
                        background: 'linear-gradient(180deg, #b38637, #7d5a1f)',
                        border: '1px solid rgba(245, 217, 150, 0.75)',
                        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.55)',
                        pointerEvents: 'none',
                      }}
                    >
                      Swap Seat
                    </span>
                  )}

                  {isOnTheBlock && state.onTheBlock && (
                    <span
                      data-testid="seat-on-the-block-badge"
                      title={`${p.name} is currently on the block with ${state.onTheBlock.votes} ${
                        state.onTheBlock.votes === 1 ? 'vote' : 'votes'
                      }`}
                      style={{
                        fontSize: '0.58rem',
                        fontWeight: 700,
                        letterSpacing: '0.05em',
                        textTransform: 'uppercase',
                        padding: '0.1rem 0.42rem',
                        borderRadius: '999px',
                        color: '#fff6e6',
                        background: 'linear-gradient(180deg, #9f2d24, #681712)',
                        border: '1px solid rgba(242, 180, 120, 0.8)',
                        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.65), 0 0 10px rgba(196, 74, 69, 0.35)',
                        pointerEvents: 'none',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      On Block · {state.onTheBlock.votes}
                    </span>
                  )}

                  {(isNominee || isNominator || isPickAnchor) && (
                    <span
                      data-testid="nomination-role-badge"
                      style={{
                        fontSize: '0.6rem',
                        fontWeight: 700,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        padding: '0.08rem 0.42rem',
                        borderRadius: '999px',
                        color: '#fff6e6',
                        background:
                          isNominee || (isPickAnchor && nominationPick?.anchorRole === 'nominee')
                            ? 'linear-gradient(180deg, #b8322e, #851d1b)'
                            : 'linear-gradient(180deg, #b38637, #7d5a1f)',
                        border: `1px solid ${isNominee || (isPickAnchor && nominationPick?.anchorRole === 'nominee')
                            ? 'rgba(242, 165, 160, 0.65)'
                            : 'rgba(245, 217, 150, 0.65)'
                          }`,
                        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.55)',
                        pointerEvents: 'none',
                      }}
                    >
                      {isNominee && isNominator
                        ? 'Self-Nominated'
                        : isNominee || (isPickAnchor && nominationPick?.anchorRole === 'nominee')
                          ? 'Nominee'
                          : 'Nominator'}
                    </span>
                  )}
                </div>
              );
            })()}
          </React.Fragment>
        );
      })}

      {/* Radial insertion beacon when dragging a seat into the gap between two adjacent seats */}
      {dragState?.target?.kind === 'insert' && count > 1 && (
        <svg
          viewBox="-100 -100 200 200"
          data-testid="seat-insert-indicator"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 25,
            overflow: 'visible',
          }}
        >
          <g
            transform={`rotate(${((dragState.target.gapAfterIdx + 0.5) / count) * 360})`}
            style={{ filter: 'drop-shadow(0 0 6px rgba(240, 203, 117, 0.9))' }}
          >
            <line
              x1="0"
              y1={-(tokenOrbitPct - 2) * 2}
              x2="0"
              y2={-(podOrbitPct + 2) * 2}
              stroke="#f0cb75"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray="4 3"
            />
            <circle
              cx="0"
              cy={-ringMidPct * 2}
              r="5.5"
              fill="#f0cb75"
              stroke="#241b15"
              strokeWidth="1.6"
            />
            <circle
              cx="0"
              cy={-podOrbitPct * 2}
              r="3.2"
              fill="#fff3cf"
            />
          </g>
        </svg>
      )}

      {/* Inline Custom Reminder Create / Edit Bar */}
      {reminderModalState && (
        <div
          data-testid="grim-reminder-editor"
          className="card wt-bottom-bar-pop"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            bottom: '4.4rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 70,
            padding: '0.55rem 0.75rem',
            borderRadius: '12px',
            border: '1.5px solid var(--border-brass)',
            background: 'linear-gradient(180deg, rgba(36, 25, 19, 0.98), rgba(20, 14, 11, 0.99))',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.85)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
          }}
        >
          <span style={{ fontSize: '0.74rem', fontWeight: 600, color: '#f3d89c', whiteSpace: 'nowrap' }}>
            {reminderModalState.mode === 'create' ? 'New Custom Reminder:' : 'Edit Custom Reminder:'}
          </span>
          <input
            data-testid="grim-custom-reminder-input"
            className="input"
            autoFocus
            maxLength={48}
            placeholder="e.g. Saw Evil"
            value={reminderModalState.draft}
            onChange={(e) =>
              setReminderModalState((prev) => (prev ? { ...prev, draft: e.target.value } : null))
            }
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setReminderModalState(null);
              } else if (e.key === 'Enter') {
                const label = reminderModalState.draft.trim();
                if (!label) return;
                if (reminderModalState.mode === 'create') {
                  const linkedRole = reminderModalState.roleId
                    ? roleMap.get(reminderModalState.roleId)
                    : undefined;
                  const tpl: QuickReminderTemplate = {
                    label,
                    color: reminderModalState.color || (linkedRole ? TEAM_COLORS[linkedRole.team] : '#b88428'),
                    iconKey: linkedRole?.iconKey || 'feather',
                    roleId: linkedRole?.id,
                    isCustom: true,
                  };
                  onQuickAddReminder?.(reminderModalState.seatId, tpl);
                  onSaveQuickCustomReminder?.(tpl);
                } else {
                  onQuickEditReminder?.(
                    reminderModalState.seatId,
                    reminderModalState.reminderId,
                    label
                  );
                }
                setReminderModalState(null);
              }
            }}
            style={{ width: '155px', padding: '0.32rem 0.5rem', fontSize: '0.78rem' }}
          />
          {reminderModalState.mode === 'create' && (
            <select
              data-testid="grim-custom-reminder-role"
              className="input"
              aria-label="Associated role"
              title="Optional role associated with this custom reminder"
              value={reminderModalState.roleId}
              onChange={(e) => {
                const nextRoleId = e.target.value;
                const picked = nextRoleId ? roleMap.get(nextRoleId) : undefined;
                setReminderModalState((prev) =>
                  prev && prev.mode === 'create'
                    ? {
                        ...prev,
                        roleId: nextRoleId,
                        color: picked ? TEAM_COLORS[picked.team] || prev.color : prev.color,
                      }
                    : prev
                );
              }}
              style={{ width: '140px', padding: '0.3rem 0.42rem', fontSize: '0.75rem' }}
            >
              <option value="">No role (Custom)</option>
              {state.script.roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          {reminderModalState.mode === 'create' && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }} role="radiogroup" aria-label="Reminder color">
              {REMINDER_COLOR_OPTIONS.map((opt) => {
                const selected = reminderModalState.color === opt.hex;
                return (
                  <button
                    key={opt.hex}
                    type="button"
                    aria-label={opt.name}
                    title={opt.name}
                    onClick={() =>
                      setReminderModalState((prev) =>
                        prev && prev.mode === 'create' ? { ...prev, color: opt.hex } : prev
                      )
                    }
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: '999px',
                      background: opt.hex,
                      border: selected ? '2px solid #fff6e6' : '1px solid rgba(255, 246, 230, 0.35)',
                      boxShadow: selected ? `0 0 8px ${opt.hex}` : 'none',
                      padding: 0,
                      cursor: 'pointer',
                    }}
                  />
                );
              })}
            </div>
          )}
          <button
            type="button"
            data-testid="grim-custom-reminder-save"
            className="btn btn-primary btn-sm"
            onClick={() => {
              const label = reminderModalState.draft.trim();
              if (!label) return;
              if (reminderModalState.mode === 'create') {
                const linkedRole = reminderModalState.roleId
                  ? roleMap.get(reminderModalState.roleId)
                  : undefined;
                const tpl: QuickReminderTemplate = {
                  label,
                  color: reminderModalState.color || (linkedRole ? TEAM_COLORS[linkedRole.team] : '#b88428'),
                  iconKey: linkedRole?.iconKey || 'feather',
                  roleId: linkedRole?.id,
                  isCustom: true,
                };
                onQuickAddReminder?.(reminderModalState.seatId, tpl);
                onSaveQuickCustomReminder?.(tpl);
              } else {
                onQuickEditReminder?.(
                  reminderModalState.seatId,
                  reminderModalState.reminderId,
                  label
                );
              }
              setReminderModalState(null);
            }}
          >
            {reminderModalState.mode === 'create' ? 'Add' : 'Save'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setReminderModalState(null)}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Floating cursor pill while dragging a seat */}
      {dragState && (() => {
        const dragged = players[dragState.sourceIdx];
        if (!dragged) return null;
        let actionLabel = 'Drop on a seat to swap, or between seats to move';
        if (dragState.target?.kind === 'swap') {
          const swapTargetId = dragState.target.targetId;
          const targetPlayer = players.find((pl) => pl.id === swapTargetId);
          actionLabel = `Swap with ${seatDisplayName(targetPlayer)}`;
        } else if (dragState.target?.kind === 'insert') {
          const beforePlayer = players[dragState.target.gapAfterIdx];
          const afterPlayer = players[(dragState.target.gapAfterIdx + 1) % count];
          actionLabel = `Place between ${seatDisplayName(beforePlayer)} & ${seatDisplayName(afterPlayer)}`;
        }
        return (
          <div
            data-testid="seat-drag-ghost"
            style={{
              position: 'fixed',
              left: dragState.clientX,
              top: dragState.clientY - 26,
              transform: 'translate(-50%, -100%)',
              zIndex: 9999,
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.1rem',
              padding: '0.32rem 0.68rem',
              borderRadius: '12px',
              background: 'linear-gradient(180deg, rgba(38, 28, 21, 0.96), rgba(20, 14, 11, 0.98))',
              border: '1.5px solid #e6c278',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.75), 0 0 14px rgba(230, 194, 120, 0.35)',
              whiteSpace: 'nowrap',
            }}
          >
            <div
              className="display-title"
              style={{ fontSize: '0.78rem', fontWeight: 700, color: '#f5ebd8' }}
            >
              {seatDisplayName(dragged)}
            </div>
            <div
              className="serif-body"
              style={{
                fontSize: '0.7rem',
                color: dragState.target ? '#f0cb75' : 'var(--text-secondary)',
              }}
            >
              {actionLabel}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
