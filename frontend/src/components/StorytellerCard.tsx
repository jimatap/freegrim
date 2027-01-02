import React, { useEffect, useState } from 'react';
import { Bell, BellRing, ChevronDown, ChevronUp, Coffee, Crown, Eye, Hand, Headphones, ImageOff, MessageCircle, MessageSquare, UserMinus, Volume2, X } from 'lucide-react';
import type { MediaVideoTrack, ParticipantConnectionQuality, VoiceRoomId } from '../hooks/useMediaRoom';
import type { CoStoryteller, NameplateStyleId, NameplateThemeId, SpeakingColorId, StorytellerPing, VoiceJoinRequest } from '../types/game';
import { getNameplateTheme, getSpeakingColorPalette, type SpeakingColorDefinition } from '../themes';
import { ConnectionQualityBadge } from './ConnectionQualityBadge';
import { AvatarImage } from './AvatarImage';
import { VideoTile } from './VideoTile';
import { getInitials } from '../utils/initials';

interface Props {
  hostUserId?: string;
  hostName: string;
  hostPronouns?: string;
  hostAvatarUrl?: string;
  hostSpeakingColor?: SpeakingColorId;
  hostNameplateTheme?: NameplateThemeId;
  hostNameplateStyle?: NameplateStyleId;
  hostConnected?: boolean;
  hostVacant?: boolean;
  hostHandRaised?: boolean;
  hostIsBrb?: boolean;
  canClaimStoryteller?: boolean;
  onClaimStoryteller?: () => void;
  storytellerTitle?: string;
  isStoryteller: boolean;
  videoTrack?: MediaVideoTrack;
  isSpeaking?: boolean;
  inVoice?: boolean;
  connectionQuality?: ParticipantConnectionQuality;
  hostVoiceRoom?: string;
  coHost?: CoStoryteller;
  coHosts?: CoStoryteller[];
  coVideoTracks?: Record<string, MediaVideoTrack | undefined>;
  coSpeakingIds?: Set<string>;
  coConnectedIds?: Set<string>;
  coConnectionQualities?: Record<string, ParticipantConnectionQuality | undefined>;
  coVoiceRooms?: Record<string, string | undefined>;
  activeVoiceRoom?: VoiceRoomId;
  isSpectator?: boolean;
  canSeeGrim?: boolean;
  phase?: 'day' | 'night';
  whisperCurfewActive?: boolean;
  voiceJoinRequests?: VoiceJoinRequest[];
  onRequestJoinVoiceRoom?: (roomId: VoiceRoomId) => void;
  onCancelVoiceJoinRequest?: (requestId: string) => void;
  onDirectJoinVoiceRoom?: (roomId: VoiceRoomId) => void;
  onInviteToPrivateChat?: (targetId: string) => void;
  followedTargetId?: string | null;
  onToggleFollow?: (targetId: string) => void;
  hiddenPortraitIds?: Set<string>;
  onToggleHidePortrait?: (targetId: string) => void;
  quickChatBubblesOpen?: boolean;
  canManageCoHost?: boolean;
  pings: StorytellerPing[];
  youId: string;
  dmCount: number;
  broadcastDmCount?: number;
  dmCountsByStId?: Record<string, number>;
  onPing: () => void;
  onDmStoryteller: () => void;
  onDmAllStorytellers?: () => void;
  onDmSpecificStoryteller?: (stId: string) => void;
  onRemoveCoHost?: (coHostId: string) => void;
  onReplyPing: (ping: StorytellerPing) => void;
  onDismissPing: (pingId: string) => void;
  inDrawer?: boolean;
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

export const StorytellerCard: React.FC<Props> = ({
  hostUserId,
  hostName,
  hostPronouns,
  hostAvatarUrl,
  hostSpeakingColor,
  hostNameplateTheme,
  hostNameplateStyle,
  hostConnected,
  hostVacant = false,
  hostHandRaised = false,
  hostIsBrb = false,
  canClaimStoryteller = false,
  onClaimStoryteller,
  storytellerTitle,
  isStoryteller,
  videoTrack,
  isSpeaking = false,
  inVoice = false,
  connectionQuality,
  hostVoiceRoom,
  coHost,
  coHosts,
  coVideoTracks,
  coSpeakingIds,
  coConnectedIds,
  coConnectionQualities,
  coVoiceRooms,
  activeVoiceRoom,
  isSpectator = false,
  canSeeGrim = false,
  phase = 'day',
  whisperCurfewActive = false,
  voiceJoinRequests,
  onRequestJoinVoiceRoom,
  onCancelVoiceJoinRequest,
  onDirectJoinVoiceRoom,
  onInviteToPrivateChat,
  followedTargetId = null,
  onToggleFollow,
  hiddenPortraitIds,
  onToggleHidePortrait,
  quickChatBubblesOpen = false,
  canManageCoHost = false,
  pings,
  youId,
  dmCount,
  broadcastDmCount = 0,
  dmCountsByStId,
  onPing,
  onDmStoryteller,
  onDmAllStorytellers,
  onDmSpecificStoryteller,
  onRemoveCoHost,
  onReplyPing,
  onDismissPing,
  inDrawer = false,
}) => {
  const [pingCooldownUntil, setPingCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [isCompactScreen, setIsCompactScreen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 1180 : false
  );
  const [expandedCompact, setExpandedCompact] = useState(false);
  const [lastSpeakingStId, setLastSpeakingStId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 1180px)');
    const sync = () => {
      setIsCompactScreen(mq.matches);
      if (!mq.matches) setExpandedCompact(false);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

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
  const displayName = hostVacant ? 'Open Seat' : hostName.trim() || stTitle;
  const effectiveCoHosts = (coHosts && coHosts.length > 0 ? coHosts : coHost ? [coHost] : []).slice(0, 3);
  const hasCoHosts = effectiveCoHosts.length > 0;
  const totalSTs = 1 + effectiveCoHosts.length;
  const isCompactMulti = totalSTs >= 3;
  const hasIncomingPings = isStoryteller && pings.length > 0;

  const hostSpeakingPalette = getSpeakingColorPalette(hostSpeakingColor);
  const speakingCoHost = effectiveCoHosts.find((ch) => Boolean(coSpeakingIds?.has(ch.id)));
  const anySpeaking = isSpeaking || Boolean(speakingCoHost);
  const activeCardSpeakingPalette = isSpeaking
    ? hostSpeakingPalette
    : speakingCoHost
    ? getSpeakingColorPalette(speakingCoHost.speakingColor)
    : hostSpeakingPalette;

  const anyMultiVideo = Boolean(
    videoTrack || effectiveCoHosts.some((ch) => Boolean(coVideoTracks?.[ch.id]))
  );
  const portraitSize = videoTrack ? 96 : 80;
  const multiPortraitSize = isCompactMulti
    ? anyMultiVideo
      ? 50
      : 44
    : anyMultiVideo
    ? 72
    : 62;
  const isPrimarySelf = Boolean(
    isStoryteller && (!hostUserId || hostUserId === youId)
  );

  const renderAvatar = (opts: {
    id?: string;
    name: string;
    avatarUrl?: string;
    nameplateThemeId?: NameplateThemeId;
    nameplateStyle?: NameplateStyleId;
    track?: MediaVideoTrack;
    speaking: boolean;
    speakingPalette: SpeakingColorDefinition;
    voice: boolean;
    connected?: boolean;
    connectionQuality?: ParticipantConnectionQuality;
    awayVoiceRoom?: string;
    handRaised?: boolean;
    isBrb?: boolean;
    isSelf: boolean;
    isVacant?: boolean;
    hiddenOverride?: boolean;
    mirrored: boolean;
    size: number;
  }) => {
    const npTheme = getNameplateTheme(opts.nameplateThemeId);
    const useNpOutline = Boolean(npTheme && !opts.speaking && !hasIncomingPings);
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
    const canInviteSt = Boolean(
      opts.id &&
        !opts.isSelf &&
        !opts.isVacant &&
        !isSpectator &&
        !inSameAwayRoom &&
        (!isAwayInVoice || Boolean(activeVoiceRoom && activeVoiceRoom !== 'town-square')) &&
        onInviteToPrivateChat &&
        (isStoryteller || (phase !== 'night' && !whisperCurfewActive))
    );
    const inviteStLabel =
      activeVoiceRoom && activeVoiceRoom !== 'town-square'
        ? `Invite ${opts.name} to ${formatAwayVoiceLabel(activeVoiceRoom)}`
        : `Request private chat with ${opts.name}`;
    const canFollowSt = Boolean(
      opts.id &&
        !opts.isSelf &&
        !opts.isVacant &&
        onToggleFollow &&
        (isStoryteller || (isSpectator && canSeeGrim))
    );
    const canHidePortraitSt = Boolean(
      opts.id &&
        !opts.isSelf &&
        !opts.isVacant &&
        onToggleHidePortrait
    );
    const isPortraitHidden = Boolean(
      opts.hiddenOverride || (opts.id && hiddenPortraitIds?.has(opts.id))
    );
    const canWhisperSt = Boolean(
      opts.id &&
        !opts.isSelf &&
        !opts.isVacant &&
        onDmSpecificStoryteller
    );
    const isFollowedSt = Boolean(canFollowSt && opts.id && followedTargetId === opts.id);
    const showStEnterPills = Boolean(
      quickChatBubblesOpen && (canWhisperSt || canInviteSt || canFollowSt)
    );
    const cornerBtnSize = opts.size <= 52 ? 20 : 24;
    const cornerIconSize = opts.size <= 52 ? 10 : 12;
    const cornerOffset = opts.size <= 52 ? -6 : -3;
    return (
    <div className="wt-st-avatar-wrap" style={{ position: 'relative', flexShrink: 0, marginTop: '3px' }}>
      {showStEnterPills && opts.id && (
        <div
          className="wt-tab-content"
          style={{
            position: 'absolute',
            bottom: 'calc(100% + 10px)',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 14,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.24rem',
          }}
        >
          {canWhisperSt && (
            <button
              type="button"
              data-testid="st-whisper-bubble"
              onClick={(e) => {
                e.stopPropagation();
                onDmSpecificStoryteller?.(opts.id!);
              }}
              title={`Whisper ${opts.name}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.22rem',
                padding: '0.18rem 0.48rem',
                borderRadius: '999px',
                background: 'linear-gradient(180deg, #b88836, #7d571c)',
                border: '1.5px solid #f5dfa4',
                color: '#fff8ea',
                fontSize: '0.66rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.75), 0 0 10px rgba(230, 194, 120, 0.45)',
              }}
            >
              <MessageCircle size={11} strokeWidth={2.4} />
              <span>Whisper</span>
            </button>
          )}
          {canInviteSt && (
            <button
              type="button"
              data-testid="st-private-chat-bubble"
              onClick={(e) => {
                e.stopPropagation();
                onInviteToPrivateChat?.(opts.id!);
              }}
              title={inviteStLabel}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.24rem',
                padding: '0.18rem 0.48rem',
                borderRadius: '999px',
                background: 'linear-gradient(180deg, #2d7a72, #1b4f4a)',
                border: '1.5px solid #7ee6dc',
                color: '#f0fffd',
                fontSize: '0.66rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.75), 0 0 10px rgba(79, 209, 197, 0.45)',
              }}
            >
              <Volume2 size={11} strokeWidth={2.4} />
              <span>{canFollowSt ? 'Chat' : 'Private Chat'}</span>
            </button>
          )}
          {canFollowSt && (
            <button
              type="button"
              data-testid="st-follow-bubble"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFollow?.(opts.id!);
              }}
              title={isFollowedSt ? `Stop following ${opts.name}` : `Auto-follow ${opts.name} into voice/chat rooms`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.22rem',
                padding: '0.18rem 0.48rem',
                borderRadius: '999px',
                background: isFollowedSt
                  ? 'linear-gradient(180deg, #c98f24, #84580d)'
                  : 'linear-gradient(180deg, #4b3860, #2c1f3b)',
                border: `1.5px solid ${isFollowedSt ? '#ffe7a8' : '#c9b3e8'}`,
                color: '#fff8ea',
                fontSize: '0.66rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.75)',
              }}
            >
              <Eye size={11} strokeWidth={2.4} />
              <span>{isFollowedSt ? 'Following' : 'Follow'}</span>
            </button>
          )}
        </div>
      )}
      <div
        data-speaking={opts.speaking ? 'true' : 'false'}
        className={[
          'display-title',
          opts.speaking ? 'wt-portrait-speaking' : '',
          useNpOutline ? 'wt-nameplate-shimmer-border' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={
          {
            '--speaking-rgb': opts.speakingPalette.rgb,
            width: opts.size,
            height: opts.size,
            borderRadius: '999px',
            overflow: 'hidden',
            background: useNpOutline && npTheme
              ? `radial-gradient(circle at 35% 28%, var(--st-avatar-top) 0%, var(--st-avatar-mid) 62%, var(--st-avatar-bottom) 100%) padding-box, ${npTheme.gradient} border-box`
              : 'radial-gradient(circle at 35% 28%, var(--st-avatar-top) 0%, var(--st-avatar-mid) 62%, var(--st-avatar-bottom) 100%)',
            border: useNpOutline
              ? '3px solid transparent'
              : `2px ${isAwayInVoice && !opts.speaking && !hasIncomingPings ? 'dashed' : 'solid'} ${
                  hasIncomingPings
                    ? '#e05a54'
                    : opts.speaking
                    ? opts.speakingPalette.bright
                    : 'var(--accent-brass)'
                }`,
            boxShadow: opts.speaking
              ? undefined
              : useNpOutline && npTheme
              ? `0 0 12px ${npTheme.glow}, 0 3px 10px rgba(0, 0, 0, 0.65)`
              : 'inset 0 2px 6px rgba(255, 228, 178, 0.16), 0 3px 10px rgba(0, 0, 0, 0.65)',
            color: 'var(--text-primary)',
            fontSize: opts.size >= 74 ? '1.3rem' : opts.size >= 56 ? '1.05rem' : '0.82rem',
            fontWeight: 700,
            display: 'grid',
            placeItems: 'center',
            transition: 'width 0.22s ease, height 0.22s ease, border-color 0.18s ease, box-shadow 0.18s ease, filter 0.18s ease',
          } as React.CSSProperties
        }
      >
        {isPortraitHidden ? (
          <span style={isAwayInVoice ? { opacity: 0.45 } : undefined}>
            {getInitials(opts.name, 'ST')}
          </span>
        ) : opts.track ? (
          <VideoTile track={opts.track} mirrored={opts.mirrored} />
        ) : opts.avatarUrl ? (
          <AvatarImage
            src={opts.avatarUrl}
            alt={opts.name}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
              opacity: isAwayInVoice || opts.isBrb ? 0.45 : 1,
              filter: isAwayInVoice || opts.isBrb ? 'saturate(0.45)' : undefined,
            }}
          />
        ) : (
          <span style={isAwayInVoice ? { opacity: 0.45 } : undefined}>
            {getInitials(opts.name, 'ST')}
          </span>
        )}
      </div>

      {/* Hover Hide/Show Portrait & Camera button (upper-left of ST portrait, local per-viewer toggle) */}
      {canHidePortraitSt && opts.id && (
        <button
          type="button"
          className={isPortraitHidden ? undefined : 'wt-pod-hover-action'}
          data-testid="st-hide-portrait-btn"
          aria-label={
            isPortraitHidden
              ? `Show ${opts.name}'s portrait and camera`
              : `Hide ${opts.name}'s portrait and camera`
          }
          title={
            isPortraitHidden
              ? `Portrait & camera hidden for ${opts.name} (click to show)`
              : `Hide ${opts.name}'s portrait & camera (local only)`
          }
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            onToggleHidePortrait?.(opts.id!);
          }}
          style={{
            position: 'absolute',
            top: cornerOffset,
            left: cornerOffset,
            width: cornerBtnSize,
            height: cornerBtnSize,
            borderRadius: '999px',
            padding: 0,
            display: 'grid',
            placeItems: 'center',
            background: isPortraitHidden
              ? 'linear-gradient(180deg, #5d4b3a, #3a2d22)'
              : 'linear-gradient(180deg, #3a3430, #221d1a)',
            border: `1.5px solid ${isPortraitHidden ? '#e6c280' : '#b8a993'}`,
            color: isPortraitHidden ? '#ffe8b8' : '#efe5d1',
            boxShadow: '0 3px 10px rgba(0, 0, 0, 0.8)',
            cursor: 'pointer',
            zIndex: 10,
          }}
        >
          <ImageOff size={cornerIconSize} strokeWidth={isPortraitHidden ? 2.4 : 2.2} />
        </button>
      )}

      {/* Hover Whisper button (upper-right of ST portrait) */}
      {canWhisperSt && !quickChatBubblesOpen && opts.id && (
        <button
          type="button"
          className="wt-pod-hover-action"
          data-testid="st-whisper-btn"
          aria-label={`Whisper ${opts.name}`}
          title={`Whisper ${opts.name}`}
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            onDmSpecificStoryteller?.(opts.id!);
          }}
          style={{
            position: 'absolute',
            top: cornerOffset,
            right: cornerOffset,
            width: cornerBtnSize,
            height: cornerBtnSize,
            borderRadius: '999px',
            padding: 0,
            display: 'grid',
            placeItems: 'center',
            background: 'linear-gradient(180deg, #b88836, #7d571c)',
            border: '1.5px solid #f5dfa4',
            color: '#fff8ea',
            boxShadow: '0 3px 10px rgba(0, 0, 0, 0.8), 0 0 10px rgba(230, 194, 120, 0.45)',
            cursor: 'pointer',
            zIndex: 10,
          }}
        >
          <MessageCircle size={cornerIconSize} strokeWidth={2.4} />
        </button>
      )}

      {canInviteSt && !quickChatBubblesOpen && opts.id && (
        <button
          type="button"
          className="wt-pod-hover-action"
          data-testid="st-private-chat-btn"
          aria-label={inviteStLabel}
          title={inviteStLabel}
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            onInviteToPrivateChat?.(opts.id!);
          }}
          style={{
            position: 'absolute',
            bottom: cornerOffset,
            right: cornerOffset,
            width: cornerBtnSize,
            height: cornerBtnSize,
            borderRadius: '999px',
            padding: 0,
            display: 'grid',
            placeItems: 'center',
            background: 'linear-gradient(180deg, #2d7a72, #1b4f4a)',
            border: '1.5px solid #7ee6dc',
            color: '#f0fffd',
            boxShadow: '0 3px 10px rgba(0, 0, 0, 0.8), 0 0 10px rgba(79, 209, 197, 0.5)',
            cursor: 'pointer',
            zIndex: 10,
          }}
        >
          <Volume2 size={cornerIconSize} strokeWidth={2.4} />
        </button>
      )}

      {canFollowSt && !quickChatBubblesOpen && opts.id && (
        <button
          type="button"
          className={isFollowedSt ? undefined : 'wt-pod-hover-action'}
          data-testid="st-follow-btn"
          aria-label={isFollowedSt ? `Stop following ${opts.name}` : `Follow ${opts.name}`}
          title={isFollowedSt ? `Following ${opts.name} (click to stop)` : `Auto-follow ${opts.name} into voice/chat rooms`}
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            onToggleFollow?.(opts.id!);
          }}
          style={{
            position: 'absolute',
            bottom: cornerOffset,
            left: cornerOffset,
            width: cornerBtnSize,
            height: cornerBtnSize,
            borderRadius: '999px',
            padding: 0,
            display: 'grid',
            placeItems: 'center',
            background: isFollowedSt
              ? 'linear-gradient(180deg, #c98f24, #84580d)'
              : 'linear-gradient(180deg, #4b3860, #2c1f3b)',
            border: `1.5px solid ${isFollowedSt ? '#ffe7a8' : '#c9b3e8'}`,
            color: '#fff8ea',
            boxShadow: isFollowedSt
              ? '0 0 12px rgba(242, 185, 75, 0.75), 0 3px 10px rgba(0, 0, 0, 0.8)'
              : '0 3px 10px rgba(0, 0, 0, 0.8)',
            cursor: 'pointer',
            zIndex: 10,
          }}
        >
          <Eye size={cornerIconSize} strokeWidth={2.4} />
        </button>
      )}

      {opts.isBrb && (
        <span
          data-testid="st-brb-badge"
          title={`${opts.name} is away (Be Right Back)`}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.18rem',
            padding: '0.14rem 0.42rem',
            borderRadius: '999px',
            fontSize: '0.62rem',
            fontWeight: 800,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            background: 'rgba(28, 18, 10, 0.92)',
            border: '1.5px solid #e6b85c',
            color: '#ffe5ad',
            boxShadow: '0 3px 10px rgba(0, 0, 0, 0.85)',
            zIndex: 7,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <Coffee size={10} strokeWidth={2.5} />
          BRB
        </span>
      )}

      {opts.handRaised && (
        <span
          data-testid="st-hand-raised-badge"
          title={`${opts.name} raised their hand`}
          style={{
            position: 'absolute',
            top: -10,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.18rem',
            padding: '0.14rem 0.44rem',
            borderRadius: '999px',
            fontSize: '0.62rem',
            fontWeight: 800,
            color: '#fff6e6',
            background: 'radial-gradient(circle at 35% 30%, #e8453c, #9a1418)',
            border: '1.5px solid #ffd2cc',
            boxShadow: '0 0 12px rgba(224, 62, 54, 0.72), 0 2px 6px rgba(0, 0, 0, 0.8)',
            zIndex: 9,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          <Hand size={10} strokeWidth={2.5} />
          Hand
        </span>
      )}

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

      {/* Wax-and-brass Storyteller crown crest (top-center so all 4 corner portrait actions stay clear) */}
      <span
        className="wt-wax-seal"
        data-testid="st-crown-crest"
        title={stTitle}
        style={{
          position: 'absolute',
          top: opts.size <= 52 ? -8 : -9,
          left: '50%',
          transform: 'translateX(-50%)',
          width: opts.size <= 52 ? 16 : 22,
          height: opts.size <= 52 ? 16 : 22,
          borderRadius: '999px',
          display: 'grid',
          placeItems: 'center',
          border: '1.5px solid #f3d89c',
          zIndex: 4,
          pointerEvents: 'none',
        }}
      >
        <Crown size={opts.size <= 52 ? 8 : 11} color="#fff4df" strokeWidth={2.4} />
      </span>

      {/* Online presence dot when connected but not in voice (voice uses the 3 o'clock candle signal meter) */}
      {!opts.voice && opts.connected && (
        <span
          title={`${stTitle} online`}
          style={{
            position: 'absolute',
            bottom: 2,
            right: 2,
            width: 11,
            height: 11,
            borderRadius: '999px',
            background: '#c49852',
            border: '2px solid #1a130f',
          }}
        />
      )}
      <ConnectionQualityBadge
        quality={opts.connectionQuality}
        inVoice={opts.voice}
        size="sm"
        style={{ position: 'absolute', top: '50%', right: -9, transform: 'translateY(-50%)', zIndex: 4 }}
      />
    </div>
    );
  };

  const allStorytellers = [
    {
      id: hostUserId || 'host',
      name: displayName,
      pronouns: hostPronouns,
      avatarUrl: hostAvatarUrl,
      nameplateTheme: hostNameplateTheme,
      nameplateStyle: hostNameplateStyle,
      speakingPalette: hostSpeakingPalette,
      track: videoTrack,
      speaking: isSpeaking,
      voice: inVoice,
      connected: hostConnected,
      connectionQuality,
      voiceRoom: hostVoiceRoom,
      handRaised: hostHandRaised,
      isBrb: hostIsBrb,
      isPrimary: true,
      isSelf: isPrimarySelf,
    },
    ...effectiveCoHosts.map((ch) => ({
      id: ch.id,
      name: ch.name?.trim() || stTitle,
      pronouns: ch.pronouns,
      avatarUrl: ch.avatarUrl,
      nameplateTheme: ch.nameplateTheme,
      nameplateStyle: ch.nameplateStyle,
      speakingPalette: getSpeakingColorPalette(ch.speakingColor),
      track: coVideoTracks?.[ch.id],
      speaking: Boolean(coSpeakingIds?.has(ch.id)),
      voice: Boolean(coConnectedIds?.has(ch.id)),
      connected: ch.connected,
      connectionQuality: coConnectionQualities?.[ch.id],
      voiceRoom: coVoiceRooms?.[ch.id],
      handRaised: Boolean(ch.handRaised),
      isBrb: Boolean(ch.isBrb),
      isPrimary: false,
      isSelf: Boolean(isStoryteller && ch.id === youId),
    })),
  ];

  // Track most recently speaking Storyteller so small-screen collapsed mode stays focused on the active speaker.
  const currentSpeakerId = allStorytellers.find((st) => st.speaking)?.id || null;
  useEffect(() => {
    if (currentSpeakerId && currentSpeakerId !== lastSpeakingStId) {
      setLastSpeakingStId(currentSpeakerId);
    }
  }, [currentSpeakerId, lastSpeakingStId]);

  const showCollapsedCompact = Boolean(isCompactScreen && !inDrawer && hasCoHosts && !expandedCompact);
  const featuredStoryteller =
    allStorytellers.find((st) => st.speaking) ||
    allStorytellers.find((st) => st.id === lastSpeakingStId) ||
    allStorytellers[0];

  return (
    <div
      className="card"
      data-testid="storyteller-card"
      data-st-count={totalSTs}
      data-st-collapsed={showCollapsedCompact ? 'true' : 'false'}
      style={{
        width: inDrawer
          ? '100%'
          : showCollapsedCompact
          ? '176px'
          : isCompactMulti
          ? '264px'
          : hasCoHosts
          ? '284px'
          : '268px',
        padding: inDrawer
          ? '0.55rem 0.65rem'
          : showCollapsedCompact
          ? '0.46rem 0.56rem'
          : isCompactMulti
          ? '0.52rem 0.62rem'
          : '0.7rem 0.82rem',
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
        gap: showCollapsedCompact ? '0.35rem' : isCompactMulti ? '0.38rem' : '0.52rem',
        transition: 'border-color 0.25s ease, box-shadow 0.25s ease, width 0.2s ease',
      }}
    >
      {showCollapsedCompact && featuredStoryteller ? (
        <>
          {/* Compact Small-Screen Mode: shows active speaker, tap to expand all STs */}
          <button
            type="button"
            data-testid="st-expand-toggle"
            onClick={() => setExpandedCompact(true)}
            title={`Show all ${totalSTs} ${stTitlePlural}`}
            style={{
              background: 'transparent',
              border: 'none',
              padding: 0,
              textAlign: 'left',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.32rem',
              width: '100%',
              color: 'inherit',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.3rem', width: '100%' }}>
              <span
                className="display-title"
                style={{
                  fontSize: '0.58rem',
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  color: '#c49852',
                }}
              >
                {stTitlePlural} ({totalSTs})
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.12rem',
                  fontSize: '0.58rem',
                  color: '#d8ccb5',
                }}
              >
                All <ChevronDown size={11} />
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
              {renderAvatar({
                name: featuredStoryteller.name,
                avatarUrl: featuredStoryteller.avatarUrl,
                track: featuredStoryteller.track,
                speaking: featuredStoryteller.speaking,
                speakingPalette: featuredStoryteller.speakingPalette,
                voice: featuredStoryteller.voice,
                connected: featuredStoryteller.connected,
                connectionQuality: featuredStoryteller.connectionQuality,
                awayVoiceRoom: featuredStoryteller.voiceRoom,
                handRaised: featuredStoryteller.handRaised,
                isBrb: featuredStoryteller.isBrb,
                isSelf: featuredStoryteller.isSelf,
                isVacant: hostVacant && featuredStoryteller.isPrimary,
                hiddenOverride: Boolean(hiddenPortraitIds?.has(featuredStoryteller.id)),
                mirrored: featuredStoryteller.isSelf,
                size: 46,
              })}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  className="serif-body"
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: '#f2e6cf',
                    lineHeight: 1.15,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {featuredStoryteller.name}
                </div>
                {featuredStoryteller.pronouns && (
                  <div
                    data-testid="st-pronouns"
                    style={{
                      fontSize: '0.58rem',
                      fontStyle: 'italic',
                      color: '#cbb48a',
                      lineHeight: 1.08,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {featuredStoryteller.pronouns}
                  </div>
                )}
                <div
                  style={{
                    fontSize: '0.6rem',
                    height: '0.85rem',
                    lineHeight: '0.85rem',
                    color: featuredStoryteller.speaking
                      ? featuredStoryteller.speakingPalette.hex
                      : 'var(--text-muted)',
                    marginTop: '0.08rem',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {featuredStoryteller.speaking
                    ? 'Speaking'
                    : featuredStoryteller.connected === false && !featuredStoryteller.isSelf
                    ? 'Away'
                    : `Tap for all ${totalSTs}`}
                </div>
              </div>
            </div>
          </button>

          {!isStoryteller && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isSpectator ? '1fr' : '1fr 1fr',
                gap: '0.26rem',
                paddingTop: '0.22rem',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              {!isSpectator && (
                <button
                  type="button"
                  className={`btn btn-sm ${inCooldown || myActivePing ? 'btn-primary' : ''}`}
                  onClick={handlePingClick}
                  disabled={inCooldown}
                  style={{ padding: '0.22rem 0.28rem', fontSize: '0.66rem', opacity: inCooldown ? 0.85 : 1 }}
                >
                  {inCooldown || myActivePing ? <BellRing size={11} /> : <Bell size={11} />}
                  <span>{inCooldown ? 'Pinged' : myActivePing ? 'Pinged' : 'Ping'}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={onDmAllStorytellers || onDmStoryteller}
                style={{ padding: '0.22rem 0.28rem', fontSize: '0.66rem' }}
              >
                <MessageSquare size={11} />
                <span>Msg{broadcastDmCount > 0 ? ` (${broadcastDmCount})` : ''}</span>
              </button>
            </div>
          )}
        </>
      ) : hasCoHosts ? (
        <>
          {/* Multi-Storyteller Card (2 to 4 STs; shrinks portraits cleanly for 3-4 STs) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
            <div
              className="display-title"
              style={{
                fontSize: isCompactMulti ? '0.6rem' : '0.64rem',
                fontWeight: 700,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: '#c49852',
              }}
            >
              {stTitlePlural} ({totalSTs})
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              {isCompactScreen && !inDrawer && (
                <button
                  type="button"
                  className="btn btn-sm"
                  data-testid="st-collapse-toggle"
                  onClick={() => setExpandedCompact(false)}
                  title="Collapse to active speaker"
                  style={{ padding: '0.1rem 0.36rem', fontSize: '0.62rem' }}
                >
                  <ChevronUp size={11} /> Compact
                </button>
              )}
              {effectiveCoHosts.length === 1 && (canManageCoHost || allStorytellers[1]?.isSelf) && onRemoveCoHost && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onRemoveCoHost(effectiveCoHosts[0].id)}
                  title={
                    allStorytellers[1]?.isSelf
                      ? 'Step down to Spectator'
                      : `Remove ${effectiveCoHosts[0].name || stTitle} as ${stTitle}`
                  }
                  style={{
                    padding: '0.12rem 0.42rem',
                    fontSize: '0.64rem',
                    color: '#f2b8ad',
                  }}
                >
                  <UserMinus size={11} /> {allStorytellers[1]?.isSelf ? 'Step Down' : 'Remove'}
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: isCompactMulti ? '0.38rem 0.42rem' : '0.55rem',
              alignItems: 'start',
            }}
          >
            {allStorytellers.map((st) => {
              const canRemoveThis = Boolean(
                !st.isPrimary && (canManageCoHost || st.isSelf) && onRemoveCoHost && effectiveCoHosts.length > 1
              );
              const specificDmCount = dmCountsByStId?.[st.id] ?? 0;
              return (
                <div
                  key={st.id}
                  data-testid="storyteller-tile"
                  style={{
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: isCompactMulti ? '0.16rem' : '0.26rem',
                    paddingTop: '4px',
                    minWidth: 0,
                    textAlign: 'center',
                  }}
                >
                  {canRemoveThis && onRemoveCoHost && (
                    <button
                      type="button"
                      onClick={() => onRemoveCoHost(st.id)}
                      aria-label={st.isSelf ? 'Step down to Spectator' : `Remove ${st.name} as ${stTitle}`}
                      title={st.isSelf ? 'Step down to Spectator' : `Remove ${st.name} as ${stTitle}`}
                      style={{
                        position: 'absolute',
                        top: -2,
                        left: 2,
                        zIndex: 5,
                        width: 18,
                        height: 18,
                        borderRadius: '999px',
                        border: '1px solid rgba(224, 106, 96, 0.55)',
                        background: 'rgba(34, 18, 16, 0.92)',
                        color: '#f2b8ad',
                        display: 'grid',
                        placeItems: 'center',
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      <UserMinus size={9} />
                    </button>
                  )}

                  {renderAvatar({
                    id: st.id,
                    name: st.name,
                    avatarUrl: st.avatarUrl,
                    nameplateThemeId: st.nameplateTheme,
                    nameplateStyle: st.nameplateStyle,
                    track: st.track,
                    speaking: st.speaking,
                    speakingPalette: st.speakingPalette,
                    voice: st.voice,
                    connected: st.connected,
                    connectionQuality: st.connectionQuality,
                    awayVoiceRoom: st.voiceRoom,
                    handRaised: st.handRaised,
                    isBrb: st.isBrb,
                    isSelf: st.isSelf,
                    isVacant: hostVacant && st.isPrimary,
                    mirrored: st.isSelf,
                    size: multiPortraitSize,
                  })}

                  <div
                    className="serif-body"
                    style={{
                      fontSize: isCompactMulti ? '0.76rem' : '0.86rem',
                      fontWeight: 600,
                      color: '#f2e6cf',
                      lineHeight: 1.12,
                      width: '100%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={st.name}
                  >
                    {st.name}
                    {st.isSelf && (
                      <span style={{ color: '#d4aa5a', fontSize: '0.62rem', fontStyle: 'italic', marginLeft: '0.18rem' }}>
                        (you)
                      </span>
                    )}
                  </div>
                  {st.pronouns && !(hostVacant && st.isPrimary) && (
                    <div
                      data-testid="st-pronouns"
                      style={{
                        fontSize: isCompactMulti ? '0.58rem' : '0.64rem',
                        fontStyle: 'italic',
                        color: '#cbb48a',
                        lineHeight: 1.08,
                        width: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {st.pronouns}
                    </div>
                  )}

                  {/* Always reserve fixed height for the status line so speaking/away changes never shift the left column */}
                  <div
                    style={{
                      fontSize: isCompactMulti ? '0.58rem' : '0.63rem',
                      height: isCompactMulti ? '0.8rem' : '0.9rem',
                      lineHeight: isCompactMulti ? '0.8rem' : '0.9rem',
                      color: st.speaking ? st.speakingPalette.hex : 'var(--text-muted)',
                      visibility:
                        !isCompactMulti || st.speaking || (st.connected === false && !st.isSelf)
                          ? 'visible'
                          : 'hidden',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {st.speaking
                      ? 'Speaking'
                      : st.connected === false && !st.isSelf
                      ? 'away'
                      : stTitle}
                  </div>

                  {!isStoryteller && (
                    <button
                      type="button"
                      onClick={() =>
                        onDmSpecificStoryteller
                          ? onDmSpecificStoryteller(st.id)
                          : onDmStoryteller()
                      }
                      title={`Whisper ${st.name} privately (1-on-1)`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.2rem',
                        padding: isCompactMulti ? '0.06rem 0.34rem' : '0.1rem 0.38rem',
                        borderRadius: '999px',
                        border: '1px solid var(--border-subtle)',
                        background: 'rgba(212, 195, 160, 0.06)',
                        color: '#d8ccb5',
                        fontSize: isCompactMulti ? '0.58rem' : '0.62rem',
                        cursor: 'pointer',
                      }}
                    >
                      <MessageSquare size={9} />
                      <span>DM{specificDmCount > 0 ? ` (${specificDmCount})` : ''}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {!isStoryteller && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isSpectator ? '1fr' : '1fr 1fr',
                gap: '0.32rem',
                paddingTop: isCompactMulti ? '0.22rem' : '0.28rem',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              {!isSpectator && (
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
                    padding: isCompactMulti ? '0.24rem 0.35rem' : '0.3rem 0.42rem',
                    fontSize: isCompactMulti ? '0.68rem' : '0.73rem',
                    opacity: inCooldown ? 0.85 : 1,
                  }}
                >
                  {inCooldown || myActivePing ? <BellRing size={12} /> : <Bell size={12} />}
                  <span>{inCooldown ? 'Pinged!' : myActivePing ? 'Pinged' : 'Ping STs'}</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={onDmAllStorytellers || onDmStoryteller}
                title={`Broadcast a private message to all ${stTitlePlural}`}
                style={{
                  padding: isCompactMulti ? '0.24rem 0.35rem' : '0.3rem 0.42rem',
                  fontSize: isCompactMulti ? '0.68rem' : '0.73rem',
                }}
              >
                <MessageSquare size={12} />
                <span>Msg STs{broadcastDmCount > 0 ? ` (${broadcastDmCount})` : ''}</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          {/* Single Storyteller Card */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.62rem' }}>
            {renderAvatar({
              id: hostUserId,
              name: displayName,
              avatarUrl: hostAvatarUrl,
              nameplateThemeId: hostNameplateTheme,
              nameplateStyle: hostNameplateStyle,
              track: videoTrack,
              speaking: isSpeaking,
              speakingPalette: hostSpeakingPalette,
              voice: inVoice,
              connected: hostConnected,
              connectionQuality,
              awayVoiceRoom: hostVoiceRoom,
              handRaised: hostHandRaised,
              isBrb: hostIsBrb,
              isSelf: isPrimarySelf,
              isVacant: hostVacant,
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
              {!hostVacant && hostPronouns && (
                <div
                  data-testid="st-pronouns"
                  style={{
                    fontSize: '0.68rem',
                    fontStyle: 'italic',
                    color: '#cbb48a',
                    lineHeight: 1.15,
                    marginTop: '0.08rem',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {hostPronouns}
                </div>
              )}
            </div>
          </div>

          {!isStoryteller && (
            <div style={{ display: 'grid', gridTemplateColumns: isSpectator ? '1fr' : '1fr 1fr', gap: '0.38rem' }}>
              {!isSpectator && (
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
              )}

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

      {canClaimStoryteller && onClaimStoryteller && (
        <button
          type="button"
          data-testid="claim-storyteller-btn"
          className="btn btn-primary btn-sm"
          onClick={onClaimStoryteller}
          style={{
            width: '100%',
            justifyContent: 'center',
            gap: '0.35rem',
            padding: '0.36rem 0.55rem',
            fontSize: '0.75rem',
          }}
          title={
            hostVacant
              ? `Claim the open ${stTitle} seat and take over the Grimoire`
              : `${displayName} is disconnected. Claim the ${stTitle} seat to take over the Grimoire.`
          }
        >
          <Crown size={13} />
          <span>Claim {stTitle}</span>
        </button>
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
