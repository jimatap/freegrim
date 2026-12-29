import React, { useEffect, useState } from 'react';
import { Bell, BellRing, Crown, Headphones, MessageSquare, UserMinus, X } from 'lucide-react';
import type { Track } from 'livekit-client';
import type { ParticipantConnectionQuality, VoiceRoomId } from '../hooks/useMediaRoom';
import type { CoStoryteller, SpeakingColorId, StorytellerPing, VoiceJoinRequest } from '../types/game';
import { getSpeakingColorPalette, type SpeakingColorDefinition } from '../themes';
import { ConnectionQualityBadge } from './ConnectionQualityBadge';
import { VideoTile } from './VideoTile';

interface Props {
  hostUserId?: string;
  hostName: string;
  hostAvatarUrl?: string;
  hostSpeakingColor?: SpeakingColorId;
  hostConnected?: boolean;
  storytellerTitle?: string;
  isStoryteller: boolean;
  videoTrack?: Track;
  isSpeaking?: boolean;
  inVoice?: boolean;
  connectionQuality?: ParticipantConnectionQuality;
  hostVoiceRoom?: string;
  coHost?: CoStoryteller;
  coVideoTrack?: Track;
  coIsSpeaking?: boolean;
  coInVoice?: boolean;
  coConnectionQuality?: ParticipantConnectionQuality;
  coVoiceRoom?: string;
  activeVoiceRoom?: VoiceRoomId;
  isSpectator?: boolean;
  canSeeGrim?: boolean;
  phase?: 'day' | 'night';
  whisperCurfewActive?: boolean;
  voiceJoinRequests?: VoiceJoinRequest[];
  onRequestJoinVoiceRoom?: (roomId: VoiceRoomId) => void;
  onCancelVoiceJoinRequest?: (requestId: string) => void;
  onDirectJoinVoiceRoom?: (roomId: VoiceRoomId) => void;
  canManageCoHost?: boolean;
  isCoHostSelf?: boolean;
  pings: StorytellerPing[];
  youId: string;
  dmCount: number;
  coDmCount?: number;
  onPing: () => void;
  onDmStoryteller: () => void;
  onDmCoStoryteller?: () => void;
  onRemoveCoHost?: () => void;
  onReplyPing: (ping: StorytellerPing) => void;
  onDismissPing: (pingId: string) => void;
  inDrawer?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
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

export const StorytellerCard: React.FC<Props> = ({
  hostUserId,
  hostName,
  hostAvatarUrl,
  hostSpeakingColor,
  hostConnected,
  storytellerTitle,
  isStoryteller,
  videoTrack,
  isSpeaking = false,
  inVoice = false,
  connectionQuality,
  hostVoiceRoom,
  coHost,
  coVideoTrack,
  coIsSpeaking = false,
  coInVoice = false,
  coConnectionQuality,
  coVoiceRoom,
  activeVoiceRoom,
  isSpectator = false,
  canSeeGrim = false,
  phase = 'day',
  whisperCurfewActive = false,
  voiceJoinRequests,
  onRequestJoinVoiceRoom,
  onCancelVoiceJoinRequest,
  onDirectJoinVoiceRoom,
  canManageCoHost = false,
  isCoHostSelf = false,
  pings,
  youId,
  dmCount,
  coDmCount = 0,
  onPing,
  onDmStoryteller,
  onDmCoStoryteller,
  onRemoveCoHost,
  onReplyPing,
  onDismissPing,
  inDrawer = false,
}) => {
  const [pingCooldownUntil, setPingCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const myActivePing = !isStoryteller ? pings.find((p) => p.senderId === youId) : undefined;
  const inCooldown = pingCooldownUntil > now;

  useEffect(() => {
    if (!inCooldown) return;
    const remaining = Math.max(100, pingCooldownUntil - Date.now() + 50);
    const t = window.setTimeout(() => setNow(Date.now()), remaining);
    return () => window.clearTimeout(t);
  }, [inCooldown, pingCooldownUntil]);

  const handlePingClick = () => {
    if (inCooldown) return;
    onPing();
    const t = Date.now();
    setNow(t);
    setPingCooldownUntil(t + 5000);
  };

  const stTitle = storytellerTitle?.trim() || 'Storyteller';
  const stTitlePlural = stTitle.endsWith('s') ? stTitle : `${stTitle}s`;
  const displayName = hostName.trim() || stTitle;
  const coDisplayName = coHost?.name?.trim() || stTitle;
  const hasCoHost = Boolean(coHost && coHost.id);
  const hasIncomingPings = isStoryteller && pings.length > 0;
  const anySpeaking = isSpeaking || (hasCoHost && coIsSpeaking);
  const hostSpeakingPalette = getSpeakingColorPalette(hostSpeakingColor);
  const coSpeakingPalette = getSpeakingColorPalette(coHost?.speakingColor);
  const activeCardSpeakingPalette = isSpeaking
    ? hostSpeakingPalette
    : coIsSpeaking
    ? coSpeakingPalette
    : hostSpeakingPalette;
  const portraitSize = videoTrack ? 96 : 80;
  const dualPortraitSize = videoTrack || coVideoTrack ? 80 : 68;
  const isPrimarySelf = Boolean(isStoryteller && (!hasCoHost || !isCoHostSelf) && (!hostUserId || hostUserId === youId || !isCoHostSelf));

  const renderAvatar = (opts: {
    name: string;
    avatarUrl?: string;
    track?: Track;
    speaking: boolean;
    speakingPalette: SpeakingColorDefinition;
    voice: boolean;
    connected?: boolean;
    connectionQuality?: ParticipantConnectionQuality;
    awayVoiceRoom?: string;
    isSelf: boolean;
    mirrored: boolean;
    size: number;
  }) => {
    const awayRoom = opts.awayVoiceRoom || '';
    const isAwayInVoice = Boolean(awayRoom && awayRoom !== 'town-square');
    const inSameAwayRoom = Boolean(activeVoiceRoom && awayRoom && activeVoiceRoom === awayRoom);
    const isPrivateAwayRoom = awayRoom.startsWith('private-');
    const canPrivilegeJoin = Boolean(isStoryteller || canSeeGrim);
    const canPlayerEnterBreakout = Boolean(!isSpectator && !whisperCurfewActive && phase !== 'night');
    const pendingReq =
      isAwayInVoice && isPrivateAwayRoom
        ? voiceJoinRequests?.find((r) => r.requesterId === youId && r.roomId === awayRoom)
        : undefined;
    const actionKind: 'direct' | 'request' | 'pending' | null =
      !isAwayInVoice || opts.isSelf || inSameAwayRoom
        ? null
        : canPrivilegeJoin && onDirectJoinVoiceRoom
          ? 'direct'
          : canPlayerEnterBreakout
            ? isPrivateAwayRoom
              ? pendingReq && onCancelVoiceJoinRequest
                ? 'pending'
                : onRequestJoinVoiceRoom
                  ? 'request'
                  : null
              : onDirectJoinVoiceRoom
                ? 'direct'
                : null
            : null;
    return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <div
        data-speaking={opts.speaking ? 'true' : 'false'}
        className={`display-title${opts.speaking ? ' wt-portrait-speaking' : ''}`}
        style={
          {
            '--speaking-rgb': opts.speakingPalette.rgb,
            width: opts.size,
            height: opts.size,
            borderRadius: '999px',
            overflow: 'hidden',
            background:
              'radial-gradient(circle at 35% 28%, var(--st-avatar-top) 0%, var(--st-avatar-mid) 62%, var(--st-avatar-bottom) 100%)',
            border: `2px ${isAwayInVoice && !opts.speaking && !hasIncomingPings ? 'dashed' : 'solid'} ${
              hasIncomingPings
                ? '#e05a54'
                : opts.speaking
                ? opts.speakingPalette.bright
                : 'var(--accent-brass)'
            }`,
            boxShadow: opts.speaking
              ? undefined
              : 'inset 0 2px 6px rgba(255, 228, 178, 0.16), 0 3px 10px rgba(0, 0, 0, 0.65)',
            color: 'var(--text-primary)',
            fontSize: opts.size >= 74 ? '1.3rem' : '1.08rem',
            fontWeight: 700,
            display: 'grid',
            placeItems: 'center',
            transition: 'width 0.22s ease, height 0.22s ease, border-color 0.18s ease, box-shadow 0.18s ease, filter 0.18s ease',
          } as React.CSSProperties
        }
      >
        {opts.track ? (
          <VideoTile track={opts.track} mirrored={opts.mirrored} />
        ) : opts.avatarUrl ? (
          <img
            src={opts.avatarUrl}
            alt={opts.name}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
              opacity: isAwayInVoice ? 0.45 : 1,
              filter: isAwayInVoice ? 'saturate(0.45)' : undefined,
            }}
          />
        ) : (
          <span style={isAwayInVoice ? { opacity: 0.45 } : undefined}>
            {getInitials(opts.name)}
          </span>
        )}
      </div>

      {isAwayInVoice && (
        <div
          data-testid="st-away-voice-badge"
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 6,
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
              gap: '0.2rem',
              padding: '0.1rem 0.38rem',
              borderRadius: '999px',
              background: 'linear-gradient(180deg, rgba(50, 36, 58, 0.96) 0%, rgba(28, 19, 36, 0.98) 100%)',
              border: '1px solid rgba(196, 152, 82, 0.72)',
              color: '#f3dfb8',
              fontSize: '0.58rem',
              fontWeight: 700,
              whiteSpace: 'nowrap',
              boxShadow: '0 3px 10px rgba(0, 0, 0, 0.72)',
            }}
          >
            <Headphones size={9} color="#c49852" />
            <span>{formatAwayVoiceLabel(awayRoom)}</span>
          </span>
          {actionKind === 'request' && onRequestJoinVoiceRoom && (
            <button
              type="button"
              onClick={() => onRequestJoinVoiceRoom(awayRoom as VoiceRoomId)}
              style={{
                pointerEvents: 'auto',
                padding: '0.08rem 0.36rem',
                borderRadius: '999px',
                background: 'linear-gradient(180deg, #b88836, #7d571c)',
                border: '1px solid #f5dfa4',
                color: '#fff8ea',
                fontSize: '0.55rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                boxShadow: '0 3px 10px rgba(0, 0, 0, 0.72)',
              }}
            >
              Request to Join
            </button>
          )}
          {actionKind === 'pending' && pendingReq && onCancelVoiceJoinRequest && (
            <button
              type="button"
              onClick={() => onCancelVoiceJoinRequest(pendingReq.id)}
              style={{
                pointerEvents: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.16rem',
                padding: '0.08rem 0.34rem',
                borderRadius: '999px',
                background: 'rgba(34, 24, 18, 0.94)',
                border: '1px solid rgba(230, 194, 120, 0.72)',
                color: '#f3d89c',
                fontSize: '0.55rem',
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
          {actionKind === 'direct' && onDirectJoinVoiceRoom && (
            <button
              type="button"
              onClick={() => onDirectJoinVoiceRoom(awayRoom as VoiceRoomId)}
              style={{
                pointerEvents: 'auto',
                padding: '0.08rem 0.42rem',
                borderRadius: '999px',
                background: 'linear-gradient(180deg, #b88836, #7d571c)',
                border: '1px solid #f5dfa4',
                color: '#fff8ea',
                fontSize: '0.55rem',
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

      {/* Wax-and-brass Storyteller crown crest */}
      <span
        className="wt-wax-seal"
        title={stTitle}
        style={{
          position: 'absolute',
          top: -3,
          right: -3,
          width: 22,
          height: 22,
          borderRadius: '999px',
          display: 'grid',
          placeItems: 'center',
          border: '1.5px solid #f3d89c',
        }}
      >
        <Crown size={11} color="#fff4df" strokeWidth={2.4} />
      </span>

      {/* Voice / Online presence indicator */}
      {(opts.voice || opts.connected) && (
        <span
          title={
            opts.speaking
              ? `${stTitle} speaking`
              : opts.voice
              ? `${stTitle} in voice room`
              : `${stTitle} online`
          }
          style={{
            position: 'absolute',
            bottom: 2,
            right: 2,
            width: 11,
            height: 11,
            borderRadius: '999px',
            background: opts.speaking ? opts.speakingPalette.hex : opts.voice ? '#a5c79b' : '#c49852',
            border: '2px solid #1a130f',
          }}
        />
      )}
      <ConnectionQualityBadge
        quality={opts.connectionQuality}
        size="sm"
        style={{ position: 'absolute', bottom: 0, left: 0, zIndex: 3 }}
      />
    </div>
    );
  };

  return (
    <div
      className="card"
      style={{
        width: inDrawer ? '100%' : hasCoHost ? '292px' : '268px',
        padding: inDrawer ? '0.6rem 0.7rem' : '0.7rem 0.82rem',
        background: 'linear-gradient(180deg, var(--st-card-bg-top), var(--st-card-bg-bottom))',
        border: `1.5px solid ${
          hasIncomingPings
            ? '#d94c46'
            : anySpeaking
            ? activeCardSpeakingPalette.hex
            : 'var(--border-brass)'
        }`,
        boxShadow: hasIncomingPings
          ? '0 0 22px rgba(217, 76, 70, 0.45), 0 8px 22px rgba(0, 0, 0, 0.72)'
          : anySpeaking
          ? `0 0 18px rgba(${activeCardSpeakingPalette.rgb}, 0.35), 0 8px 22px rgba(0, 0, 0, 0.7)`
          : '0 8px 22px rgba(0, 0, 0, 0.68)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.52rem',
        transition: 'border-color 0.25s ease, box-shadow 0.25s ease, width 0.2s ease',
      }}
    >
      {hasCoHost && coHost ? (
        <>
          {/* Option B: Dual-Portrait Storytellers Card */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
            <div
              className="display-title"
              style={{
                fontSize: '0.64rem',
                fontWeight: 700,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: '#c49852',
              }}
            >
              {stTitlePlural}
            </div>
            {(canManageCoHost || isCoHostSelf) && onRemoveCoHost && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={onRemoveCoHost}
                title={isCoHostSelf ? 'Step down to Spectator' : `Remove ${coDisplayName} as ${stTitle}`}
                style={{
                  padding: '0.12rem 0.42rem',
                  fontSize: '0.64rem',
                  color: '#f2b8ad',
                }}
              >
                <UserMinus size={11} /> {isCoHostSelf ? 'Step Down' : 'Remove'}
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', alignItems: 'start' }}>
            {/* Storyteller 1 */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.28rem', minWidth: 0, textAlign: 'center' }}>
              {renderAvatar({
                name: displayName,
                avatarUrl: hostAvatarUrl,
                track: videoTrack,
                speaking: isSpeaking,
                speakingPalette: hostSpeakingPalette,
                voice: inVoice,
                connected: hostConnected,
                connectionQuality,
                awayVoiceRoom: hostVoiceRoom,
                isSelf: isPrimarySelf,
                mirrored: isPrimarySelf,
                size: dualPortraitSize,
              })}
              <div
                className="serif-body"
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  color: '#f2e6cf',
                  lineHeight: 1.15,
                  width: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={displayName}
              >
                {displayName}
                {isPrimarySelf && (
                  <span style={{ color: '#d4aa5a', fontSize: '0.66rem', fontStyle: 'italic', marginLeft: '0.2rem' }}>
                    (you)
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.64rem', color: isSpeaking ? hostSpeakingPalette.hex : 'var(--text-muted)' }}>
                {isSpeaking ? 'Speaking' : hostConnected === false && !isPrimarySelf ? `${stTitle} (away)` : stTitle}
              </div>
            </div>

            {/* Storyteller 2 */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.28rem', minWidth: 0, textAlign: 'center' }}>
              {renderAvatar({
                name: coDisplayName,
                avatarUrl: coHost.avatarUrl,
                track: coVideoTrack,
                speaking: coIsSpeaking,
                speakingPalette: coSpeakingPalette,
                voice: coInVoice,
                connected: coHost.connected,
                connectionQuality: coConnectionQuality,
                awayVoiceRoom: coVoiceRoom,
                isSelf: isCoHostSelf,
                mirrored: isCoHostSelf,
                size: dualPortraitSize,
              })}
              <div
                className="serif-body"
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  color: '#f2e6cf',
                  lineHeight: 1.15,
                  width: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={coDisplayName}
              >
                {coDisplayName}
                {isCoHostSelf && (
                  <span style={{ color: '#d4aa5a', fontSize: '0.66rem', fontStyle: 'italic', marginLeft: '0.2rem' }}>
                    (you)
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.64rem', color: coIsSpeaking ? coSpeakingPalette.hex : 'var(--text-muted)' }}>
                {coIsSpeaking ? 'Speaking' : coHost.connected === false && !isCoHostSelf ? `${stTitle} (away)` : stTitle}
              </div>
            </div>
          </div>

          {!isStoryteller && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', paddingTop: '0.2rem', borderTop: '1px solid var(--border-subtle)' }}>
              <button
                type="button"
                className={`btn btn-sm ${inCooldown || myActivePing ? 'btn-primary' : ''}`}
                onClick={handlePingClick}
                disabled={inCooldown}
                title={
                  inCooldown
                    ? 'Ping sent. Please wait a moment before pinging again.'
                    : `Send an alert ping to get the ${stTitlePlural}' attention`
                }
                style={{
                  padding: '0.32rem 0.45rem',
                  fontSize: '0.74rem',
                  opacity: inCooldown ? 0.85 : 1,
                }}
              >
                {inCooldown || myActivePing ? <BellRing size={13} /> : <Bell size={13} />}
                <span>{inCooldown ? 'Pinged!' : myActivePing ? 'Pinged' : `Ping ${stTitlePlural}`}</span>
              </button>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.32rem' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onDmStoryteller}
                  title={`Send a private direct message to ${displayName}`}
                  style={{ padding: '0.28rem 0.38rem', fontSize: '0.71rem', overflow: 'hidden' }}
                >
                  <MessageSquare size={12} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {displayName}{dmCount > 0 ? ` (${dmCount})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onDmCoStoryteller || onDmStoryteller}
                  title={`Send a private direct message to ${coDisplayName}`}
                  style={{ padding: '0.28rem 0.38rem', fontSize: '0.71rem', overflow: 'hidden' }}
                >
                  <MessageSquare size={12} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {coDisplayName}{coDmCount > 0 ? ` (${coDmCount})` : ''}
                  </span>
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {/* Single Storyteller Card */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.62rem' }}>
            {renderAvatar({
              name: displayName,
              avatarUrl: hostAvatarUrl,
              track: videoTrack,
              speaking: isSpeaking,
              speakingPalette: hostSpeakingPalette,
              voice: inVoice,
              connected: hostConnected,
              connectionQuality,
              awayVoiceRoom: hostVoiceRoom,
              isSelf: isPrimarySelf,
              mirrored: isStoryteller,
              size: portraitSize,
            })}

            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                className="display-title"
                style={{
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: '#c49852',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                }}
              >
                <span>{stTitle}</span>
                {hostConnected === false && !isStoryteller && (
                  <span style={{ color: '#e08d87', fontSize: '0.58rem', textTransform: 'none', letterSpacing: 0 }}>
                    (away)
                  </span>
                )}
              </div>
              <div
                className="serif-body"
                style={{
                  fontSize: '0.96rem',
                  fontWeight: 600,
                  color: '#f2e6cf',
                  lineHeight: 1.18,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  overflow: 'hidden',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {displayName}
                </span>
                {isStoryteller && (
                  <span style={{ color: '#d4aa5a', fontSize: '0.7rem', fontStyle: 'italic', flexShrink: 0 }}>
                    (you)
                  </span>
                )}
                {isSpeaking && (
                  <span
                    className="wt-eq"
                    aria-label="Speaking"
                    style={{ flexShrink: 0, color: hostSpeakingPalette.bright }}
                  >
                    <span />
                    <span />
                    <span />
                  </span>
                )}
              </div>
            </div>
          </div>

          {!isStoryteller && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.38rem' }}>
              <button
                type="button"
                className={`btn btn-sm ${inCooldown || myActivePing ? 'btn-primary' : ''}`}
                onClick={handlePingClick}
                disabled={inCooldown}
                title={
                  inCooldown
                    ? 'Ping sent. Please wait a moment before pinging again.'
                    : `Send an alert ping to get the ${stTitle}'s attention`
                }
                style={{
                  padding: '0.34rem 0.45rem',
                  fontSize: '0.75rem',
                  opacity: inCooldown ? 0.85 : 1,
                }}
              >
                {inCooldown || myActivePing ? <BellRing size={13} /> : <Bell size={13} />}
                <span>{inCooldown ? 'Pinged!' : myActivePing ? 'Pinged' : 'Ping'}</span>
              </button>

              <button
                type="button"
                className="btn btn-sm"
                onClick={onDmStoryteller}
                title={`Send a private direct message to ${displayName}`}
                style={{ padding: '0.34rem 0.45rem', fontSize: '0.75rem' }}
              >
                <MessageSquare size={13} />
                <span>DM{dmCount > 0 ? ` (${dmCount})` : ''}</span>
              </button>
            </div>
          )}
        </>
      )}

      {/* Storyteller Incoming Pings Tray */}
      {hasIncomingPings && (
        <div
          style={{
            borderTop: '1px solid rgba(217, 76, 70, 0.35)',
            paddingTop: '0.45rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div
            style={{
              fontSize: '0.64rem',
              fontWeight: 700,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: '#f2b8ad',
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            <BellRing size={11} />
            <span>
              {pings.length === 1 ? 'Player Ping' : `${pings.length} Player Pings`}
            </span>
          </div>

          {pings.map((ping) => (
            <div
              key={ping.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.35rem',
                padding: '0.3rem 0.42rem',
                borderRadius: '6px',
                background: 'rgba(153, 38, 38, 0.24)',
                border: '1px solid var(--border-wax)',
              }}
            >
              <span
                className="serif-body"
                style={{
                  fontSize: '0.8rem',
                  color: '#f2e6cf',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={`${ping.senderName} pinged you`}
              >
                {ping.senderName}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.22rem', flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onReplyPing(ping)}
                  title={`Open private DM with ${ping.senderName}`}
                  style={{ padding: '0.18rem 0.4rem', fontSize: '0.68rem' }}
                >
                  <MessageSquare size={11} /> DM
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onDismissPing(ping.id)}
                  title="Dismiss ping"
                  style={{ padding: '0.18rem 0.28rem', fontSize: '0.68rem' }}
                >
                  <X size={11} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
