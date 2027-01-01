import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Cloud,
  DoorOpen,
  Eye,
  Flame,
  Headphones,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  ScanFace,
  Send,
  Sparkles,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_PARTICIPANT_VOLUME,
  MAX_PARTICIPANT_VOLUME,
  VOICE_ROOMS,
  formatVoiceProviderName,
  formatVoiceRoomLabel,
  type MediaRoomState,
  type VoiceRoomId,
} from '../hooks/useMediaRoom';
import type { RoomChatMessage, VoiceInvite, VoiceJoinRequest, VoiceProvider } from '../types/game';
import { formatKeyCode } from './AuthModals';
import { VideoTile } from './VideoTile';

interface Props {
  media: MediaRoomState;
  youId: string;
  isStoryteller?: boolean;
  isSpectator?: boolean;
  canSeeGrim?: boolean;
  voicePresence?: Record<string, string>;
  participantNames?: Record<string, string>;
  pendingJoinRequests?: VoiceJoinRequest[];
  outgoingInvites?: VoiceInvite[];
  onCancelInvite?: (inviteId: string) => void;
  inviteTargets?: { id: string; name: string }[];
  onInviteToRoom?: (targetId: string) => void;
  onOpenInviteModal?: () => void;
  onRequestJoinRoom?: (roomId: VoiceRoomId) => void;
  onCancelJoinRequest?: (requestId: string) => void;
  onDirectJoinRoom?: (roomId: VoiceRoomId) => void;
  onKickFromRoom?: (targetId: string) => void;
  storytellerIds?: Set<string>;
  followablePlayers?: { id: string; name: string }[];
  followedPlayerId?: string | null;
  onFollowPlayer?: (playerId: string | null) => void;
  whisperCurfewActive?: boolean;
  phase?: 'day' | 'night';
  hideNightPresence?: boolean;
  roomChat?: RoomChatMessage[];
  onSendRoomChat?: (roomId: VoiceRoomId, body: string) => void;
  voiceProvider?: VoiceProvider;
  voiceProviders?: { livekit: boolean; cloudflare: boolean };
  onSetVoiceProvider?: (provider: VoiceProvider) => void;
}

export const VoicePanel: React.FC<Props> = ({
  media,
  youId,
  isStoryteller = false,
  isSpectator = false,
  canSeeGrim = true,
  voicePresence,
  participantNames,
  pendingJoinRequests = [],
  outgoingInvites = [],
  onCancelInvite,
  inviteTargets = [],
  onInviteToRoom,
  onOpenInviteModal,
  onRequestJoinRoom,
  onCancelJoinRequest,
  onDirectJoinRoom,
  onKickFromRoom,
  storytellerIds,
  followablePlayers = [],
  followedPlayerId = null,
  onFollowPlayer,
  whisperCurfewActive = false,
  phase = 'day',
  hideNightPresence = false,
  roomChat = [],
  onSendRoomChat,
  voiceProvider = 'livekit',
  voiceProviders,
  onSetVoiceProvider,
}) => {
  const isNight = phase === 'night';
  const textOnlyMode = !media.configured;
  const [capturingPtt, setCapturingPtt] = useState(false);
  const [lastNonZeroVolumes, setLastNonZeroVolumes] = useState<Record<string, number>>({});
  const [selectedInviteId, setSelectedInviteId] = useState('');
  const [roomChatDraft, setRoomChatDraft] = useState('');
  const roomChatListRef = useRef<HTMLDivElement | null>(null);
  const localVideoTrack = youId ? media.videoTracks[youId] : undefined;
  const inPrivateRoom = media.joined && media.activeRoom.startsWith('private-');

  const activeRoomMessages = useMemo(
    () => roomChat.filter((m) => m.roomId === media.activeRoom),
    [roomChat, media.activeRoom]
  );

  useEffect(() => {
    if (roomChatListRef.current) {
      roomChatListRef.current.scrollTop = roomChatListRef.current.scrollHeight;
    }
  }, [activeRoomMessages.length, media.activeRoom]);

  const submitRoomChat = () => {
    const text = roomChatDraft.trim();
    if (!text || !onSendRoomChat || !media.joined || isSpectator) return;
    onSendRoomChat(media.activeRoom, text);
    setRoomChatDraft('');
  };

  const remoteVoiceParticipants = useMemo(() => {
    return media.participants
      .filter((p) => !p.isLocal)
      .map((p) => ({
        identity: p.identity,
        name: participantNames?.[p.identity] || p.name || 'Traveler',
        isSpeaking: media.speakingIds.has(p.identity),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [media.participants, media.speakingIds, participantNames]);

  const hasAdjustedVolumes = useMemo(() => {
    return remoteVoiceParticipants.some((p) => {
      const vol = media.participantVolumes[p.identity] ?? DEFAULT_PARTICIPANT_VOLUME;
      return vol !== DEFAULT_PARTICIPANT_VOLUME;
    });
  }, [remoteVoiceParticipants, media.participantVolumes]);

  const { occupantsByRoom, activePrivateRooms } = useMemo(() => {
    const byRoom = new Map<string, { id: string; name: string }[]>();
    if (voicePresence) {
      for (const [uid, rid] of Object.entries(voicePresence)) {
        if (!rid) continue;
        const list = byRoom.get(rid) || [];
        list.push({
          id: uid,
          name: uid === youId ? 'You' : participantNames?.[uid] || 'Traveler',
        });
        byRoom.set(rid, list);
      }
    }
    // Ensure your own active private room appears immediately even before WS echo.
    if (inPrivateRoom) {
      const current = byRoom.get(media.activeRoom) || [];
      if (!current.some((m) => m.id === youId)) {
        byRoom.set(media.activeRoom, [{ id: youId, name: 'You' }, ...current]);
      }
    }
    const privateRooms: { roomId: VoiceRoomId; occupants: { id: string; name: string }[] }[] = [];
    for (const [rid, members] of byRoom.entries()) {
      if (rid.startsWith('private-') && members.length > 0) {
        privateRooms.push({
          roomId: rid as VoiceRoomId,
          occupants: [...members].sort((a, b) => a.name.localeCompare(b.name)),
        });
      }
    }
    privateRooms.sort((a, b) => {
      if (a.roomId === media.activeRoom) return -1;
      if (b.roomId === media.activeRoom) return 1;
      return a.roomId.localeCompare(b.roomId);
    });
    return { occupantsByRoom: byRoom, activePrivateRooms: privateRooms };
  }, [voicePresence, participantNames, youId, inPrivateRoom, media.activeRoom]);

  const pendingByRoomId = useMemo(() => {
    const m = new Map<string, VoiceJoinRequest>();
    for (const req of pendingJoinRequests) {
      m.set(req.roomId, req);
    }
    return m;
  }, [pendingJoinRequests]);

  return (
    <div className="card" style={{ padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
        <div
          style={{
            fontSize: '0.72rem',
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
          }}
        >
          {textOnlyMode ? (
            <>
              <MessageSquare size={12} /> Chat
            </>
          ) : (
            <>
              <Headphones size={12} /> Voice & Video
            </>
          )}
        </div>
        <span
          className="badge"
          style={{
            color:
              media.reconnecting || media.switchingProvider
                ? '#f5d284'
                : media.joined
                ? '#a5c79b'
                : media.connecting
                ? '#e6cfa3'
                : 'var(--text-muted)',
            fontSize: '0.64rem',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.25rem',
          }}
          title={!textOnlyMode ? `Active voice relay: ${formatVoiceProviderName(voiceProvider)}` : undefined}
        >
          {!textOnlyMode && (voiceProvider === 'cloudflare' ? <Cloud size={10} /> : <Flame size={10} />)}
          {textOnlyMode
            ? media.joined
              ? 'in room'
              : 'not joined'
            : media.switchingProvider
            ? `switching to ${formatVoiceProviderName(voiceProvider).toLowerCase()}`
            : media.reconnecting
            ? 'reconnecting'
            : media.joined
            ? hideNightPresence
              ? 'connected'
              : `${media.connectedIds.size} live`
            : media.connecting
            ? 'connecting'
            : 'offline'}
        </span>
      </div>

      {/* Text-only mode notice when LiveKit is not configured */}
      {textOnlyMode && (
        <div
          style={{
            fontSize: '0.71rem',
            lineHeight: 1.38,
            color: 'var(--text-secondary)',
            background: 'rgba(212, 195, 160, 0.06)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '6px',
            padding: '0.4rem 0.55rem',
          }}
        >
          Built-in voice is not configured on this server. Rooms use text chat and presence tracking.
        </div>
      )}

      {/* Reconnecting / switching relay banner */}
      {!textOnlyMode && (media.reconnecting || media.switchingProvider) && (
        <div
          style={{
            fontSize: '0.72rem',
            lineHeight: 1.35,
            color: '#f5d284',
            background: 'rgba(138, 92, 18, 0.25)',
            border: '1px solid rgba(230, 180, 80, 0.45)',
            borderRadius: '6px',
            padding: '0.4rem 0.55rem',
          }}
        >
          {media.switchingProvider
            ? `Switching voice relay to ${formatVoiceProviderName(voiceProvider)}...`
            : 'Reconnecting to voice & video…'}
        </div>
      )}

      {/* Primary Join / Media Controls */}
      {textOnlyMode ? (
        !media.joined ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void media.join('town-square')}
            style={{ width: '100%', justifyContent: 'center' }}
          >
            <DoorOpen size={13} />
            {isSpectator ? 'Watch Rooms (Hidden)' : 'Enter Town Square'}
          </button>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <div
              style={{
                flex: 1,
                fontSize: '0.72rem',
                color: '#d8ccb5',
                background: 'rgba(212, 195, 160, 0.08)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '6px',
                padding: '0.34rem 0.55rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                minWidth: 0,
              }}
            >
              <MessageSquare size={12} color="#a5c79b" style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {formatVoiceRoomLabel(media.activeRoom)}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onFollowPlayer?.(null);
                void media.leave();
              }}
              title="Leave room"
              style={{ color: '#f2b4ab', borderColor: 'rgba(186, 60, 60, 0.45)' }}
            >
              <X size={13} />
            </button>
          </div>
        )
      ) : !media.joined ? (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={media.connecting}
          onClick={() => void media.join()}
          style={{ width: '100%', justifyContent: 'center' }}
        >
          <Headphones size={13} />
          {media.connecting
            ? 'Connecting…'
            : isSpectator
            ? 'Listen In (Hidden)'
            : 'Join Voice & Video'}
        </button>
      ) : isSpectator ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <div
            style={{
              flex: 1,
              fontSize: '0.72rem',
              color: '#d8ccb5',
              background: 'rgba(212, 195, 160, 0.08)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '6px',
              padding: '0.34rem 0.55rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
            title="You are connected as a hidden spectator (listen and watch only)"
          >
            <Headphones size={12} color="#a5c79b" />
            <span>Listening (Hidden)</span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              onFollowPlayer?.(null);
              void media.leave();
            }}
            title="Leave voice & video"
            style={{ color: '#f2b4ab', borderColor: 'rgba(186, 60, 60, 0.45)' }}
          >
            <PhoneOff size={13} />
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '0.35rem' }}>
          <button
            type="button"
            className={`btn btn-sm ${media.micEnabled ? 'btn-primary' : ''}`}
            onClick={() => void media.toggleMic()}
            title={media.micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            style={{ justifyContent: 'center' }}
          >
            {media.micEnabled ? <Mic size={13} /> : <MicOff size={13} />}
            {media.micEnabled ? 'Mic On' : 'Muted'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${media.camEnabled || media.camPausedForNight ? 'btn-primary' : ''}`}
            onClick={() => void media.toggleCam()}
            title={
              isNight && media.activeRoom === 'town-square'
                ? media.camPausedForNight
                  ? 'Camera paused for Night (will resume at dawn). Click to stay off at dawn.'
                  : 'Camera is hidden during Night in Town Square. Click to enable at dawn.'
                : media.camEnabled
                ? 'Turn off camera'
                : 'Turn on camera'
            }
            style={{ justifyContent: 'center' }}
          >
            {media.camEnabled ? <Video size={13} /> : <VideoOff size={13} />}
            {media.camEnabled
              ? 'Cam On'
              : isNight && media.activeRoom === 'town-square' && media.camPausedForNight
              ? 'Paused'
              : 'Cam Off'}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void media.leave()}
            title="Leave voice & video"
            style={{ color: '#f2b4ab', borderColor: 'rgba(186, 60, 60, 0.45)' }}
          >
            <PhoneOff size={13} />
          </button>
        </div>
      )}

      {/* Audio autoplay unlock banner */}
      {media.joined && media.audioBlocked && (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => void media.unlockAudio()}
          style={{ width: '100%', justifyContent: 'center' }}
        >
          <Volume2 size={13} /> Click to Enable Audio Playback
        </button>
      )}

      {/* Local camera preview */}
      {localVideoTrack && (
        <div
          style={{
            width: '100%',
            aspectRatio: '16 / 10',
            borderRadius: '8px',
            overflow: 'hidden',
            border: '1px solid var(--border-brass)',
            background: '#120d0a',
            position: 'relative',
          }}
        >
          <VideoTile track={localVideoTrack} mirrored />
          <span
            style={{
              position: 'absolute',
              bottom: 5,
              left: 6,
              fontSize: '0.64rem',
              padding: '0.1rem 0.35rem',
              borderRadius: '4px',
              background: 'rgba(14, 10, 8, 0.78)',
              color: '#efe5d1',
            }}
          >
            You (preview)
          </span>
        </div>
      )}

      {/* Camera effects: Auto-Frame Face & Background Blur (hidden for listen-only spectators and text-only mode) */}
      {!textOnlyMode && !isSpectator && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', padding: '0.2rem 0.1rem' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.4rem',
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
          }}
          title="Detect your face and smoothly center and zoom your camera to fill your seat token"
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <ScanFace size={12} color={media.autoFrame ? '#d4aa5a' : 'var(--text-muted)'} />
            Auto-Frame Face
          </span>
          <input
            type="checkbox"
            role="switch"
            className="wt-toggle"
            checked={media.autoFrame}
            onChange={(e) => media.setAutoFrame(e.target.checked)}
          />
        </label>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.4rem',
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
          }}
          title="Softly blur everything behind you while keeping your face sharp"
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Sparkles size={12} color={media.backgroundBlur ? '#d4aa5a' : 'var(--text-muted)'} />
            Blur Background
          </span>
          <input
            type="checkbox"
            role="switch"
            className="wt-toggle"
            checked={media.backgroundBlur}
            onChange={(e) => media.setBackgroundBlur(e.target.checked)}
          />
        </label>
        {media.camEnabled && media.effectsStatus === 'loading' && (
          <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
            Loading camera effects…
          </div>
        )}
        {media.camEnabled && media.effectsStatus === 'error' && media.effectsError && (
          <div style={{ fontSize: '0.66rem', color: '#f2b4ab' }}>
            Camera effects error: {media.effectsError}
          </div>
        )}
      </div>
      )}

      {/* Storyteller Voice Relay Selector (only shown when both Lantern and Cloudveil are configured) */}
      {!textOnlyMode &&
        isStoryteller &&
        onSetVoiceProvider &&
        Boolean(voiceProviders?.livekit && voiceProviders?.cloudflare) && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.3rem',
            padding: '0.4rem 0.5rem',
            borderRadius: '6px',
            background: 'rgba(212, 195, 160, 0.05)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.68rem',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}
          >
            <span>Voice Relay</span>
            <span style={{ color: 'var(--text-secondary)', textTransform: 'none', letterSpacing: 0 }}>
              {formatVoiceProviderName(voiceProvider)}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.3rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${voiceProvider === 'livekit' ? 'btn-primary' : ''}`}
              disabled={voiceProviders?.livekit === false || media.switchingProvider}
              onClick={() => onSetVoiceProvider('livekit')}
              title={
                voiceProviders?.livekit === false
                  ? 'Lantern relay is not configured on this server'
                  : 'Switch table voice relay to Lantern (default)'
              }
              style={{ justifyContent: 'center', fontSize: '0.72rem', padding: '0.26rem 0.4rem' }}
            >
              <Flame size={12} /> Lantern
            </button>
            <button
              type="button"
              className={`btn btn-sm ${voiceProvider === 'cloudflare' ? 'btn-primary' : ''}`}
              disabled={voiceProviders?.cloudflare === false || media.switchingProvider}
              onClick={() => onSetVoiceProvider('cloudflare')}
              title={
                voiceProviders?.cloudflare === false
                  ? 'Cloudveil relay is not configured on this server'
                  : 'Switch table voice relay to Cloudveil'
              }
              style={{ justifyContent: 'center', fontSize: '0.72rem', padding: '0.26rem 0.4rem' }}
            >
              <Cloud size={12} /> Cloudveil
            </button>
          </div>
        </div>
      )}

      {/* Push-to-Talk toggle & keybind */}
      {!textOnlyMode && !isSpectator && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', padding: '0.2rem 0.1rem' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.4rem',
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Radio size={12} color={media.pushToTalk ? '#d4aa5a' : 'var(--text-muted)'} />
            Push-to-Talk ({formatKeyCode(media.pttKey)})
          </span>
          <input
            type="checkbox"
            role="switch"
            className="wt-toggle"
            checked={media.pushToTalk}
            onChange={(e) => media.setPushToTalk(e.target.checked)}
          />
        </label>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
            Spacebar = Raise Hand
          </span>
          <button
            type="button"
            className={`btn btn-sm ${capturingPtt ? 'btn-primary' : ''}`}
            style={{ fontSize: '0.68rem', padding: '0.16rem 0.45rem' }}
            onClick={() => setCapturingPtt(true)}
            onKeyDown={(e) => {
              if (!capturingPtt) return;
              e.preventDefault();
              e.stopPropagation();
              if (e.code === 'Escape') {
                setCapturingPtt(false);
                return;
              }
              if (e.code === 'Space') return;
              media.setPttKey(e.code);
              setCapturingPtt(false);
            }}
          >
            {capturingPtt ? 'Press key…' : `Bind: ${formatKeyCode(media.pttKey)}`}
          </button>
        </div>
      </div>
      )}

      {/* Spectator: Follow a Player automatically across voice rooms (requires Grimoire access) */}
      {isSpectator && canSeeGrim && onFollowPlayer && followablePlayers.length > 0 && (
        <div
          style={{
            padding: '0.45rem 0.55rem',
            borderRadius: '7px',
            border: `1px solid ${followedPlayerId ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
            background: followedPlayerId ? 'var(--accent-brass-dim)' : 'rgba(212, 195, 160, 0.04)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.35rem',
            }}
          >
            <span
              style={{
                fontSize: '0.67rem',
                color: followedPlayerId ? '#f3d89c' : 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.28rem',
                fontWeight: 700,
              }}
            >
              <Eye size={11} /> Follow Player
            </span>
            {followedPlayerId && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ fontSize: '0.64rem', padding: '0.12rem 0.4rem', color: '#f7c5be' }}
                onClick={() => onFollowPlayer(null)}
              >
                Stop Following
              </button>
            )}
          </div>
          <select
            className="input"
            aria-label="Follow a player across voice rooms"
            value={followedPlayerId || ''}
            onChange={(e) => onFollowPlayer(e.target.value || null)}
            style={{ padding: '0.32rem 0.48rem', fontSize: '0.75rem' }}
          >
            <option value="">Not following anyone</option>
            {followablePlayers.map((pl) => {
              const room = voicePresence?.[pl.id];
              return (
                <option key={pl.id} value={pl.id}>
                  {pl.name}
                  {room ? ` (${formatVoiceRoomLabel(room as VoiceRoomId)})` : ''}
                </option>
              );
            })}
          </select>
          <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', lineHeight: 1.3 }}>
            Or click any seated player in the circle to follow them automatically into private chats.
          </div>
        </div>
      )}

      {/* Per-Player Volume Mixer (0% to 120%, default 100%) */}
      {!textOnlyMode && media.joined && hideNightPresence && (
        <div
          style={{
            paddingTop: '0.5rem',
            borderTop: '1px solid var(--border-subtle)',
            fontSize: '0.7rem',
            color: 'var(--text-muted)',
            lineHeight: 1.38,
          }}
        >
          Live table presence and video are hidden during Night so Storyteller visits stay private.
        </div>
      )}
      {!textOnlyMode && media.joined && !hideNightPresence && remoteVoiceParticipants.length > 0 && (
        <div
          style={{
            paddingTop: '0.5rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.36rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
            }}
          >
            <span
              style={{
                fontSize: '0.67rem',
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}
            >
              <Volume2 size={11} /> Player Volumes
            </span>
            {hasAdjustedVolumes && (
              <button
                type="button"
                onClick={() => media.resetParticipantVolumes()}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  fontSize: '0.65rem',
                  color: 'var(--accent-brass)',
                  cursor: 'pointer',
                }}
                title="Reset all player volumes to 100%"
              >
                Reset all
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
            {remoteVoiceParticipants.map((p) => {
              const vol = media.participantVolumes[p.identity] ?? DEFAULT_PARTICIPANT_VOLUME;
              const isMuted = vol === 0;
              const isBoosted = vol > DEFAULT_PARTICIPANT_VOLUME;
              const fillPct = (vol / MAX_PARTICIPANT_VOLUME) * 100;

              return (
                <div
                  key={p.identity}
                  style={{
                    padding: '0.36rem 0.5rem',
                    borderRadius: '999px',
                    background: 'rgba(22, 16, 13, 0.72)',
                    border: `1px solid ${
                      isMuted
                        ? 'rgba(196, 74, 69, 0.35)'
                        : isBoosted
                        ? 'rgba(226, 168, 86, 0.35)'
                        : 'var(--border-subtle)'
                    }`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                  }}
                >
                  <button
                    type="button"
                    aria-label={isMuted ? `Unmute ${p.name}` : `Mute ${p.name}`}
                    title={isMuted ? 'Unmute player' : 'Mute player'}
                    onClick={() => {
                      if (isMuted) {
                        const restored = lastNonZeroVolumes[p.identity] || DEFAULT_PARTICIPANT_VOLUME;
                        media.setParticipantVolume(p.identity, restored);
                      } else {
                        setLastNonZeroVolumes((prev) => ({ ...prev, [p.identity]: vol }));
                        media.setParticipantVolume(p.identity, 0);
                      }
                    }}
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '999px',
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                      cursor: 'pointer',
                      color: isMuted ? '#d96b66' : 'var(--text-secondary)',
                    }}
                  >
                    {isMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                  </button>

                  <div
                    style={{
                      minWidth: 0,
                      flex: '0 1 74px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.28rem',
                    }}
                  >
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '999px',
                        flexShrink: 0,
                        background: p.isSpeaking ? '#e6c278' : 'rgba(165, 199, 155, 0.55)',
                      }}
                    />
                    <span
                      title={p.name}
                      style={{
                        fontSize: '0.73rem',
                        color: isMuted ? 'var(--text-muted)' : 'var(--text-primary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {p.name}
                    </span>
                  </div>

                  {/* Subtle horizontal pill track with 100% detent tick */}
                  <div
                    style={{
                      position: 'relative',
                      flex: 1,
                      minWidth: 58,
                      height: 18,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                    onDoubleClick={() => media.setParticipantVolume(p.identity, DEFAULT_PARTICIPANT_VOLUME)}
                    title="Adjust volume (0% to 120%, double-click to reset to 100%)"
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        height: 4,
                        borderRadius: '999px',
                        background: 'rgba(212, 195, 160, 0.18)',
                      }}
                    >
                      {/* 100% detent tick */}
                      <div
                        style={{
                          position: 'absolute',
                          left: `${(DEFAULT_PARTICIPANT_VOLUME / MAX_PARTICIPANT_VOLUME) * 100}%`,
                          top: -2,
                          bottom: -2,
                          width: 1,
                          background: 'rgba(212, 195, 160, 0.55)',
                          pointerEvents: 'none',
                        }}
                      />
                      {/* Active fill */}
                      <div
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: 0,
                          bottom: 0,
                          width: `${fillPct}%`,
                          borderRadius: '999px',
                          background: isBoosted
                            ? 'linear-gradient(to right, #c49852 0%, #c49852 80%, #e8a74e 100%)'
                            : '#c49852',
                          pointerEvents: 'none',
                        }}
                      />
                      {/* Thumb dot */}
                      <div
                        style={{
                          position: 'absolute',
                          left: `${fillPct}%`,
                          top: '50%',
                          width: 10,
                          height: 10,
                          borderRadius: '999px',
                          transform: 'translate(-50%, -50%)',
                          background: isMuted ? '#d97c78' : isBoosted ? '#fbe3b5' : '#efe5d1',
                          border: `1.5px solid ${
                            isMuted ? '#992626' : isBoosted ? '#e8a74e' : '#c49852'
                          }`,
                          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.65)',
                          pointerEvents: 'none',
                        }}
                      />
                    </div>
                    <input
                      type="range"
                      aria-label={`${p.name} volume`}
                      min={0}
                      max={MAX_PARTICIPANT_VOLUME}
                      step={1}
                      value={vol}
                      onChange={(e) => {
                        let next = Number(e.target.value);
                        if (Math.abs(next - DEFAULT_PARTICIPANT_VOLUME) <= 2) {
                          next = DEFAULT_PARTICIPANT_VOLUME;
                        }
                        if (next > 0) {
                          setLastNonZeroVolumes((prev) => ({ ...prev, [p.identity]: next }));
                        }
                        media.setParticipantVolume(p.identity, next);
                      }}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        margin: 0,
                        opacity: 0,
                        cursor: 'pointer',
                      }}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (vol !== DEFAULT_PARTICIPANT_VOLUME) {
                        media.setParticipantVolume(p.identity, DEFAULT_PARTICIPANT_VOLUME);
                      }
                    }}
                    title={vol === DEFAULT_PARTICIPANT_VOLUME ? 'Default volume (100%)' : 'Click to reset to 100%'}
                    style={{
                      minWidth: 34,
                      textAlign: 'right',
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      fontSize: '0.67rem',
                      fontVariantNumeric: 'tabular-nums',
                      flexShrink: 0,
                      cursor: vol === DEFAULT_PARTICIPANT_VOLUME ? 'default' : 'pointer',
                      color: isMuted
                        ? '#e28884'
                        : isBoosted
                        ? '#f3c472'
                        : 'var(--text-secondary)',
                    }}
                  >
                    {isMuted ? 'Muted' : `${vol}%`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Condensed Outgoing Private Chat Invites (top of rooms list) */}
      {outgoingInvites.length > 0 && (
        <div
          data-testid="voice-panel-outgoing-invites"
          style={{
            paddingBottom: '0.4rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.24rem',
          }}
        >
          <div
            style={{
              fontSize: '0.65rem',
              color: '#8ee5dc',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            Pending Private Chat ({outgoingInvites.length})
          </div>
          {outgoingInvites.map((inv) => (
            <div
              key={inv.id}
              className="wt-banner-enter"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.35rem',
                padding: '0.28rem 0.46rem',
                borderRadius: '6px',
                border: '1px solid rgba(126, 230, 220, 0.35)',
                background: 'rgba(26, 56, 52, 0.35)',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.32rem',
                  minWidth: 0,
                  fontSize: '0.71rem',
                  color: '#e6fffc',
                }}
              >
                <BellRing size={11} style={{ color: '#7ee6dc', flexShrink: 0 }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  Waiting on <strong>{inv.targetName || 'player'}</strong>
                </span>
              </span>
              {onCancelInvite && (
                <button
                  type="button"
                  data-testid="cancel-outgoing-invite-btn"
                  className="btn btn-sm"
                  style={{ padding: '0.12rem 0.34rem', fontSize: '0.64rem', flexShrink: 0 }}
                  onClick={() => onCancelInvite(inv.id)}
                  title={`Cancel private chat request to ${inv.targetName || 'player'}`}
                  aria-label={`Cancel private chat request to ${inv.targetName || 'player'}`}
                >
                  <X size={10} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Active Ad-Hoc Private Whispers (pinned at top of rooms list) */}
      {!(isSpectator && !canSeeGrim) && activePrivateRooms.length > 0 && (
        <div
          style={{
            paddingBottom: '0.45rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.32rem',
          }}
        >
          <div
            style={{
              fontSize: '0.67rem',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            {isNight
              ? isStoryteller
                ? 'Active Night Whispers (Hidden from Town)'
                : 'Your Private Night Whisper'
              : 'Active Private Whispers'}
          </div>
          {activePrivateRooms.map(({ roomId, occupants }) => {
            const isHere = media.joined && media.activeRoom === roomId;
            const pendingReq = pendingByRoomId.get(roomId);
            return (
              <div
                key={roomId}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.4rem',
                  padding: '0.4rem 0.52rem',
                  borderRadius: '6px',
                  border: `1px solid ${isHere ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                  background: isHere ? 'var(--accent-brass-dim)' : 'rgba(212, 195, 160, 0.04)',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.28rem',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      color: isHere ? '#f2e6cf' : '#e6cfa3',
                    }}
                  >
                    <Lock size={11} style={{ flexShrink: 0 }} />
                    <span>{isHere ? 'Your Private Whisper' : 'Private Whisper'}</span>
                  </div>
                  {isStoryteller && onKickFromRoom ? (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.24rem',
                        marginTop: '0.18rem',
                      }}
                    >
                      {occupants.map((o) => {
                        const canKick = o.id !== youId && !storytellerIds?.has(o.id);
                        return (
                          <span
                            key={o.id}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.2rem',
                              fontSize: '0.65rem',
                              color: 'var(--text-secondary)',
                              background: 'rgba(16, 12, 10, 0.5)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '999px',
                              padding: '0.06rem 0.34rem',
                            }}
                          >
                            <span>{o.name}</span>
                            {canKick && (
                              <button
                                type="button"
                                title={`Remove ${o.name} from private room (return to Town Square)`}
                                aria-label={`Remove ${o.name} from private room`}
                                onClick={() => onKickFromRoom(o.id)}
                                style={{
                                  display: 'inline-grid',
                                  placeItems: 'center',
                                  width: 13,
                                  height: 13,
                                  borderRadius: '999px',
                                  border: 'none',
                                  padding: 0,
                                  background: 'rgba(153, 38, 38, 0.35)',
                                  color: '#f7c5be',
                                  cursor: 'pointer',
                                }}
                              >
                                <X size={9} />
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <div
                      style={{
                        fontSize: '0.67rem',
                        color: 'var(--text-muted)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={occupants.map((o) => o.name).join(', ')}
                    >
                      {occupants.map((o) => o.name).join(', ')}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
                  {isHere ? (
                    <span style={{ fontSize: '0.64rem', color: '#a5c79b', fontWeight: 600 }}>
                      Joined
                    </span>
                  ) : isStoryteller || (isSpectator && canSeeGrim) ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ fontSize: '0.67rem', padding: '0.2rem 0.45rem' }}
                      onClick={() => {
                        if (onDirectJoinRoom) {
                          onDirectJoinRoom(roomId);
                        } else {
                          void (media.joined ? media.switchRoom(roomId) : media.join(roomId));
                        }
                      }}
                      title={
                        isSpectator
                          ? 'Listen in on this private whisper as a hidden spectator'
                          : 'Drop into this private whisper directly as Storyteller'
                      }
                    >
                      <DoorOpen size={11} /> {isSpectator ? 'Listen In' : 'Drop In'}
                    </button>
                  ) : !isNight && !isSpectator && pendingReq ? (
                    <>
                      <span style={{ fontSize: '0.65rem', color: '#e6cfa3' }}>Requested</span>
                      {onCancelJoinRequest && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '0.16rem 0.28rem' }}
                          onClick={() => onCancelJoinRequest(pendingReq.id)}
                          title="Cancel join request"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </>
                  ) : !isNight && !isSpectator && onRequestJoinRoom ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.67rem', padding: '0.2rem 0.45rem' }}
                      onClick={() => onRequestJoinRoom(roomId)}
                      title="Knock to request entry to this private whisper"
                    >
                      <DoorOpen size={11} /> Knock
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Voice Rooms */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
        {isNight && (
          <div
            style={{
              fontSize: '0.72rem',
              color: '#dbeaff',
              background: 'rgba(29, 44, 82, 0.45)',
              border: '1px solid rgba(156, 192, 245, 0.42)',
              borderRadius: '6px',
              padding: '0.36rem 0.52rem',
              lineHeight: 1.38,
            }}
          >
            {isStoryteller
              ? 'Night Phase: whisper rooms are closed. Storyteller Sanctum stays open for STs & Grimoire spectators, and you can discreetly pull players in or start a private call below.'
              : canSeeGrim
              ? 'Night Phase: whisper rooms are closed. Storyteller Sanctum stays open so you can listen in on Storytellers.'
              : 'Night Phase: side rooms are closed. Only private whispers with the Storyteller are open and stay hidden from other players.'}
          </div>
        )}
        {!isNight && whisperCurfewActive && !isStoryteller && (
          <div
            style={{
              fontSize: '0.72rem',
              color: '#f3cf9b',
              background: 'rgba(153, 38, 38, 0.18)',
              border: '1px solid var(--border-wax)',
              borderRadius: '6px',
              padding: '0.32rem 0.48rem',
            }}
          >
            Whisper Curfew is active: private side rooms are closed until the next day.
          </div>
        )}
        {VOICE_ROOMS.filter((room) => {
          if (room.id === 'town-square') return true;
          if (room.id === 'sanctum') {
            // Storyteller Sanctum is always open Day & Night for STs & Grimoire-approved spectators,
            // and only visible to a regular player if they were discreetly pulled into it.
            return isStoryteller || canSeeGrim || (media.joined && media.activeRoom === 'sanctum');
          }
          if (isNight) return false;
          if (isSpectator && !canSeeGrim) return false;
          if (whisperCurfewActive && !isStoryteller) return false;
          return true;
        }).map((room) => {
          const isActive = media.activeRoom === room.id;
          const occupants =
            hideNightPresence && room.id === 'town-square' ? [] : occupantsByRoom.get(room.id) || [];
          return (
            <button
              key={room.id}
              type="button"
              className="wt-voice-room-btn"
              onMouseEnter={() => media.prepareConnection()}
              onFocus={() => media.prepareConnection()}
              onClick={() => {
                onFollowPlayer?.(null);
                void (media.joined ? media.switchRoom(room.id) : media.join(room.id));
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.16rem',
                padding: '0.38rem 0.55rem',
                borderRadius: '6px',
                border: `1px solid ${
                  isActive && media.joined ? 'var(--border-brass)' : 'var(--border-subtle)'
                }`,
                background:
                  isActive && media.joined ? 'var(--accent-brass-dim)' : 'rgba(212, 195, 160, 0.03)',
                color: isActive && media.joined ? '#f2e6cf' : 'var(--text-secondary)',
                fontSize: '0.76rem',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '0.35rem' }}>
                <span>{room.label}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                  {occupants.length > 0 && (
                    <span style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
                      {occupants.length}
                    </span>
                  )}
                  {isActive && media.joined && (
                    <span style={{ fontSize: '0.64rem', color: '#a5c79b', fontWeight: 600 }}>
                      Joined
                    </span>
                  )}
                </span>
              </div>
              {occupants.length > 0 && (
                room.id !== 'town-square' && isStoryteller && onKickFromRoom ? (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.24rem',
                      width: '100%',
                    }}
                  >
                    {occupants.map((o) => {
                      const canKick = o.id !== youId && !storytellerIds?.has(o.id);
                      return (
                        <span
                          key={o.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem',
                            fontSize: '0.65rem',
                            color: 'var(--text-secondary)',
                            background: 'rgba(16, 12, 10, 0.5)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '999px',
                            padding: '0.06rem 0.34rem',
                          }}
                        >
                          <span>{o.name}</span>
                          {canKick && (
                            <span
                              role="button"
                              tabIndex={0}
                              title={`Remove ${o.name} from ${room.label} (return to Town Square)`}
                              aria-label={`Remove ${o.name} from ${room.label}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onKickFromRoom(o.id);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onKickFromRoom(o.id);
                                }
                              }}
                              style={{
                                display: 'inline-grid',
                                placeItems: 'center',
                                width: 13,
                                height: 13,
                                borderRadius: '999px',
                                background: 'rgba(153, 38, 38, 0.35)',
                                color: '#f7c5be',
                                cursor: 'pointer',
                              }}
                            >
                              <X size={9} />
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    style={{
                      fontSize: '0.66rem',
                      color: 'var(--text-muted)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      width: '100%',
                    }}
                  >
                    {occupants.map((o) => o.name).join(', ')}
                  </div>
                )
              )}
            </button>
          );
        })}
      </div>

      {isSpectator && !canSeeGrim && (
        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', lineHeight: 1.35, padding: '0.1rem 0.15rem' }}>
          Private voice rooms and Follow Player unlock once the Storyteller approves your Grimoire request.
        </div>
      )}

      {/* Start Private Chat or Voice/Video Room: direct player dropdown + Invite */}
      {(onInviteToRoom || onOpenInviteModal) && inviteTargets.length > 0 && (
        <div
          style={{
            paddingTop: '0.5rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.36rem',
          }}
        >
          <div
            style={{
              fontSize: '0.67rem',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.35rem',
            }}
          >
            <span>
              {media.joined && media.activeRoom === 'sanctum' && isStoryteller
                ? 'Pull Into Sanctum'
                : isNight
                ? isStoryteller
                  ? textOnlyMode
                    ? 'Private Night Chat'
                    : 'Private Night Call'
                  : textOnlyMode
                  ? 'Chat with Storyteller'
                  : 'Call Storyteller'
                : media.joined && media.activeRoom !== 'town-square'
                ? 'Invite to This Room'
                : textOnlyMode
                ? 'Start Private Chat'
                : 'Start Private Room'}
            </span>
            {onOpenInviteModal && inviteTargets.length > 1 && (
              <button
                type="button"
                onClick={onOpenInviteModal}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  fontSize: '0.65rem',
                  color: 'var(--accent-brass)',
                  cursor: 'pointer',
                }}
                title="Open searchable player invite modal"
              >
                Search all
              </button>
            )}
          </div>
          {onInviteToRoom ? (
            <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
              <select
                className="input"
                aria-label="Choose a player to invite to a private room"
                value={
                  inviteTargets.some((t) => t.id === selectedInviteId)
                    ? selectedInviteId
                    : ''
                }
                onChange={(e) => setSelectedInviteId(e.target.value)}
                style={{ flex: 1, minWidth: 0, padding: '0.32rem 0.45rem', fontSize: '0.75rem' }}
              >
                <option value="">Choose player…</option>
                {inviteTargets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!inviteTargets.some((t) => t.id === selectedInviteId)}
                style={{ fontSize: '0.73rem', padding: '0.34rem 0.55rem', flexShrink: 0 }}
                onClick={() => {
                  const target = inviteTargets.find((t) => t.id === selectedInviteId);
                  if (!target) return;
                  onInviteToRoom(target.id);
                  setSelectedInviteId('');
                }}
                title={
                  textOnlyMode
                    ? 'Invite selected player to a private text room'
                    : 'Invite selected player to a private voice & video room'
                }
              >
                <BellRing size={12} /> Invite
              </button>
            </div>
          ) : onOpenInviteModal ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%', justifyContent: 'center', fontSize: '0.75rem', padding: '0.38rem 0.6rem' }}
              onClick={onOpenInviteModal}
              title="Open modal to invite a player to a room"
            >
              <BellRing size={13} />
              {textOnlyMode ? 'Invite to Private Chat...' : 'Invite to Private Room...'}
            </button>
          ) : null}
        </div>
      )}

      {/* Inline Room Text Chat when LiveKit is not configured */}
      {textOnlyMode && media.joined && (
        <div
          style={{
            paddingTop: '0.5rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.67rem',
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <MessageSquare size={11} /> {formatVoiceRoomLabel(media.activeRoom)} Chat
            </span>
            <span>{activeRoomMessages.length}</span>
          </div>

          <div
            ref={roomChatListRef}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
              maxHeight: '190px',
              minHeight: '90px',
              overflowY: 'auto',
              padding: '0.35rem',
              borderRadius: '6px',
              background: 'rgba(14, 10, 8, 0.55)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {activeRoomMessages.length === 0 ? (
              <div
                style={{
                  fontSize: '0.73rem',
                  color: 'var(--text-muted)',
                  textAlign: 'center',
                  padding: '0.9rem 0.4rem',
                }}
              >
                No messages in {formatVoiceRoomLabel(media.activeRoom)} yet.
              </div>
            ) : (
              activeRoomMessages.map((m) => {
                const mine = m.senderId === youId;
                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: mine ? 'flex-end' : 'flex-start',
                      maxWidth: '90%',
                      padding: '0.34rem 0.5rem',
                      borderRadius: '7px',
                      background: mine ? 'rgba(153, 38, 38, 0.28)' : 'rgba(212, 195, 160, 0.08)',
                      border: `1px solid ${mine ? 'var(--border-wax)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    <div style={{ fontSize: '0.64rem', color: '#bfa980', marginBottom: '0.08rem' }}>
                      {mine ? 'You' : m.senderName}
                    </div>
                    <div
                      className="serif-body"
                      style={{ fontSize: '0.82rem', lineHeight: 1.32, color: '#efe5d1', wordBreak: 'break-word' }}
                    >
                      {m.body}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {!isSpectator && onSendRoomChat ? (
            <div style={{ display: 'flex', gap: '0.3rem' }}>
              <input
                className="input"
                style={{ padding: '0.36rem 0.5rem', fontSize: '0.78rem' }}
                placeholder={`Message ${formatVoiceRoomLabel(media.activeRoom)}…`}
                value={roomChatDraft}
                maxLength={500}
                onChange={(e) => setRoomChatDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitRoomChat()}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={submitRoomChat}
                disabled={!roomChatDraft.trim()}
                title="Send message to current room"
              >
                <Send size={12} />
              </button>
            </div>
          ) : (
            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
              Spectators can read room chat only.
            </div>
          )}
        </div>
      )}

      {/* Error / Status message */}
      {media.error && (
        <div
          style={{
            fontSize: '0.73rem',
            lineHeight: 1.35,
            color: '#f2b4ab',
            background: 'rgba(153, 38, 38, 0.2)',
            border: '1px solid rgba(186, 60, 60, 0.35)',
            borderRadius: '6px',
            padding: '0.45rem 0.55rem',
          }}
        >
          {media.error}
        </div>
      )}
    </div>
  );
};
