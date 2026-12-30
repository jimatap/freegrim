import React, { useMemo, useState } from 'react';
import {
  BellRing,
  DoorOpen,
  Eye,
  Headphones,
  Lock,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  ScanFace,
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
  formatVoiceRoomLabel,
  type MediaRoomState,
  type VoiceRoomId,
} from '../hooks/useMediaRoom';
import type { VoiceJoinRequest } from '../types/game';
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
  inviteTargets?: { id: string; name: string }[];
  onInviteToRoom?: (targetId: string) => void;
  onRequestJoinRoom?: (roomId: VoiceRoomId) => void;
  onCancelJoinRequest?: (requestId: string) => void;
  onDirectJoinRoom?: (roomId: VoiceRoomId) => void;
  followablePlayers?: { id: string; name: string }[];
  followedPlayerId?: string | null;
  onFollowPlayer?: (playerId: string | null) => void;
  whisperCurfewActive?: boolean;
  phase?: 'day' | 'night';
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
  inviteTargets = [],
  onInviteToRoom,
  onRequestJoinRoom,
  onCancelJoinRequest,
  onDirectJoinRoom,
  followablePlayers = [],
  followedPlayerId = null,
  onFollowPlayer,
  whisperCurfewActive = false,
  phase = 'day',
}) => {
  const isNight = phase === 'night';
  const [capturingPtt, setCapturingPtt] = useState(false);
  const [inviteTargetId, setInviteTargetId] = useState('');
  const [invitedFeedback, setInvitedFeedback] = useState<string | null>(null);
  const [lastNonZeroVolumes, setLastNonZeroVolumes] = useState<Record<string, number>>({});
  const localVideoTrack = youId ? media.videoTracks[youId] : undefined;
  const inPrivateRoom = media.joined && media.activeRoom.startsWith('private-');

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
          <Headphones size={12} /> Voice & Video
        </div>
        <span
          className="badge"
          style={{
            color: media.reconnecting
              ? '#f5d284'
              : media.joined
              ? '#a5c79b'
              : media.connecting
              ? '#e6cfa3'
              : 'var(--text-muted)',
            fontSize: '0.64rem',
          }}
        >
          {media.reconnecting
            ? 'reconnecting'
            : media.joined
            ? `${media.connectedIds.size} live`
            : media.connecting
            ? 'connecting'
            : 'offline'}
        </span>
      </div>

      {/* Reconnecting banner */}
      {media.reconnecting && (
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
          Reconnecting to voice & video…
        </div>
      )}

      {/* Primary Join / Media Controls */}
      {!media.joined ? (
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
            className={`btn btn-sm ${media.camEnabled ? 'btn-primary' : ''}`}
            onClick={() => void media.toggleCam()}
            title={media.camEnabled ? 'Turn off camera' : 'Turn on camera'}
            style={{ justifyContent: 'center' }}
          >
            {media.camEnabled ? <Video size={13} /> : <VideoOff size={13} />}
            {media.camEnabled ? 'Cam On' : 'Cam Off'}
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

      {/* Camera effects: Auto-Frame Face & Background Blur (hidden for listen-only spectators) */}
      {!isSpectator && (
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

      {/* Push-to-Talk toggle & keybind */}
      {!isSpectator && (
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
      {media.joined && remoteVoiceParticipants.length > 0 && (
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
          const occupants = occupantsByRoom.get(room.id) || [];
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

      {/* Active Ad-Hoc Private Whispers */}
      {!(isSpectator && !canSeeGrim) && activePrivateRooms.length > 0 && (
        <div
          style={{
            paddingTop: '0.5rem',
            borderTop: '1px solid var(--border-subtle)',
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

      {/* Start Private Call / Invite Someone to Current Room */}
      {onInviteToRoom && inviteTargets.length > 0 && (
        <div
          style={{
            paddingTop: '0.5rem',
            borderTop: '1px solid var(--border-subtle)',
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
            {media.joined && media.activeRoom === 'sanctum' && isStoryteller
              ? 'Pull Into Sanctum (Hidden from Town)'
              : isNight
              ? isStoryteller
                ? 'Private Night Call (Hidden)'
                : 'Private Call with Storyteller'
              : media.joined && media.activeRoom !== 'town-square'
              ? 'Invite Into This Room'
              : 'Start Private Call'}
          </div>
          <div style={{ display: 'flex', gap: '0.32rem' }}>
            <select
              className="input"
              value={inviteTargetId}
              onChange={(e) => setInviteTargetId(e.target.value)}
              style={{ padding: '0.3rem 0.45rem', fontSize: '0.74rem', flex: 1, minWidth: 0 }}
            >
              <option value="">Select player…</option>
              {inviteTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!inviteTargetId}
              style={{ fontSize: '0.72rem', padding: '0.28rem 0.55rem', flexShrink: 0 }}
              onClick={() => {
                if (!inviteTargetId) return;
                const chosen = inviteTargets.find((t) => t.id === inviteTargetId);
                onInviteToRoom(inviteTargetId);
                setInvitedFeedback(`Rang ${chosen?.name || 'player'}!`);
                setInviteTargetId('');
                window.setTimeout(() => setInvitedFeedback(null), 3000);
              }}
              title="Ring this player to join a private voice/video room"
            >
              <BellRing size={12} /> Ring
            </button>
          </div>
          {invitedFeedback && (
            <div style={{ fontSize: '0.68rem', color: '#a5c79b' }}>{invitedFeedback}</div>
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
