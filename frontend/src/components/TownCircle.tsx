import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Crown, DoorOpen, Eye, Feather, Flame, Hand, Headphones, MessageCircle, Moon, Pencil, Sparkles, Sun, X } from 'lucide-react';
import type { Track } from 'livekit-client';
import type { ParticipantConnectionQuality, VoiceRoomId } from '../hooks/useMediaRoom';
import { ConnectionQualityBadge } from './ConnectionQualityBadge';
import { getNameplateTheme, getSpeakingColorPalette, getWaxSealPalette } from '../themes';
import { useTokenArtStyle } from '../tokenArt';
import { DEFAULT_WHISPER_TRAIL_STYLE, type WhisperTrailStyle } from '../whisperTrail';
import { WhisperTrailOverlay } from './WhisperTrailOverlay';
import type { GameSlot, GameState, Player, PointerStyle, ReminderToken, Role } from '../types/game';
import { HEARTH_SHADOW_THEMES } from '../utils/hearthShadow';
import { DeadVoteBadge, GravestoneMarker } from './DeadTokenMarkers';
import { ReminderTokenBadge } from './ReminderTokenBadge';
import { RoleIcon, TEAM_COLORS } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';
import { VideoTile } from './VideoTile';
import { PLATFORM_WANDERERS } from '../data/platformWanderers';

export interface PlayerGuess {
  roleId?: string;
  alignment?: 'good' | 'evil';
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
  videoTracks?: Record<string, Track>;
  speakingIds?: Set<string>;
  connectedVoiceIds?: Set<string>;
  connectionQualities?: Record<string, ParticipantConnectionQuality>;
  activeVoiceRoom?: VoiceRoomId;
  pointerStyleOverride?: PointerStyle;
  whisperTrailStyle?: WhisperTrailStyle;
  whisperNeighborIds?: Set<string>;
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
      return 'Whisper 1';
    case 'whisper-2':
      return 'Whisper 2';
    case 'whisper-3':
      return 'Whisper 3';
    case 'sanctum':
      return 'Sanctum';
    default:
      return 'Private';
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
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
 * Computes inward radial cluster offsets (inward distance `d` from token center,
 * tangential offset `t` perpendicular to the radius) so reminder tokens nest inside
 * the Town Circle without overlapping neighboring seats or the center text.
 */
function computeReminderClusterOffsets(
  total: number,
  tokenRadius: number,
  discSize: number,
  playerCount: number,
  extraRadialOffset = 0
): Array<{ d: number; t: number }> {
  if (total <= 0) return [];
  const gap = 2.5;
  const stepT = discSize + gap;
  const stepR = discSize * 0.92 + gap;
  const d0 = tokenRadius + discSize * 0.5 + 5 + extraRadialOffset;
  const wideAllowed = playerCount <= 12;

  let rows: number[];
  if (total === 1) rows = [1];
  else if (total === 2) rows = [2];
  else if (total === 3) rows = [2, 1];
  else if (total === 4) rows = [2, 2];
  else if (total === 5) rows = wideAllowed ? [3, 2] : [2, 2, 1];
  else {
    rows = [];
    let rem = total;
    const firstMax = wideAllowed ? 3 : 2;
    while (rem > 0) {
      const take = Math.min(rem, rows.length === 0 ? firstMax : 2);
      rows.push(take);
      rem -= take;
    }
  }

  const pts: Array<{ d: number; t: number }> = [];
  rows.forEach((rowCount, rIdx) => {
    const d = d0 + rIdx * stepR;
    const rowStepT = rIdx > 0 ? stepT * 0.96 : stepT;
    for (let i = 0; i < rowCount; i++) {
      const t = (i - (rowCount - 1) / 2) * rowStepT;
      pts.push({ d, t });
    }
  });
  return pts;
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
  videoTracks,
  speakingIds,
  connectedVoiceIds,
  connectionQualities,
  activeVoiceRoom,
  pointerStyleOverride,
  whisperTrailStyle = DEFAULT_WHISPER_TRAIL_STYLE,
  whisperNeighborIds,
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
  for (const r of PLATFORM_WANDERERS) roleMap.set(r.id, r);
  for (const r of state.customWanderers || []) roleMap.set(r.id, r);
  for (const r of state.script.roles) roleMap.set(r.id, r);
  const players = state.players;
  const count = players.length;

  const tokenArtStyle = useTokenArtStyle();
  const circleRef = useRef<HTMLDivElement | null>(null);
  const [circleSize, setCircleSize] = useState<number>(680);
  const [dragState, setDragState] = useState<SeatDragState | null>(null);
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
  const tokenOrbitPct = count <= 8 ? 24 : count <= 12 ? 26.5 : count <= 15 ? 28.5 : 30;
  const podOrbitPct = count <= 8 ? 43.5 : count <= 12 ? 45 : count <= 15 ? 46.5 : 47.5;
  const baseTokenDiameter = count <= 8 ? 77 : count <= 12 ? 66 : count <= 15 ? 58 : 48;
  const tokenDiameter = Math.round(baseTokenDiameter * scale);
  const ringMidPct = (tokenOrbitPct + podOrbitPct) / 2;

  // Pure circular video medallions with internal name bar: zero external box corners,
  // so adjacent pods pack cleanly right up to chord distance with maximum video diameter.
  const podOrbitRadius = circleSize * (podOrbitPct / 100);
  const tokenOrbitRadius = circleSize * (tokenOrbitPct / 100);
  const adjacentChord = count > 1 ? 2 * podOrbitRadius * Math.sin(Math.PI / count) : circleSize;
  const radialGap = podOrbitRadius - tokenOrbitRadius;
  const maxByChord = Math.floor(adjacentChord - 6);
  const maxByRadial = Math.floor((radialGap - tokenDiameter / 2 - 8) * 2);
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
  const pointerStagePct = Math.max(28, Math.min(48, ((tokenInnerEdgePct - 1.5) * 2) / 0.9));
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
        {state.phase === 'night' ? `Night ${state.dayNumber}` : `Day ${state.dayNumber}`}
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
        <div
          className="serif-body"
          style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.16rem' }}
        >
          {players.filter((p) => !p.isDead && !p.isEmpty).length} living ·{' '}
          {players.some((p) => p.isEmpty)
            ? `${players.filter((p) => !p.isEmpty).length}/${players.length} seated`
            : `${players.length} seated`}
        </div>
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
        const guess = !showGrim && !seatRevealed && !actualRole ? playerGuesses[p.id] : undefined;
        const guessedRole = guess?.roleId ? roleMap.get(guess.roleId) : undefined;
        const displayRole = actualRole || guessedRole;
        const isGuess = !actualRole && (!!guessedRole || !!guess?.alignment);

        const isYou = p.id === youId;
        const selected = p.id === selectedPlayerId;
        const voted = !!state.nomination?.votes?.[p.id];
        const isCounted = !!activeNomination?.counted?.[p.id];
        const isNextUp = nextSeatIdx === idx;
        const handUp = !!p.handRaised || voted;
        const customWax = getWaxSealPalette(p.waxSealColor);
        const isNominee = !!activeNomination && activeNomination.nomineeId === p.id;
        const isNominator = !!activeNomination && activeNomination.nominatorId === p.id;
        const isPickAnchor = !!nominationPick && nominationPick.anchorId === p.id;
        const isPickTarget = !!nominationPick && !p.isEmpty && nominationPick.anchorId !== p.id;
        const isDraggingSeat = dragState?.sourceId === p.id;
        const isDropTarget =
          dragState?.target?.kind === 'swap' && dragState.target.targetId === p.id;
        const seatPointerHandlers = makeSeatPointerHandlers(p.id, idx);

        // Distinct Blue (Good) vs Red (Evil) outer halo when a player has marked an alignment guess without a specific role
        const alignmentRing =
          !displayRole && guess?.alignment === 'good'
            ? '#2e78ba'
            : !displayRole && guess?.alignment === 'evil'
              ? '#b8252d'
              : null;

        const isFollowed =
          isSpectator && Boolean(canSeeGrim && followedPlayerId && p.id === followedPlayerId);

        const tokenOuterRing = isDropTarget
          ? '#f0cb75'
          : isNextUp
            ? '#f3d89c'
            : isSweepMode && isCounted && voted
              ? '#8db582'
              : isNominee || (isPickAnchor && nominationPick?.anchorRole === 'nominee')
                ? '#e04f4a'
                : isNominator || (isPickAnchor && nominationPick?.anchorRole === 'nominator')
                  ? '#d4aa5a'
                  : isPickTarget
                    ? 'rgba(212, 170, 90, 0.72)'
                    : handUp
                      ? (customWax ? customWax.ring : '#d94c46')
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
              className="wt-seat"
              style={{
                position: 'absolute',
                left: `${tokenX}%`,
                top: `${tokenY}%`,
                transform: 'translate(-50%, -50%)',
                animationDelay: `${idx * 35}ms`,
                zIndex: selected ? 24 : 20,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.18rem',
              }}
            >
              <div style={{ position: 'relative', display: 'inline-flex' }}>
              <RoleTooltip
                role={displayRole}
                subtitle={isGuess ? 'Your speculative guess' : undefined}
                showStorytellerMeta={isStoryteller}
              >
                <button
                  data-testid="role-token"
                  data-seat-index={idx}
                  className={`wt-seat-btn ${voted ? 'is-voted' : ''}`}
                  onClick={() => handleSeatClick(p)}
                  {...seatPointerHandlers}
                  style={{
                    position: 'relative',
                    background: 'transparent',
                    border: `2px solid ${tokenOuterRing}`,
                    borderRadius: '999px',
                    padding: '2px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: isDraggingSeat ? 'grabbing' : canDragSeats ? 'grab' : undefined,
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
                            ? '0 0 20px rgba(224, 79, 74, 0.85), 0 0 8px rgba(243, 216, 156, 0.5)'
                            : handUp
                              ? `0 0 18px ${customWax ? customWax.glow : 'rgba(217, 76, 70, 0.72)'}, 0 4px 14px rgba(0, 0, 0, 0.7)`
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
                      opacity: p.isDead ? 0.78 : 1,
                      filter: p.isDead ? 'saturate(0.48) brightness(0.88)' : 'none',
                    }}
                  >
                    <RoleIcon
                      role={displayRole}
                      diameter={tokenDiameter}
                      showName={!!displayRole}
                      isGuess={isGuess}
                      alignmentOverride={actualRole ? explicitAlignment : undefined}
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

                  {/* Alignment pill when a role's alignment is flipped or Wanderer alignment is visible */}
                  {isAlignmentFlipped && explicitAlignment && (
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
                        background: explicitAlignment === 'good' ? '#1c5385' : '#961920',
                        color: '#f5ebd8',
                        border: '1px solid rgba(255,245,228,0.45)',
                        boxShadow: '0 2px 5px rgba(0, 0, 0, 0.65)',
                        pointerEvents: 'none',
                        zIndex: 8,
                      }}
                      title={`Alignment: ${explicitAlignment === 'good' ? 'Good' : 'Evil'}`}
                    >
                      {explicitAlignment}
                    </span>
                  )}

                  {/* Alignment-only pill when marked Good (Blue) or Evil (Red) without a specific role */}
                  {!displayRole && guess?.alignment && (
                    <span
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
                        background: guess.alignment === 'good' ? '#1c5385' : '#961920',
                        color: '#f5ebd8',
                        border: '1px solid rgba(255,245,228,0.4)',
                        pointerEvents: 'none',
                      }}
                    >
                      {guess.alignment}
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
                  {isStoryteller && p.roleRevealed && !state.grimRevealed && (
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
                        zIndex: 8,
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

                  {/* Stamped wax seal for raised hand / active vote / counted vote */}
                  {handUp && (
                    <div
                      data-testid="token-attr"
                      data-attr-kind="hand"
                      className="wt-hand-badge wt-wax-seal"
                      style={{
                        position: 'absolute',
                        top: -7,
                        right: -7,
                        width: 26,
                        height: 26,
                        borderRadius: '999px',
                        background:
                          isSweepMode && isCounted && voted
                            ? 'radial-gradient(circle at 35% 30%, #6f9e64, #3b5f34)'
                            : customWax
                              ? customWax.background
                              : undefined,
                        border: `1.5px solid ${isSweepMode && isCounted && voted
                            ? '#d8f0cf'
                            : customWax
                              ? customWax.border
                              : '#f3d89c'
                          }`,
                        boxShadow: `0 0 12px ${isSweepMode && isCounted && voted
                            ? 'rgba(141, 181, 130, 0.85)'
                            : customWax
                              ? customWax.glow
                              : 'rgba(217, 76, 70, 0.85)'
                          }, 0 3px 8px rgba(0, 0, 0, 0.7)`,
                        display: 'grid',
                        placeItems: 'center',
                        zIndex: 9,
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
                        <Check size={13} strokeWidth={2.8} color="#f5fff2" />
                      ) : (
                        <Hand size={13} strokeWidth={2.5} color="#fff4df" />
                      )}
                    </div>
                  )}

                  {/* Dead vote indicator (red with skull when available, black when spent) */}
                  {p.isDead && (
                    <span data-testid="token-attr" data-attr-kind="dead-vote" style={{ display: 'contents' }}>
                      <DeadVoteBadge hasGhostVote={p.hasGhostVote} />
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
                const compRole = compPlayer.roleId
                  ? (companionState.script.roles.find((r) => r.id === compPlayer.roleId) ||
                      companionState.customWanderers?.find((r) => r.id === compPlayer.roleId) ||
                      PLATFORM_WANDERERS.find((r) => r.id === compPlayer.roleId))
                  : undefined;
                const compVisible = Boolean(compRole && (showGrim || isYou || companionState.grimRevealed || compPlayer.roleRevealed));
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
                          opacity: compPlayer.isDead ? 0.62 : 1,
                          filter: compPlayer.isDead ? 'grayscale(0.7)' : 'none',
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
              </div>

              {/* Visual Reminder Tokens (clustered inward along the seat's radius into the circle) */}
              {(() => {
                const visibleReminders = showGrim
                  ? p.reminders || []
                  : playerReminders?.[p.id] || [];
                if (visibleReminders.length === 0) return null;
                const remDiscSize = Math.round((count <= 10 ? 24 : 22) * Math.max(0.92, Math.min(2.4, scale)));
                const hasPerceivedPill = Boolean(
                  showGrim && p.perceivedRoleId && p.perceivedRoleId !== p.roleId && roleMap.has(p.perceivedRoleId)
                );
                // Top-arc seats point inward straight down where the "Sees:" pill sits; give a little extra clearance there.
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
                return (
                  <>
                    {visibleReminders.map((rem, rIdx) => {
                      const pt = offsets[rIdx] || { d: tokenDiameter / 2 + remDiscSize / 2 + 5, t: 0 };
                      const dx = inX * pt.d + tanX * pt.t;
                      const dy = inY * pt.d + tanY * pt.t;
                      return (
                        <div
                          key={rem.id}
                          style={{
                            position: 'absolute',
                            left: `calc(50% + ${dx.toFixed(1)}px)`,
                            top: `calc(50% + ${dy.toFixed(1)}px)`,
                            transform: 'translate(-50%, -50%)',
                            zIndex: 12,
                            pointerEvents: 'auto',
                          }}
                        >
                          <ReminderTokenBadge
                            token={rem}
                            role={rem.roleId ? roleMap.get(rem.roleId) : undefined}
                            variant="circle"
                            size={remDiscSize}
                            isPrivateNote={!canSeeGrim}
                          />
                        </div>
                      );
                    })}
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
              const showWhisperBubble = Boolean(
                !p.isEmpty && whisperNeighborIds?.has(p.id) && onWhisperNeighbor
              );
              return (
                <div
                  className="wt-seat"
                  style={{
                    position: 'absolute',
                    left: `${podX}%`,
                    top: `${podY}%`,
                    transform: 'translate(-50%, -50%)',
                    animationDelay: `${idx * 35 + 40}ms`,
                    zIndex: showWhisperBubble
                      ? 26
                      : selected || isNominee || isNominator || isPickAnchor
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
                  {showWhisperBubble && (
                    <button
                      type="button"
                      data-testid="neighbor-whisper-bubble"
                      className="wt-tab-content"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onWhisperNeighbor?.(p);
                      }}
                      title={`Whisper ${p.name}`}
                      style={{
                        position: 'absolute',
                        bottom: 'calc(100% + 6px)',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        zIndex: 28,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        padding: '0.26rem 0.62rem',
                        borderRadius: '999px',
                        background: 'linear-gradient(180deg, #b88836, #7d571c)',
                        border: '1.5px solid #f5dfa4',
                        color: '#fff8ea',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        letterSpacing: '0.02em',
                        whiteSpace: 'nowrap',
                        cursor: 'pointer',
                        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.75), 0 0 14px rgba(230, 194, 120, 0.55)',
                      }}
                    >
                      <MessageCircle size={13} strokeWidth={2.4} />
                      <span>Whisper</span>
                      <span
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          top: 'calc(100% - 1px)',
                          left: '50%',
                          transform: 'translateX(-50%)',
                          width: 0,
                          height: 0,
                          borderLeft: '5px solid transparent',
                          borderRight: '5px solid transparent',
                          borderTop: '6px solid #f5dfa4',
                        }}
                      />
                    </button>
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
                        cursor: isDraggingSeat ? 'grabbing' : canDragSeats ? 'grab' : undefined,
                        touchAction: canDragSeats ? 'none' : undefined,
                        userSelect: canDragSeats ? 'none' : undefined,
                        transform: isDropTarget ? 'scale(1.06)' : undefined,
                        background: usePodOutline && nameplateTheme && !isDropTarget
                          ? `radial-gradient(circle at 35% 30%, var(--pod-avatar-top), var(--pod-avatar-bottom)) padding-box, ${nameplateTheme.gradient} border-box`
                          : p.isEmpty
                            ? 'rgba(20, 16, 14, 0.72)'
                            : 'radial-gradient(circle at 35% 30%, var(--pod-avatar-top), var(--pod-avatar-bottom))',
                        border: isDropTarget
                          ? '2.5px solid #f0cb75'
                          : usePodOutline
                            ? '3px solid transparent'
                            : `2.5px ${p.isEmpty || isAwayInVoice ? 'dashed' : 'solid'} ${handUp
                              ? (customWax ? customWax.ring : '#d94c46')
                              : isNominee
                                ? 'var(--accent-brass)'
                                : isSpeaking
                                  ? speakingPalette.bright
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
                          : isSpeaking
                            ? `0 0 18px rgba(${speakingPalette.rgb}, 0.65), 0 6px 14px rgba(0, 0, 0, 0.68)`
                            : handUp
                              ? `0 0 18px ${customWax ? customWax.glow : 'rgba(217, 76, 70, 0.58)'}, 0 6px 14px rgba(0, 0, 0, 0.7)`
                              : usePodOutline && nameplateTheme
                                ? `0 0 14px ${nameplateTheme.glow}, 0 6px 14px rgba(0, 0, 0, 0.68)`
                                : '0 6px 16px rgba(0, 0, 0, 0.68)',
                        opacity: isDraggingSeat ? 0.45 : p.isDead ? 0.72 : p.isEmpty ? 0.82 : 1,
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
                        paddingBottom: videoTrack || p.avatarUrl ? 0 : '22%',
                      }}
                    >
                      {p.isEmpty ? (
                        p.seat + 1
                      ) : videoTrack ? (
                        <VideoTile track={videoTrack} mirrored={isYou} />
                      ) : p.avatarUrl ? (
                        <img
                          src={p.avatarUrl}
                          alt={p.name}
                          draggable={false}
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            display: 'block',
                            opacity: isAwayInVoice ? 0.45 : 1,
                            filter: isAwayInVoice ? 'saturate(0.45)' : undefined,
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
                            {!p.isEmpty && !p.connected && (
                              <span
                                style={{ color: '#e08d87', fontSize: '0.58rem', fontStyle: 'italic', flexShrink: 0 }}
                                title="Player disconnected"
                              >
                                (off)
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

                    {inVoice && (
                      <span
                        title="In voice room"
                        style={{
                          position: 'absolute',
                          top: '10%',
                          right: '8%',
                          width: 10,
                          height: 10,
                          borderRadius: '999px',
                          background: isSpeaking ? speakingPalette.hex : '#a5c79b',
                          border: '1.5px solid #18120e',
                          zIndex: 4,
                        }}
                      />
                    )}
                    <ConnectionQualityBadge
                      quality={connectionQualities?.[p.id]}
                      size="sm"
                      style={{ position: 'absolute', top: 0, right: 0, zIndex: 4 }}
                    />

                    {/* Unmistakable Raised Hand / Counted Vote badge anchored at top of medallion */}
                    {handUp && (
                      <span
                        className="wt-wax-seal"
                        style={{
                          position: 'absolute',
                          top: -9,
                          left: '50%',
                          transform: 'translateX(-50%)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.18rem',
                          padding: '0.14rem 0.42rem',
                          borderRadius: '999px',
                          fontSize: '0.64rem',
                          fontWeight: 700,
                          color: '#fff4df',
                          background:
                            isSweepMode && isCounted && voted
                              ? 'radial-gradient(circle at 35% 30%, #6f9e64, #3b5f34)'
                              : customWax
                                ? customWax.background
                                : undefined,
                          border: `1px solid ${isSweepMode && isCounted && voted
                              ? '#d8f0cf'
                              : customWax
                                ? customWax.border
                                : '#f3d89c'
                            }`,
                          boxShadow: '0 3px 8px rgba(0, 0, 0, 0.7)',
                          whiteSpace: 'nowrap',
                          zIndex: 5,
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
                            <Check size={11} strokeWidth={2.8} />
                            Counted
                          </>
                        ) : (
                          <>
                            <Hand size={11} strokeWidth={2.5} />
                            {isSweepMode ? 'Ready' : voted ? 'Vote' : 'Up'}
                          </>
                        )}
                      </span>
                    )}
                  </button>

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
