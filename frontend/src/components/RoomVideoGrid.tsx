import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  GripHorizontal,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  RotateCcw,
  Send,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { formatVoiceRoomLabel, type MediaRoomState, type VoiceRoomId } from '../hooks/useMediaRoom';
import { getSpeakingColorPalette } from '../themes';
import type { CoStoryteller, Player, Role, RoomChatMessage, SpeakingColorId } from '../types/game';
import { ConnectionQualityBadge } from './ConnectionQualityBadge';
import { RoleIcon } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';
import type { PlayerGuess } from './TownCircle';
import { AvatarImage } from './AvatarImage';
import { VideoTile } from './VideoTile';
import { getInitials } from '../utils/initials';

interface Props {
  media: MediaRoomState;
  youId?: string;
  voicePresence?: Record<string, string>;
  roomChat?: RoomChatMessage[];
  onSendRoomChat?: (roomId: VoiceRoomId, body: string) => void;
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
  onOpenInviteModal?: () => void;
  onKickFromRoom?: (targetId: string) => void;
  followingPlayerName?: string;
  onStopFollowing?: () => void;
  open: boolean;
  minimized?: boolean;
  onToggleMinimize?: () => void;
  onLeaveRoom: () => void;
}

const VIDEO_WINDOW_STORAGE_KEY = 'wt_video_window_geom';

interface VideoWindowGeom {
  x: number;
  y: number;
  width: number;
  height: number;
}

function getStageLayout(count: number): {
  cols: number;
  rows: number;
  defaultWidth: number;
  defaultHeight: number;
  centerLast?: boolean;
} {
  if (count <= 1) {
    return { cols: 1, rows: 1, defaultWidth: 360, defaultHeight: 270 };
  }
  if (count === 2) {
    return { cols: 2, rows: 1, defaultWidth: 540, defaultHeight: 300 };
  }
  if (count === 3) {
    return { cols: 2, rows: 2, defaultWidth: 560, defaultHeight: 410, centerLast: true };
  }
  if (count === 4) {
    return { cols: 2, rows: 2, defaultWidth: 560, defaultHeight: 410 };
  }
  if (count <= 6) {
    return { cols: 3, rows: 2, defaultWidth: 660, defaultHeight: 410 };
  }
  if (count <= 9) {
    return { cols: 3, rows: 3, defaultWidth: 700, defaultHeight: 480 };
  }
  return {
    cols: 4,
    rows: Math.ceil(count / 4),
    defaultWidth: 740,
    defaultHeight: 500,
  };
}

function clampGeom(geom: VideoWindowGeom, vw: number, vh: number): VideoWindowGeom {
  const maxW = Math.max(280, vw - 16);
  const maxH = Math.max(200, vh - 72);
  const width = Math.min(Math.max(280, Math.round(geom.width)), maxW);
  const height = Math.min(Math.max(200, Math.round(geom.height)), maxH);
  const x = Math.min(Math.max(8, Math.round(geom.x)), Math.max(8, vw - width - 8));
  const y = Math.min(Math.max(56, Math.round(geom.y)), Math.max(56, vh - height - 8));
  return { x, y, width, height };
}

function loadSavedGeom(): VideoWindowGeom | null {
  try {
    const raw = localStorage.getItem(VIDEO_WINDOW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VideoWindowGeom>;
    if (
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number'
    ) {
      return { x: parsed.x, y: parsed.y, width: parsed.width, height: parsed.height };
    }
  } catch {
    // ignore malformed storage
  }
  return null;
}

export const RoomVideoGrid: React.FC<Props> = ({
  media,
  youId = '',
  voicePresence,
  roomChat = [],
  onSendRoomChat,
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
  onOpenInviteModal,
  onKickFromRoom,
  followingPlayerName,
  onStopFollowing,
  open,
  minimized = false,
  onToggleMinimize,
  onLeaveRoom,
}) => {
  const [videoOnly, setVideoOnly] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const [customGeom, setCustomGeom] = useState<VideoWindowGeom | null>(() => loadSavedGeom());
  const [dragging, setDragging] = useState(false);
  const [closing, setClosing] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const geomRef = useRef<VideoWindowGeom | null>(null);
  const textOnlyMode = !media.configured;

  useEffect(() => {
    setClosing(false);
  }, [open, minimized, media.activeRoom]);

  const runWithFadeOut = (action?: () => void) => {
    if (!action || closing) return;
    setClosing(true);
    window.setTimeout(() => {
      action();
    }, 180);
  };

  const activeRoomMessages = useMemo(
    () => roomChat.filter((m) => m.roomId === media.activeRoom),
    [roomChat, media.activeRoom]
  );

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [activeRoomMessages.length, media.activeRoom, open, minimized]);

  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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

  const roomOccupantIds = useMemo(() => {
    if (!textOnlyMode) return media.connectedIds;
    const ids = new Set<string>();
    if (voicePresence) {
      for (const [uid, rid] of Object.entries(voicePresence)) {
        if (rid === media.activeRoom) ids.add(uid);
      }
    }
    if (media.joined && !isSpectator && youId) {
      ids.add(youId);
    }
    return ids;
  }, [textOnlyMode, media.connectedIds, media.activeRoom, media.joined, voicePresence, isSpectator, youId]);

  const enrichedParticipants = useMemo(() => {
    const baseParticipants = textOnlyMode
      ? Array.from(roomOccupantIds).map((id) => ({
          identity: id,
          name: id,
          isLocal: id === youId,
          videoTrack: undefined,
          micEnabled: false,
          connectionQuality: 'unknown' as const,
        }))
      : media.participants;

    const list = baseParticipants.map((p) => {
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
    textOnlyMode,
    roomOccupantIds,
    youId,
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

  const invitableOutsideRoom = inviteTargets.filter((t) => !roomOccupantIds.has(t.id));

  const submitRoomChat = () => {
    const text = chatDraft.trim();
    if (!text || !onSendRoomChat || isSpectator) return;
    onSendRoomChat(media.activeRoom, text);
    setChatDraft('');
  };

  // Minimized compact centered pill when peeking at the Town Circle without leaving the whisper
  if (minimized) {
    return (
      <div
        role="region"
        aria-label="Minimized Whisper Room"
        className={closing ? 'wt-banner-exit' : 'wt-banner-enter'}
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
            onClick={() => runWithFadeOut(onToggleMinimize)}
            title={textOnlyMode ? 'Restore room chat window' : 'Restore whisper video stage'}
          >
            <Maximize2 size={11} /> {textOnlyMode ? 'Show Chat' : 'Show Video'}
          </button>
        )}
        <button
          type="button"
          className="btn btn-danger btn-sm"
          style={{ borderRadius: '999px', padding: '0.2rem 0.6rem', fontSize: '0.7rem' }}
          onClick={() => runWithFadeOut(onLeaveRoom)}
          title="Leave whisper room and return to Town Square"
        >
          <X size={12} /> Leave
        </button>
      </div>
    );
  }

  const layout = getStageLayout(visible.length);
  const defaultGeom = clampGeom(
    {
      x: viewport.w - layout.defaultWidth - 20,
      y: viewport.h - layout.defaultHeight - 76,
      width: layout.defaultWidth,
      height: layout.defaultHeight,
    },
    viewport.w,
    viewport.h
  );
  const activeGeom = customGeom ? clampGeom(customGeom, viewport.w, viewport.h) : defaultGeom;
  geomRef.current = activeGeom;

  const handleResetWindow = () => {
    setCustomGeom(null);
    try {
      localStorage.removeItem(VIDEO_WINDOW_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const handleStartDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origin = geomRef.current || activeGeom;
    setDragging(true);

    const onMove = (ev: PointerEvent) => {
      const next = clampGeom(
        {
          ...origin,
          x: origin.x + (ev.clientX - startX),
          y: origin.y + (ev.clientY - startY),
        },
        window.innerWidth,
        window.innerHeight
      );
      geomRef.current = next;
      setCustomGeom(next);
    };

    const onUp = () => {
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (geomRef.current) {
        try {
          localStorage.setItem(VIDEO_WINDOW_STORAGE_KEY, JSON.stringify(geomRef.current));
        } catch {
          // ignore storage errors
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origin = geomRef.current || activeGeom;

    const onMove = (ev: PointerEvent) => {
      const next = clampGeom(
        {
          x: origin.x,
          y: origin.y,
          width: origin.width + (ev.clientX - startX),
          height: origin.height + (ev.clientY - startY),
        },
        window.innerWidth,
        window.innerHeight
      );
      geomRef.current = next;
      setCustomGeom(next);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (geomRef.current) {
        try {
          localStorage.setItem(VIDEO_WINDOW_STORAGE_KEY, JSON.stringify(geomRef.current));
        } catch {
          // ignore storage errors
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const avatarDiameter =
    visible.length <= 2 ? 68 : visible.length <= 4 ? 56 : visible.length <= 6 ? 48 : 40;
  const tokenDiameter = visible.length <= 4 ? 38 : visible.length <= 6 ? 34 : 28;

  return (
    <section
      aria-label="Room Video Grid"
      className={closing ? 'wt-banner-exit' : 'wt-banner-enter-bottom'}
      style={{
        position: 'fixed',
        left: `${activeGeom.x}px`,
        top: `${activeGeom.y}px`,
        width: `${activeGeom.width}px`,
        height: `${activeGeom.height}px`,
        zIndex: 42,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
        padding: '0.55rem 0.7rem',
        borderRadius: '14px',
        border: '1.5px solid var(--border-brass)',
        background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
        boxShadow: '0 18px 46px rgba(0, 0, 0, 0.8)',
        backdropFilter: 'blur(12px)',
        userSelect: dragging ? 'none' : undefined,
      }}
    >
      {/* Draggable Header Bar */}
      <div
        onPointerDown={handleStartDrag}
        title="Drag to move video window"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.4rem',
          flexWrap: 'wrap',
          paddingBottom: '0.38rem',
          borderBottom: '1px solid var(--border-subtle)',
          flexShrink: 0,
          cursor: dragging ? 'grabbing' : 'grab',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
          <GripHorizontal size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          {textOnlyMode ? (
            <MessageSquare size={14} style={{ color: 'var(--accent-brass)', flexShrink: 0 }} />
          ) : (
            <Video size={14} style={{ color: 'var(--accent-brass)', flexShrink: 0 }} />
          )}
          <span
            className="display-title"
            style={{
              fontSize: '0.86rem',
              fontWeight: 700,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {roomLabel}
          </span>
          <span className="badge" style={{ fontSize: '0.64rem', color: '#a5c79b' }}>
            <Users size={10} /> {enrichedParticipants.length}
          </span>
          {followingPlayerName && (
            <span
              className="badge"
              style={{
                fontSize: '0.64rem',
                color: '#f3d89c',
                borderColor: 'var(--border-brass)',
                background: 'var(--accent-brass-dim)',
              }}
            >
              <Eye size={10} /> Following {followingPlayerName}
            </span>
          )}
          {media.reconnecting && (
            <span
              className="badge"
              style={{
                fontSize: '0.64rem',
                color: '#f5d284',
                borderColor: 'rgba(230, 180, 80, 0.5)',
                background: 'rgba(138, 92, 18, 0.3)',
              }}
            >
              Reconnecting…
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
          {followingPlayerName && onStopFollowing && (
            <button
              type="button"
              className="btn btn-sm"
              style={{
                fontSize: '0.68rem',
                padding: '0.18rem 0.45rem',
                borderColor: 'rgba(224, 96, 88, 0.55)',
                color: '#f7c5be',
              }}
              onClick={onStopFollowing}
              title={`Stop following ${followingPlayerName}`}
            >
              Stop Following
            </button>
          )}
          {onOpenInviteModal && invitableOutsideRoom.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ fontSize: '0.68rem', padding: '0.18rem 0.46rem' }}
              onClick={onOpenInviteModal}
              title="Open modal to invite another player to this room"
            >
              <UserPlus size={11} /> Invite
            </button>
          )}
          {videoCount > 0 && videoCount < enrichedParticipants.length && (
            <button
              type="button"
              className={`btn btn-sm ${videoOnly ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.68rem', padding: '0.18rem 0.46rem' }}
              onClick={() => setVideoOnly((v) => !v)}
              title={videoOnly ? 'Show everyone in this room' : 'Show cameras only'}
            >
              {videoOnly ? 'Cams Only' : 'All'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            style={{ fontSize: '0.68rem', padding: '0.18rem 0.44rem' }}
            onClick={handleResetWindow}
            title="Reset video window size and position"
            aria-label="Reset video window size and position"
          >
            <RotateCcw size={11} /> Reset
          </button>
          {onToggleMinimize && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ fontSize: '0.68rem', padding: '0.18rem 0.46rem' }}
              onClick={() => runWithFadeOut(onToggleMinimize)}
              title="Minimize video window to a compact top pill"
            >
              <Minimize2 size={11} />
            </button>
          )}
          <button
            type="button"
            className="btn btn-danger btn-sm"
            style={{ fontSize: '0.68rem', padding: '0.18rem 0.48rem', fontWeight: 700 }}
            onClick={() => runWithFadeOut(onLeaveRoom)}
            title="Leave whisper room and return to Town Square"
            aria-label="Leave whisper room"
          >
            <X size={12} /> Leave
          </button>
        </div>
      </div>

      {/* Body: Room Text Chat when LiveKit is unavailable, otherwise Adaptive Video Grid */}
      {textOnlyMode ? (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          {/* Compact occupants strip */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              flexWrap: 'wrap',
              padding: '0.32rem 0.45rem',
              borderRadius: '8px',
              background: 'rgba(16, 12, 10, 0.55)',
              border: '1px solid var(--border-subtle)',
              flexShrink: 0,
            }}
          >
            {enrichedParticipants.length === 0 ? (
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {media.connecting ? 'Entering room…' : 'Waiting for others to join…'}
              </span>
            ) : (
              enrichedParticipants.map((p) => (
                <span
                  key={p.identity}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    padding: '0.16rem 0.45rem 0.16rem 0.22rem',
                    borderRadius: '999px',
                    background: 'rgba(212, 195, 160, 0.08)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '0.72rem',
                    color: '#efe5d1',
                  }}
                >
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: '999px',
                      overflow: 'hidden',
                      display: 'grid',
                      placeItems: 'center',
                      background: 'rgba(16, 12, 10, 0.8)',
                      fontSize: '0.62rem',
                      fontWeight: 700,
                      color: '#d4aa5a',
                      flexShrink: 0,
                    }}
                  >
                    {p.avatarUrl ? (
                      <AvatarImage
                        src={p.avatarUrl}
                        alt={p.displayName}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      getInitials(p.displayName)
                    )}
                  </span>
                  <span>
                    {p.displayName}
                    {p.isLocal ? ' (you)' : ''}
                    {p.isHost ? ' · ST' : ''}
                  </span>
                  {isStoryteller && onKickFromRoom && !p.isLocal && !p.isHost && (
                    <button
                      type="button"
                      onClick={() => onKickFromRoom(p.identity)}
                      title={`Remove ${p.displayName} from ${roomLabel} (return to Town Square)`}
                      aria-label={`Remove ${p.displayName} from ${roomLabel}`}
                      style={{
                        width: 16,
                        height: 16,
                        borderRadius: '999px',
                        border: 'none',
                        background: 'rgba(153, 38, 38, 0.35)',
                        color: '#f7c5be',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: 'pointer',
                        padding: 0,
                        marginLeft: '0.1rem',
                        flexShrink: 0,
                      }}
                    >
                      <X size={10} />
                    </button>
                  )}
                </span>
              ))
            )}
          </div>

          {/* Room Chat Feed */}
          <div
            ref={chatScrollRef}
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              padding: '0.45rem',
              borderRadius: '8px',
              background: 'rgba(14, 10, 8, 0.55)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {activeRoomMessages.length === 0 ? (
              <div
                style={{
                  margin: 'auto',
                  fontSize: '0.78rem',
                  color: 'var(--text-muted)',
                  textAlign: 'center',
                  padding: '0.8rem',
                }}
              >
                No messages in {roomLabel} yet. Say hello!
              </div>
            ) : (
              activeRoomMessages.map((m) => {
                const mine = m.senderId === youId;
                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: mine ? 'flex-end' : 'flex-start',
                      maxWidth: '86%',
                      padding: '0.4rem 0.58rem',
                      borderRadius: '8px',
                      background: mine ? 'rgba(153, 38, 38, 0.28)' : 'rgba(212, 195, 160, 0.08)',
                      border: `1px solid ${mine ? 'var(--border-wax)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    <div style={{ fontSize: '0.66rem', color: '#bfa980', marginBottom: '0.1rem' }}>
                      {mine ? 'You' : m.senderName}
                    </div>
                    <div
                      className="serif-body"
                      style={{ fontSize: '0.88rem', lineHeight: 1.34, color: '#efe5d1', wordBreak: 'break-word' }}
                    >
                      {m.body}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Room Chat Input */}
          {!isSpectator && onSendRoomChat ? (
            <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
              <input
                className="input"
                style={{ padding: '0.42rem 0.6rem', fontSize: '0.84rem' }}
                placeholder={`Message ${roomLabel}…`}
                value={chatDraft}
                maxLength={500}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitRoomChat()}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={submitRoomChat}
                disabled={!chatDraft.trim()}
                title="Send message to room"
              >
                <Send size={13} />
              </button>
            </div>
          ) : (
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontStyle: 'italic', flexShrink: 0 }}>
              Hidden spectator mode: room chat is read-only.
            </div>
          )}
        </div>
      ) : (
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
          gap: '0.5rem',
          overflowY: visible.length > 9 ? 'auto' : 'hidden',
        }}
      >
        {visible.map((p, idx) => {
          const isLastCentered = Boolean(layout.centerLast && idx === visible.length - 1);
          const seat = p.seat;
          const isWandererSeat = p.displayRole?.team === 'wanderer';
          const canClickSeatToken = Boolean(
            seat && onSelectPlayer && (!isSpectator || isStoryteller) && (isStoryteller || !isWandererSeat)
          );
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
                minHeight: '92px',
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
                      <AvatarImage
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

              {/* Upper-right candle connection quality meter */}
              <ConnectionQualityBadge
                quality={p.connectionQuality}
                inVoice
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

                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', pointerEvents: 'auto' }}>
                  {isStoryteller && onKickFromRoom && !p.isLocal && !p.isHost && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onKickFromRoom(p.identity);
                      }}
                      title={`Remove ${p.displayName} from ${roomLabel} (return to Town Square)`}
                      aria-label={`Remove ${p.displayName} from ${roomLabel}`}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '999px',
                        background: 'rgba(120, 28, 28, 0.9)',
                        border: '1px solid rgba(255, 190, 180, 0.35)',
                        color: '#f7c5be',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: 'pointer',
                        padding: 0,
                        flexShrink: 0,
                      }}
                    >
                      <X size={12} />
                    </button>
                  )}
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
            </div>
          );
        })}
      </div>
      )}
      {/* Bottom-right resize handle */}
      <div
        role="separator"
        aria-label="Resize video window"
        title="Drag to resize video window"
        onPointerDown={handleStartResize}
        style={{
          position: 'absolute',
          right: 3,
          bottom: 3,
          width: 16,
          height: 16,
          cursor: 'nwse-resize',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'flex-end',
          padding: 3,
          opacity: 0.65,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            width: 8,
            height: 8,
            borderRight: '2px solid var(--accent-brass)',
            borderBottom: '2px solid var(--accent-brass)',
            borderBottomRightRadius: '2px',
          }}
        />
      </div>
    </section>
  );
};
