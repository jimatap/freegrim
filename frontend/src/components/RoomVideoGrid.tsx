import React, { useMemo, useState } from 'react';
import {
  BellRing,
  Eye,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { formatVoiceRoomLabel, type MediaRoomState } from '../hooks/useMediaRoom';
import { getSpeakingColorPalette } from '../themes';
import type { CoStoryteller, Player, Role, SpeakingColorId } from '../types/game';
import { ConnectionQualityBadge } from './ConnectionQualityBadge';
import { RoleIcon } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';
import type { PlayerGuess } from './TownCircle';
import { VideoTile } from './VideoTile';

interface Props {
  media: MediaRoomState;
  players: Player[];
  roles?: Role[];
  isStoryteller?: boolean;
  canSeeGrim?: boolean;
  isSpectator?: boolean;
  grimRevealed?: boolean;
  playerGuesses?: Record<string, PlayerGuess>;
  onSelectPlayer?: (player: Player) => void;
  hostUserId?: string;
  hostName?: string;
  hostAvatarUrl?: string;
  hostSpeakingColor?: SpeakingColorId;
  coHost?: CoStoryteller;
  coHosts?: CoStoryteller[];
  inviteTargets?: { id: string; name: string }[];
  onInviteToRoom?: (targetId: string) => void;
  followingPlayerName?: string;
  onStopFollowing?: () => void;
  open: boolean;
  minimized?: boolean;
  onToggleMinimize?: () => void;
  onLeaveRoom: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getStageLayout(count: number): {
  cols: number;
  rows: number;
  width: string;
  centerLast?: boolean;
} {
  if (count <= 1) {
    return { cols: 1, rows: 1, width: 'min(760px, calc(100% - 132px))' };
  }
  if (count === 2) {
    return { cols: 2, rows: 1, width: 'min(1080px, calc(100% - 132px))' };
  }
  if (count === 3) {
    return { cols: 2, rows: 2, width: 'min(1020px, calc(100% - 132px))', centerLast: true };
  }
  if (count === 4) {
    return { cols: 2, rows: 2, width: 'min(1060px, calc(100% - 132px))' };
  }
  if (count <= 6) {
    return { cols: 3, rows: 2, width: 'min(1160px, calc(100% - 132px))' };
  }
  if (count <= 9) {
    return { cols: 3, rows: 3, width: 'min(1180px, calc(100% - 132px))' };
  }
  return {
    cols: 4,
    rows: Math.ceil(count / 4),
    width: 'min(1240px, calc(100% - 132px))',
  };
}

export const RoomVideoGrid: React.FC<Props> = ({
  media,
  players,
  roles = [],
  isStoryteller = false,
  canSeeGrim,
  isSpectator = false,
  grimRevealed = false,
  playerGuesses = {},
  onSelectPlayer,
  hostUserId,
  hostName,
  hostAvatarUrl,
  hostSpeakingColor,
  coHost,
  coHosts,
  inviteTargets = [],
  onInviteToRoom,
  followingPlayerName,
  onStopFollowing,
  open,
  minimized = false,
  onToggleMinimize,
  onLeaveRoom,
}) => {
  const [videoOnly, setVideoOnly] = useState(false);
  const [showInvitePicker, setShowInvitePicker] = useState(false);

  const playerMap = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of players) {
      map.set(p.id, p);
    }
    return map;
  }, [players]);

  const roleMap = useMemo(() => {
    const map = new Map<string, Role>();
    for (const r of roles) {
      map.set(r.id, r);
    }
    return map;
  }, [roles]);

  const showGrim = canSeeGrim ?? isStoryteller;

  const enrichedParticipants = useMemo(() => {
    const list = media.participants.map((p) => {
      const seat = playerMap.get(p.identity);
      const seatRevealed = Boolean(seat?.roleRevealed || grimRevealed);
      const canSeeActualRole = Boolean(seat && (showGrim || seatRevealed || p.isLocal));
      const actualRole = canSeeActualRole && seat?.roleId ? roleMap.get(seat.roleId) : undefined;
      const guess =
        seat && !showGrim && !seatRevealed && !p.isLocal && !actualRole
          ? playerGuesses[seat.id]
          : undefined;
      const guessedRole = guess?.roleId ? roleMap.get(guess.roleId) : undefined;
      const displayRole = actualRole || guessedRole;
      const isGuess = Boolean(!actualRole && (guessedRole || guess?.alignment));
      const alignmentGuess = !displayRole ? guess?.alignment : undefined;

      const isHost = Boolean(hostUserId && p.identity === hostUserId);
      const effectiveCoHosts = coHosts && coHosts.length > 0 ? coHosts : coHost ? [coHost] : [];
      const matchedCoHost = effectiveCoHosts.find((ch) => ch.id === p.identity);
      const isCoHost = Boolean(matchedCoHost);
      const displayName =
        seat?.name ||
        (isHost && hostName ? hostName : matchedCoHost?.name ? matchedCoHost.name : p.name) ||
        'Traveler';
      const avatarUrl =
        seat?.avatarUrl || (isHost ? hostAvatarUrl : matchedCoHost?.avatarUrl);
      const speakingPalette = getSpeakingColorPalette(
        seat?.speakingColor || (isHost ? hostSpeakingColor : matchedCoHost?.speakingColor)
      );
      const isSpeaking = media.speakingIds.has(p.identity);
      return {
        ...p,
        seat,
        actualRole,
        displayRole,
        isGuess,
        alignmentGuess,
        isDead: Boolean(seat?.isDead),
        displayName,
        avatarUrl,
        isHost: isHost || isCoHost,
        isSpeaking,
        speakingPalette,
      };
    });

    // Sort: active video feeds first, then remote participants before self so your partner is prominent in 1v1.
    list.sort((a, b) => {
      const aHasVid = a.videoTrack ? 1 : 0;
      const bHasVid = b.videoTrack ? 1 : 0;
      if (aHasVid !== bHasVid) return bHasVid - aHasVid;
      if (a.isLocal !== b.isLocal) return a.isLocal ? 1 : -1;
      return a.displayName.localeCompare(b.displayName);
    });
    return list;
  }, [
    media.participants,
    media.speakingIds,
    playerMap,
    roleMap,
    showGrim,
    grimRevealed,
    playerGuesses,
    hostUserId,
    hostName,
    hostAvatarUrl,
    hostSpeakingColor,
    coHost,
    coHosts,
  ]);

  if (!open || !media.joined) return null;

  const roomLabel = formatVoiceRoomLabel(media.activeRoom);
  const videoCount = enrichedParticipants.filter((p) => Boolean(p.videoTrack)).length;
  const visible =
    videoOnly && videoCount > 0
      ? enrichedParticipants.filter((p) => Boolean(p.videoTrack))
      : enrichedParticipants;

  const invitableOutsideRoom = inviteTargets.filter((t) => !media.connectedIds.has(t.id));

  // Minimized compact centered pill when peeking at the Town Circle without leaving the whisper
  if (minimized) {
    return (
      <div
        role="region"
        aria-label="Minimized Whisper Room"
        style={{
          position: 'absolute',
          top: '12px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 34,
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.38rem 0.65rem 0.38rem 0.85rem',
          borderRadius: '999px',
          border: '1.5px solid var(--border-brass)',
          background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.72)',
          backdropFilter: 'blur(10px)',
          maxWidth: 'calc(100% - 140px)',
          flexWrap: 'wrap',
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '999px',
            background: '#8db582',
            boxShadow: '0 0 8px rgba(141, 181, 130, 0.8)',
            flexShrink: 0,
          }}
        />
        <span className="display-title" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f2e6cf' }}>
          {roomLabel}
        </span>
        <span className="badge" style={{ fontSize: '0.64rem', color: '#a5c79b' }}>
          <Users size={10} /> {enrichedParticipants.length}
        </span>
        {onToggleMinimize && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ borderRadius: '999px', padding: '0.2rem 0.6rem', fontSize: '0.7rem' }}
            onClick={onToggleMinimize}
            title="Restore whisper video stage"
          >
            <Maximize2 size={11} /> Show Video
          </button>
        )}
        <button
          type="button"
          className="btn btn-danger btn-sm"
          style={{ borderRadius: '999px', padding: '0.2rem 0.6rem', fontSize: '0.7rem' }}
          onClick={onLeaveRoom}
          title="Leave whisper room and return to Town Square"
        >
          <X size={12} /> Leave
        </button>
      </div>
    );
  }

  const layout = getStageLayout(visible.length);
  const avatarDiameter =
    visible.length <= 2 ? 96 : visible.length <= 4 ? 76 : visible.length <= 6 ? 62 : 48;
  const tokenDiameter = visible.length <= 4 ? 46 : visible.length <= 6 ? 40 : 34;

  return (
    <section
      aria-label="Room Video Grid"
      style={{
        position: 'absolute',
        top: '12px',
        bottom: '70px',
        left: '50%',
        transform: 'translateX(-50%)',
        width: layout.width,
        zIndex: 34,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
        padding: '0.75rem 0.9rem',
        borderRadius: '14px',
        border: '1.5px solid var(--border-brass)',
        background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
        boxShadow: '0 22px 60px rgba(0, 0, 0, 0.82)',
        backdropFilter: 'blur(12px)',
      }}
    >
      {/* Header Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          flexWrap: 'wrap',
          paddingBottom: '0.45rem',
          borderBottom: '1px solid var(--border-subtle)',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
          <Video size={15} style={{ color: 'var(--accent-brass)', flexShrink: 0 }} />
          <span
            className="display-title"
            style={{
              fontSize: '0.96rem',
              fontWeight: 700,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {roomLabel}
          </span>
          <span className="badge" style={{ fontSize: '0.66rem', color: '#a5c79b' }}>
            <Users size={11} /> {enrichedParticipants.length}
          </span>
          {followingPlayerName && (
            <span
              className="badge"
              style={{
                fontSize: '0.66rem',
                color: '#f3d89c',
                borderColor: 'var(--border-brass)',
                background: 'var(--accent-brass-dim)',
              }}
            >
              <Eye size={11} /> Following {followingPlayerName}
            </span>
          )}
          {media.reconnecting && (
            <span
              className="badge"
              style={{
                fontSize: '0.66rem',
                color: '#f5d284',
                borderColor: 'rgba(230, 180, 80, 0.5)',
                background: 'rgba(138, 92, 18, 0.3)',
              }}
            >
              Reconnecting…
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
          {followingPlayerName && onStopFollowing && (
            <button
              type="button"
              className="btn btn-sm"
              style={{
                fontSize: '0.7rem',
                padding: '0.22rem 0.5rem',
                borderColor: 'rgba(224, 96, 88, 0.55)',
                color: '#f7c5be',
              }}
              onClick={onStopFollowing}
              title={`Stop following ${followingPlayerName}`}
            >
              Stop Following
            </button>
          )}
          {onInviteToRoom && invitableOutsideRoom.length > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${showInvitePicker ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.7rem', padding: '0.22rem 0.52rem' }}
              onClick={() => setShowInvitePicker((v) => !v)}
              title="Ring another player to join this room"
            >
              <UserPlus size={12} /> Invite
            </button>
          )}
          {videoCount > 0 && videoCount < enrichedParticipants.length && (
            <button
              type="button"
              className={`btn btn-sm ${videoOnly ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.7rem', padding: '0.22rem 0.52rem' }}
              onClick={() => setVideoOnly((v) => !v)}
              title={videoOnly ? 'Show everyone in this room' : 'Show cameras only'}
            >
              {videoOnly ? 'Cams Only' : 'All'}
            </button>
          )}
          {onToggleMinimize && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ fontSize: '0.7rem', padding: '0.22rem 0.52rem' }}
              onClick={onToggleMinimize}
              title="Minimize video to peek at the Town Circle while staying in this whisper"
            >
              <Minimize2 size={12} /> Peek Circle
            </button>
          )}
          <button
            type="button"
            className="btn btn-danger btn-sm"
            style={{ fontSize: '0.72rem', padding: '0.22rem 0.58rem', fontWeight: 700 }}
            onClick={onLeaveRoom}
            title="Leave whisper room and return to Town Square"
            aria-label="Leave whisper room"
          >
            <X size={13} /> Leave
          </button>
        </div>
      </div>

      {/* Quick Invite Bar inside Video Stage */}
      {showInvitePicker && onInviteToRoom && invitableOutsideRoom.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            flexWrap: 'wrap',
            padding: '0.4rem 0.55rem',
            borderRadius: '8px',
            background: 'rgba(0, 0, 0, 0.28)',
            border: '1px solid var(--border-subtle)',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Ring:</span>
          {invitableOutsideRoom.map((t) => (
            <button
              key={t.id}
              type="button"
              className="btn btn-sm"
              style={{ fontSize: '0.72rem', padding: '0.18rem 0.5rem' }}
              onClick={() => {
                onInviteToRoom(t.id);
                setShowInvitePicker(false);
              }}
            >
              <BellRing size={11} /> {t.name}
            </button>
          ))}
        </div>
      )}

      {/* Adaptive Full-Stage Video Grid scaling smoothly with participant count */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
          gap: '0.65rem',
          overflowY: visible.length > 12 ? 'auto' : 'hidden',
        }}
      >
        {visible.map((p, idx) => {
          const isLastCentered = Boolean(layout.centerLast && idx === visible.length - 1);
          const seat = p.seat;
          const canClickSeatToken = Boolean(seat && onSelectPlayer && (!isSpectator || isStoryteller));
          const shouldShowTokenBadge = Boolean(
            seat && (p.displayRole || p.alignmentGuess || canClickSeatToken)
          );
          const alignmentRingColor =
            p.alignmentGuess === 'good'
              ? '#2e78ba'
              : p.alignmentGuess === 'evil'
              ? '#b8252d'
              : undefined;

          return (
            <div
              key={p.identity}
              style={{
                position: 'relative',
                gridColumn: isLastCentered ? '1 / -1' : undefined,
                width: isLastCentered ? '52%' : '100%',
                height: '100%',
                minHeight: '140px',
                justifySelf: isLastCentered ? 'center' : undefined,
                borderRadius: '11px',
                overflow: 'hidden',
                background: 'radial-gradient(circle at 40% 30%, var(--bg-elevated), #0e0b09)',
                border: `2px solid ${
                  p.isSpeaking
                    ? p.speakingPalette.hex
                    : p.videoTrack
                    ? 'var(--border-brass)'
                    : 'var(--border-subtle)'
                }`,
                boxShadow: p.isSpeaking
                  ? `0 0 18px rgba(${p.speakingPalette.rgb}, 0.42)`
                  : '0 6px 18px rgba(0, 0, 0, 0.5)',
                transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
              }}
            >
              {p.videoTrack ? (
                <VideoTile track={p.videoTrack} mirrored={p.isLocal} />
              ) : (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                  }}
                >
                  <div
                    data-speaking={p.isSpeaking ? 'true' : 'false'}
                    className={`display-title${p.isSpeaking ? ' wt-portrait-speaking' : ''}`}
                    style={
                      {
                        '--speaking-rgb': p.speakingPalette.rgb,
                        width: avatarDiameter,
                        height: avatarDiameter,
                        borderRadius: '999px',
                        overflow: 'hidden',
                        background:
                          'radial-gradient(circle at 35% 30%, var(--pod-avatar-top), var(--pod-avatar-bottom))',
                        border: `2px solid ${p.isSpeaking ? p.speakingPalette.bright : 'var(--border-brass)'}`,
                        color: 'var(--text-primary)',
                        fontSize: `${Math.round(avatarDiameter * 0.31)}px`,
                        fontWeight: 700,
                        display: 'grid',
                        placeItems: 'center',
                        transition: 'border-color 0.18s ease, box-shadow 0.18s ease, filter 0.18s ease',
                      } as React.CSSProperties
                    }
                  >
                    {p.avatarUrl ? (
                      <img
                        src={p.avatarUrl}
                        alt={p.displayName}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    ) : (
                      getInitials(p.displayName)
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: '0.72rem',
                      color: 'var(--text-muted)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                    }}
                  >
                    <VideoOff size={12} /> Camera off
                  </span>
                </div>
              )}

              {/* Upper-left clickable seat token: shows actual role (ST/self/revealed), player guess, or clickable ? marker */}
              {shouldShowTokenBadge && seat && (
                <div
                  style={{
                    position: 'absolute',
                    top: 8,
                    left: 8,
                    zIndex: 5,
                    opacity: p.isDead ? 0.78 : 1,
                    filter: p.isDead ? 'saturate(0.5) brightness(0.9)' : 'none',
                  }}
                >
                  <RoleTooltip
                    role={p.displayRole}
                    subtitle={p.isGuess ? 'Your speculative guess' : undefined}
                    showStorytellerMeta={isStoryteller}
                  >
                    <button
                      type="button"
                      data-testid="room-card-role-token"
                      disabled={!canClickSeatToken}
                      onClick={() => {
                        if (canClickSeatToken && onSelectPlayer) {
                          onSelectPlayer(seat);
                        }
                      }}
                      style={{
                        position: 'relative',
                        padding: alignmentRingColor ? '2px' : 0,
                        background: 'transparent',
                        border: alignmentRingColor ? `2px solid ${alignmentRingColor}` : 'none',
                        borderRadius: '999px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: canClickSeatToken ? 'pointer' : p.displayRole ? 'help' : 'default',
                        boxShadow: alignmentRingColor
                          ? `0 0 12px ${alignmentRingColor}88, 0 2px 8px rgba(0, 0, 0, 0.72)`
                          : '0 2px 10px rgba(0, 0, 0, 0.75)',
                      }}
                      title={
                        canClickSeatToken
                          ? isStoryteller
                            ? `${p.displayName}: click to open Storyteller seat controls`
                            : p.isLocal
                            ? `${p.displayName} (you): click to place private reminder tokens`
                            : `${p.displayName}: click to mark role guess & reminder tokens`
                          : undefined
                      }
                    >
                      <RoleIcon
                        role={p.displayRole}
                        diameter={tokenDiameter}
                        isGuess={p.isGuess}
                        alignmentOverride={p.actualRole ? seat.alignment : undefined}
                      />
                      {p.alignmentGuess && !p.displayRole && (
                        <span
                          className="display-title"
                          style={{
                            position: 'absolute',
                            bottom: -5,
                            left: '50%',
                            transform: 'translateX(-50%)',
                            fontSize: '7.5px',
                            fontWeight: 700,
                            letterSpacing: '0.06em',
                            textTransform: 'uppercase',
                            padding: '1px 5px',
                            borderRadius: '999px',
                            background: p.alignmentGuess === 'good' ? '#1c5385' : '#961920',
                            color: '#f5ebd8',
                            border: '1px solid rgba(255, 245, 228, 0.45)',
                            pointerEvents: 'none',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {p.alignmentGuess}
                        </span>
                      )}
                    </button>
                  </RoleTooltip>
                </div>
              )}

              {/* Upper-right connection quality warning badge */}
              <ConnectionQualityBadge
                quality={p.connectionQuality}
                size="md"
                style={{ position: 'absolute', top: 8, right: 8, zIndex: 4 }}
              />

              {/* Bottom nameplate & mic indicator */}
              <div
                style={{
                  position: 'absolute',
                  left: 8,
                  right: 8,
                  bottom: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.35rem',
                  pointerEvents: 'none',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.32rem',
                    padding: '0.18rem 0.55rem',
                    borderRadius: '6px',
                    background: 'rgba(12, 9, 7, 0.8)',
                    border: '1px solid rgba(230, 207, 163, 0.2)',
                    color: '#f2e6cf',
                    fontSize: visible.length <= 4 ? '0.8rem' : '0.72rem',
                    fontWeight: 600,
                    maxWidth: '82%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {p.displayName}
                    {p.isLocal ? ' (you)' : ''}
                    {p.isHost ? ' · ST' : ''}
                  </span>
                  {p.isSpeaking && (
                    <span className="wt-eq" aria-label="Speaking" style={{ color: p.speakingPalette.bright }}>
                      <span />
                      <span />
                      <span />
                    </span>
                  )}
                </span>

                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '999px',
                    background: p.micEnabled ? 'rgba(34, 68, 40, 0.88)' : 'rgba(120, 28, 28, 0.88)',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    color: p.micEnabled ? '#b5e3b0' : '#f2b8ad',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  {p.micEnabled ? <Mic size={12} /> : <MicOff size={12} />}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
