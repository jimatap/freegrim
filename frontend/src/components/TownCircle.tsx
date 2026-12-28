import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Crown, DoorOpen, Eye, Feather, Flame, Hand, MessageCircle, Pencil, Sparkles } from 'lucide-react';
import type { Track } from 'livekit-client';
import type { ParticipantConnectionQuality } from '../hooks/useMediaRoom';
import { ConnectionQualityBadge } from './ConnectionQualityBadge';
import { getNameplateTheme, getSpeakingColorPalette, getWaxSealPalette } from '../themes';
import type { GameState, Player, PointerStyle, ReminderToken, Role } from '../types/game';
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
  pointerStyleOverride?: PointerStyle;
  whisperNeighborIds?: Set<string>;
  onSelectPlayer: (p: Player) => void;
  onWhisperNeighbor?: (p: Player) => void;
  onSwapSeats?: (fromId: string, toId: string) => void;
  onMoveSeat?: (fromId: string, targetIndex: number) => void;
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
  sweepStartDeg?: number;
  sweepProgress?: number;
}> = ({
  style,
  nomineeAngleDeg,
  nominatorAngleDeg,
  isSweeping = false,
  sweepStartDeg = 0,
  sweepProgress = 0,
}) => {
  return (
    <svg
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
              href="/pointers/clock_hand.webp"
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
              href="/pointers/mace.webp"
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
              href="/pointers/parrying_dagger.webp"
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

      {/* Primary pointer rotating toward the nominated seat (or sweeping 360 deg during timed vote) */}
      <g
        data-pointer-hand="nominee"
        style={{
          transform: `rotate(${nomineeAngleDeg}deg)`,
          transformOrigin: '0px 0px',
          transition: isSweeping || sweepProgress > 0
            ? 'none'
            : 'transform 0.6s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {style === 'clock_hand' && (
          <image
            href="/pointers/clock_hand.webp"
            x="-34"
            y="-84"
            width="68"
            height="168"
            preserveAspectRatio="xMidYMid meet"
          />
        )}

        {style === 'axe' && (
          <image
            href="/pointers/axe.webp"
            x="-48"
            y="-88"
            width="96"
            height="152"
            preserveAspectRatio="xMidYMid meet"
          />
        )}

        {style === 'dagger' && (
          <image
            href="/pointers/dagger.webp"
            x="-36"
            y="-90"
            width="72"
            height="148"
            preserveAspectRatio="xMidYMid meet"
          />
        )}
      </g>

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
  pointerStyleOverride,
  whisperNeighborIds,
  onSelectPlayer,
  onWhisperNeighbor,
  onSwapSeats,
  onMoveSeat,
}) => {
  const roleMap = new Map<string, Role>();
  for (const r of PLATFORM_WANDERERS) roleMap.set(r.id, r);
  for (const r of state.customWanderers || []) roleMap.set(r.id, r);
  for (const r of state.script.roles) roleMap.set(r.id, r);
  const players = state.players;
  const count = players.length;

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

  // Fit cleanly inside the viewport height without scrolling, reserving room for the always-visible bottom control bar
  const maxSize = count <= 6 ? 600 : count <= 10 ? 680 : count <= 14 ? 760 : 810;
  const tokenOrbitPct = count <= 8 ? 27.5 : count <= 12 ? 29 : 30.5;
  const podOrbitPct = count <= 8 ? 47.5 : count <= 12 ? 48.5 : 49.5;
  const tokenDiameter = count <= 8 ? 70 : count <= 12 ? 60 : count <= 15 ? 52 : 46;
  const ringMidPct = (tokenOrbitPct + podOrbitPct) / 2;

  // Clamp portrait sizes against chord spacing and token clearance so player pods never overlap
  const podOrbitRadius = circleSize * (podOrbitPct / 100);
  const tokenOrbitRadius = circleSize * (tokenOrbitPct / 100);
  const adjacentChord = count > 1 ? 2 * podOrbitRadius * Math.sin(Math.PI / count) : circleSize;
  const radialGap = podOrbitRadius - tokenOrbitRadius;
  const podVerticalChrome = 40;
  const maxByChord = adjacentChord - podVerticalChrome - 10;
  const maxByRadial = (radialGap - tokenDiameter / 2 - 8) * 2 - podVerticalChrome;
  const maxPortraitFit = Math.max(40, Math.floor(Math.min(maxByChord, maxByRadial)));

  const targetAvatarSize = count <= 8 ? 82 : count <= 12 ? 68 : count <= 15 ? 56 : 48;
  const targetVideoDiameter = count <= 8 ? 94 : count <= 12 ? 78 : count <= 15 ? 64 : 54;
  const avatarSize = Math.min(targetAvatarSize, maxPortraitFit);
  const videoDiameter = Math.min(targetVideoDiameter, Math.max(avatarSize, maxPortraitFit + 4));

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
  const pointerAngleDeg = isSweepMode ? nomineeAngleDeg + sweepProgress * 360 : nomineeAngleDeg;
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
        width: `min(100%, ${maxSize}px, calc(100vh - 216px))`,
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
          border: `1.5px solid ${
            state.phase === 'night' ? 'var(--table-ring-night)' : 'var(--table-ring-day)'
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
          border: `1px dotted ${
            state.phase === 'night' ? 'var(--table-compass-night)' : 'var(--table-compass-day)'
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
          opacity: showPointer ? 0 : 0.24,
          transition: 'opacity 0.45s ease',
        }}
      >
        {state.phase === 'night' ? (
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
          border: `1px solid ${
            state.phase === 'night' ? 'var(--table-phase-border-night)' : 'var(--table-phase-border-day)'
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
          transition: 'opacity 0.4s ease, transform 0.4s var(--ease-spring)',
        }}
      >
        <div
          className="display-title"
          style={{
            fontSize: '1.08rem',
            fontWeight: 700,
            lineHeight: 1.18,
            color: '#f2e6cf',
            textShadow: '0 2px 8px rgba(0, 0, 0, 0.78)',
          }}
        >
          {state.script.name}
        </div>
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
        data-pointer-visible={showPointer ? 'true' : 'false'}
        data-pointer-style={pointerStyle}
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: '56%',
          height: '56%',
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
          nomineeAngleDeg={pointerAngleDeg}
          nominatorAngleDeg={nominatorAngleDeg}
          isSweeping={voteStatus === 'running'}
          sweepStartDeg={nomineeAngleDeg}
          sweepProgress={sweepProgress}
        />
      </div>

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
                zIndex: selected ? 22 : 16,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.18rem',
              }}
            >
              <RoleTooltip
                role={displayRole}
                subtitle={isGuess ? 'Your speculative guess' : undefined}
                showStorytellerMeta={isStoryteller}
              >
              <button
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
                    className="display-title"
                    style={{
                      position: 'absolute',
                      top: isFollowed ? 8 : -9,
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
                    style={{
                      position: 'absolute',
                      top: -4,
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
                {p.isDead && <GravestoneMarker tokenDiameter={tokenDiameter} />}

                {/* Stamped wax seal for raised hand / active vote / counted vote */}
                {handUp && (
                  <div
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
                      border: `1.5px solid ${
                        isSweepMode && isCounted && voted
                          ? '#d8f0cf'
                          : customWax
                          ? customWax.border
                          : '#f3d89c'
                      }`,
                      boxShadow: `0 0 12px ${
                        isSweepMode && isCounted && voted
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
                {p.isDead && <DeadVoteBadge hasGhostVote={p.hasGhostVote} />}

                {/* Silent Witness public badge (text-only participant) */}
                {p.isSilentWitness && !p.isEmpty && (
                  <div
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
                    title="Departed Guest: player left early"
                    style={{
                      position: 'absolute',
                      bottom: -7,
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

              {/* Compact role label right below token when token is small (<56px) */}
              {displayRole && tokenDiameter < 56 && (
                <RoleTooltip
                  role={displayRole}
                  subtitle={isGuess ? 'Your speculative guess' : undefined}
                  showStorytellerMeta={isStoryteller}
                >
                  <div
                    style={{
                      fontSize: '0.62rem',
                      fontWeight: 700,
                      color: TEAM_COLORS[displayRole.team],
                      background: 'rgba(20, 14, 11, 0.85)',
                      padding: '0 4px',
                      borderRadius: '3px',
                      whiteSpace: 'nowrap',
                      cursor: 'help',
                    }}
                  >
                    {displayRole.name}
                  </div>
                </RoleTooltip>
              )}

              {/* Visual Reminder Tokens (positioned absolutely below the token so adding reminders never shifts the role token up) */}
              {(() => {
                const visibleReminders = canSeeGrim
                  ? p.reminders || []
                  : playerReminders?.[p.id] || [];
                if (visibleReminders.length === 0) return null;
                const remDiscSize = count <= 10 ? 26 : 22;
                const hasPerceivedPill = Boolean(
                  canSeeGrim && p.perceivedRoleId && p.perceivedRoleId !== p.roleId && roleMap.has(p.perceivedRoleId)
                );
                return (
                  <div
                    style={{
                      position: 'absolute',
                      top: hasPerceivedPill ? 'calc(100% + 14px)' : 'calc(100% + 4px)',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      display: 'flex',
                      gap: '0.24rem',
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                      width: 'max-content',
                      maxWidth: '132px',
                      pointerEvents: 'auto',
                    }}
                  >
                    {visibleReminders.map((rem) => (
                      <ReminderTokenBadge
                        key={rem.id}
                        token={rem}
                        role={rem.roleId ? roleMap.get(rem.roleId) : undefined}
                        variant="circle"
                        size={remDiscSize}
                        isPrivateNote={!canSeeGrim}
                      />
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* 2. OUTSIDE THE CIRCLE: Separate Player Pod (Underlayed beneath tokens; top-arc names sit above) */}
            {(() => {
              const videoTrack = videoTracks?.[p.id];
              const hasVideo = Boolean(videoTrack);
              const isSpeaking = speakingIds?.has(p.id) ?? false;
              const inVoice = connectedVoiceIds?.has(p.id) ?? false;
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
                  ? 18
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
                data-has-video={hasVideo ? 'true' : 'false'}
                data-name-position={nameAbove ? 'above' : 'below'}
                className={usePodOutline && !isDropTarget ? 'wt-nameplate-shimmer-border' : undefined}
                onClick={() => handleSeatClick(p)}
                {...seatPointerHandlers}
                style={{
                  display: 'flex',
                  flexDirection: nameAbove ? 'column-reverse' : 'column',
                  alignItems: 'center',
                  gap: '0.18rem',
                  padding: nameAbove ? '0.24rem 0.34rem 0.2rem' : '0.2rem 0.34rem 0.24rem',
                  borderRadius: '18px',
                  cursor: isDraggingSeat ? 'grabbing' : canDragSeats ? 'grab' : undefined,
                  touchAction: canDragSeats ? 'none' : undefined,
                  userSelect: canDragSeats ? 'none' : undefined,
                  transform: isDropTarget ? 'scale(1.06)' : undefined,
                  background: usePodOutline && nameplateTheme && !isDropTarget
                    ? `linear-gradient(180deg, var(--pod-bg-top), var(--pod-bg-bottom)) padding-box, ${nameplateTheme.gradient} border-box`
                    : p.isEmpty
                    ? 'rgba(20, 16, 14, 0.72)'
                    : 'linear-gradient(180deg, var(--pod-bg-top), var(--pod-bg-bottom))',
                  border: isDropTarget
                    ? '2px solid #f0cb75'
                    : usePodOutline
                    ? '2px solid transparent'
                    : `1.5px ${p.isEmpty ? 'dashed' : 'solid'} ${
                        handUp
                          ? (customWax ? customWax.ring : '#d94c46')
                          : isNominee
                          ? 'var(--accent-brass)'
                          : isSpeaking
                          ? speakingPalette.hex
                          : selected
                          ? 'var(--accent-brass)'
                          : isYou
                          ? 'var(--border-brass)'
                          : p.isEmpty
                          ? 'var(--border-subtle)'
                          : 'var(--border-strong)'
                      }`,
                  boxShadow: isDropTarget
                    ? '0 0 20px rgba(240, 203, 117, 0.85), 0 4px 14px rgba(0, 0, 0, 0.75)'
                    : handUp
                    ? `0 0 16px ${customWax ? customWax.glow : 'rgba(217, 76, 70, 0.55)'}, 0 4px 12px rgba(0, 0, 0, 0.7)`
                    : isSpeaking
                    ? `0 0 14px rgba(${speakingPalette.rgb}, 0.45), 0 4px 12px rgba(0, 0, 0, 0.65)`
                    : usePodOutline && nameplateTheme
                    ? `0 0 12px ${nameplateTheme.glow}, 0 4px 12px rgba(0, 0, 0, 0.68)`
                    : '0 4px 12px rgba(0, 0, 0, 0.65)',
                  opacity: isDraggingSeat ? 0.45 : p.isDead ? 0.72 : p.isEmpty ? 0.8 : 1,
                  transition: 'border-color 0.2s ease, box-shadow 0.2s ease, transform 0.16s ease, opacity 0.16s ease',
                }}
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
                {/* Circular Portrait, Live Camera, or Initials */}
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  <div
                    data-testid="player-avatar"
                    data-speaking={isSpeaking ? 'true' : 'false'}
                    className={`display-title${isSpeaking ? ' wt-portrait-speaking' : ''}`}
                    style={
                      {
                        '--speaking-rgb': speakingPalette.rgb,
                        width: portraitDiameter,
                        height: portraitDiameter,
                        borderRadius: '999px',
                        overflow: 'hidden',
                        background: p.isEmpty
                          ? 'rgba(18, 14, 12, 0.6)'
                          : 'radial-gradient(circle at 35% 30%, var(--pod-avatar-top), var(--pod-avatar-bottom))',
                        border: `2px ${p.isEmpty ? 'dashed' : 'solid'} ${
                          isSpeaking ? speakingPalette.bright : isYou ? 'var(--accent-brass)' : 'var(--pod-avatar-border)'
                        }`,
                        color: p.isEmpty ? 'var(--text-muted)' : 'var(--text-primary)',
                        fontSize: avatarSize >= 60 ? '1.05rem' : avatarSize >= 50 ? '0.92rem' : '0.8rem',
                        fontWeight: 700,
                        display: 'grid',
                        placeItems: 'center',
                        transition: 'width 0.22s ease, height 0.22s ease, border-color 0.18s ease, box-shadow 0.18s ease, filter 0.18s ease',
                      } as React.CSSProperties
                    }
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
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      getInitials(p.name)
                    )}
                  </div>
                  {inVoice && (
                    <span
                      title="In voice room"
                      style={{
                        position: 'absolute',
                        bottom: 2,
                        right: 2,
                        width: 10,
                        height: 10,
                        borderRadius: '999px',
                        background: isSpeaking ? speakingPalette.hex : '#a5c79b',
                        border: '1.5px solid #18120e',
                      }}
                    />
                  )}
                  <ConnectionQualityBadge
                    quality={connectionQualities?.[p.id]}
                    size="sm"
                    style={{ position: 'absolute', top: -2, right: -2, zIndex: 3 }}
                  />
                </div>

                {/* Name + Pronouns */}
                <div
                  className={`serif-body${useHaloPill ? ' wt-nameplate-shimmer-border' : ''}`}
                  style={{
                    position: useBarPill ? 'relative' : undefined,
                    overflow: useBarPill ? 'hidden' : undefined,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    lineHeight: 1.12,
                    textAlign: 'center',
                    padding: useHaloPill
                      ? '0.18rem 0.55rem'
                      : useBarPill
                      ? '0.26rem 0.55rem 0.16rem'
                      : undefined,
                    borderRadius: useHaloPill ? '10px' : useBarPill ? '8px' : undefined,
                    border: useHaloPill
                      ? '2px solid transparent'
                      : useBarPill && nameplateTheme
                      ? `1px solid ${nameplateTheme.borderTint}`
                      : undefined,
                    background: useHaloPill && nameplateTheme
                      ? `linear-gradient(180deg, rgba(26, 19, 14, 0.96), rgba(16, 12, 9, 0.98)) padding-box, ${nameplateTheme.gradient} border-box`
                      : useBarPill
                      ? 'rgba(18, 13, 10, 0.94)'
                      : undefined,
                    boxShadow: useHaloPill && nameplateTheme
                      ? `0 0 10px ${nameplateTheme.glow}, inset 0 1px 0 rgba(255, 255, 255, 0.08)`
                      : undefined,
                  }}
                >
                  {useBarPill && nameplateTheme && (
                    <span
                      className="wt-nameplate-shimmer-bar"
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        height: 3,
                        background: nameplateTheme.gradient,
                      }}
                    />
                  )}
                  <div
                    style={{
                      fontSize: count > 12 ? '0.76rem' : '0.84rem',
                      fontWeight: 600,
                      color: '#efe5d1',
                      whiteSpace: 'nowrap',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.24rem',
                    }}
                  >
                    <span style={{ color: p.isEmpty ? 'var(--text-secondary)' : undefined }}>
                      {p.isEmpty ? `Seat ${p.seat + 1}` : p.name}
                    </span>
                    {p.isEmpty && (
                      <span
                        style={{
                          color: isStoryteller ? 'var(--text-muted)' : 'var(--accent-brass)',
                          fontSize: '0.64rem',
                          fontStyle: 'italic',
                        }}
                      >
                        {isStoryteller ? '(open)' : '(claim)'}
                      </span>
                    )}
                    {!p.isEmpty && p.supporterTier === 'storyteller' && (
                      <span
                        title="Storyteller Supporter"
                        style={{ display: 'inline-flex', alignItems: 'center', color: '#e6c278' }}
                      >
                        <BookOpen size={10} />
                      </span>
                    )}
                    {!p.isEmpty && p.supporterTier === 'player_pro' && (
                      <span
                        title="Inner Circle Supporter"
                        style={{ display: 'inline-flex', alignItems: 'center', color: '#d99a52' }}
                      >
                        <Flame size={10} />
                      </span>
                    )}
                    {isSpeaking && (
                      <span className="wt-eq" aria-label="Speaking" style={{ color: speakingPalette.bright }}>
                        <span />
                        <span />
                        <span />
                      </span>
                    )}
                    {isYou && (
                      <span style={{ color: '#d4aa5a', fontSize: '0.66rem', fontStyle: 'italic' }}>
                        (you)
                      </span>
                    )}
                    {!p.isEmpty && !p.connected && (
                      <span
                        style={{ color: '#e08d87', fontSize: '0.62rem', fontStyle: 'italic' }}
                        title="Player disconnected"
                      >
                        (offline)
                      </span>
                    )}
                  </div>
                  {p.pronouns && (
                    <div
                      style={{
                        fontSize: '0.66rem',
                        fontStyle: 'italic',
                        color: '#bfa980',
                        whiteSpace: 'nowrap',
                        maxWidth: '88px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {p.pronouns}
                    </div>
                  )}
                </div>

                {/* Unmistakable Raised Hand / Counted Vote badge directly on the player pod */}
                {handUp && (
                  <span
                    className="wt-wax-seal"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.18rem',
                      padding: '0.14rem 0.38rem',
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
                      border: `1px solid ${
                        isSweepMode && isCounted && voted
                          ? '#d8f0cf'
                          : customWax
                          ? customWax.border
                          : '#f3d89c'
                      }`,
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
                    border: `1px solid ${
                      isNominee || (isPickAnchor && nominationPick?.anchorRole === 'nominee')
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
