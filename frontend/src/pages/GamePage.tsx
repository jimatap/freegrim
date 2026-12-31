import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Bell,
  BellRing,
  BookOpen,
  Check,
  ChevronDown,
  Coins,
  Copy,
  Crown,
  Dices,
  Eye,
  EyeOff,
  Feather,
  Gavel,
  Hand,
  Headphones,
  Hourglass,
  LayoutGrid,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Minus,
  Moon,
  Package,
  PhoneOff,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  ScrollText,
  Send,
  Shield,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
  Trophy,
  Unlock,
  UserMinus,
  UserPlus,
  Video,
  VideoOff,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { isBaseAvatarUrl, loadLocalBaseAvatarUrl, saveLocalBaseAvatarUrl } from '../baseAvatars';
import { AmbiencePopover } from '../components/AmbiencePopover';
import { formatKeyCode } from '../components/AuthModals';
import { GlobalAuthModal } from '../components/GlobalAuthModal';
import { BluffPickerModal } from '../components/BluffPickerModal';
import { ConfirmModal, type ConfirmConfig } from '../components/ConfirmModal';
import { useAppConfig } from '../config/appConfig';
import { CustomBagModal } from '../components/CustomBagModal';
import {
  FairCoinOverlay,
  FairCoinPickerModal,
  playFairLotSound,
} from '../components/FairCoinModal';
import {
  EndGameModal,
  NominationModal,
  SeatWandererModal,
  TableVisibilityModal,
} from '../components/game/StorytellerModals';
import { TableBanners } from '../components/game/TableBanners';
import {
  OpenGraveOverlay,
  TableTimerBanner,
  TableTimerPickerModal,
} from '../components/MythTableOverlays';
import { NightOrderModal } from '../components/NightOrderModal';
import { PlayerNoticeModal } from '../components/PlayerNoticeModal';
import { ModifiersPanel } from '../components/ModifiersPanel';
import { applyTokenArtStyle, getTokenArtStyle } from '../tokenArt';
import { getWhisperTrailStyle, saveWhisperTrailStyle, type WhisperTrailStyle } from '../whisperTrail';
import {
  loadLocalKeybinds,
  resolveKeybinds,
  saveLocalKeybinds,
  type KeybindsMap,
} from '../keybinds';
import { PLATFORM_MODIFIERS } from '../data/platformModifiers';
import { PLATFORM_WANDERERS } from '../data/platformWanderers';
import type { NewReminderInput } from '../components/ReminderTokenPicker';
import { RoleGuessModal } from '../components/RoleGuessModal';
import { RoleIcon, TEAM_COLORS, TEAM_LABELS } from '../components/RoleIcon';
import { RoleTooltip } from '../components/RoleTooltip';
import { InviteToRoomModal } from '../components/InviteToRoomModal';
import { RoomVideoGrid } from '../components/RoomVideoGrid';
import { ScriptLoaderModal } from '../components/ScriptLoaderModal';
import { SpectatorChatPanel } from '../components/SpectatorChatPanel';
import { StorytellerCard } from '../components/StorytellerCard';
import { StorytellerSeatModal } from '../components/StorytellerSeatModal';
import { TownCircle, type NominationPickState, type PlayerGuess } from '../components/TownCircle';
import {
  UserPreferencesModal,
  type UserPreferencesValues,
} from '../components/UserPreferencesModal';
import { VoicePanel } from '../components/VoicePanel';
import { VoteClock } from '../components/VoteClock';
import { makeStorytellerBroadcastKey, makeThreadKey, WhisperPanel } from '../components/WhisperPanel';
import { useGameSocket } from '../hooks/useGameSocket';
import {
  createPrivateRoomId,
  formatVoiceRoomLabel,
  useMediaRoom,
  type VoiceRoomId,
} from '../hooks/useMediaRoom';
import { useTableAmbience } from '../hooks/useTableAmbience';
import {
  playRoomInviteBell,
  playStorytellerPingChime,
  playVoteTickSound,
} from '../utils/tableSounds';
import {
  HEARTH_SHADOW_THEMES,
  getAllRolesForSlot,
  projectStateForSlot,
} from '../utils/hearthShadow';
import type {
  GameSlot,
  Player,
  PlayerNotice,
  PointerPreference,
  PointerStyle,
  ReminderToken,
  Role,
  Script,
  StorytellerPing,
  TableVisibility,
  TeamType,
  UserSession,
} from '../types/game';

interface Props {
  code: string;
  playerName: string;
  playerPronouns?: string;
  asHost: boolean;
  asSpectator?: boolean;
  coHostToken?: string;
  playerId?: string;
  user: UserSession | null;
  onUserChange: (u: UserSession | null) => void;
  onUpdateSession: (patch: { name?: string; pronouns?: string }) => void;
  onExit: () => void;
}

export const GamePage: React.FC<Props> = ({
  code,
  playerName,
  playerPronouns,
  asHost,
  asSpectator = false,
  coHostToken,
  playerId,
  user,
  onUserChange,
  onUpdateSession,
  onExit,
}) => {
  const { appName, voiceConfigured } = useAppConfig();
  const mediaLeaveRef = useRef<() => Promise<void>>(async () => {});
  const mediaSwitchRoomRef = useRef<(roomId: VoiceRoomId) => Promise<void>>(async () => {});
  const mediaJoinedRef = useRef(false);
  const [voiceIdlePrompt, setVoiceIdlePrompt] = useState<'warning' | 'disconnected' | null>(null);
  const voiceIdlePromptRef = useRef<'warning' | 'disconnected' | null>(null);
  voiceIdlePromptRef.current = voiceIdlePrompt;
  const {
    state,
    youId,
    isStoryteller,
    isSpectator,
    wsStatus,
    kickedReason,
    connectionError,
    authExpired,
    retryConnect,
    send,
  } = useGameSocket({
    code,
    playerName,
    playerPronouns: playerPronouns || '',
    asHost,
    asSpectator,
    coHostToken,
    playerId,
    onKicked: () => {
      void mediaLeaveRef.current();
    },
    onVoiceIdleWarning: () => {
      if (mediaJoinedRef.current) {
        setVoiceIdlePrompt('warning');
      }
    },
    onVoiceIdleExtended: () => {
      if (voiceIdlePromptRef.current === 'warning') {
        setVoiceIdlePrompt(null);
      }
    },
    onVoiceIdleDisconnect: () => {
      if (mediaJoinedRef.current || voiceIdlePromptRef.current === 'warning') {
        void mediaLeaveRef.current();
        setVoiceIdlePrompt('disconnected');
      }
    },
    onVoiceRoomRemoved: () => {
      setFollowedPlayerId(null);
      setVideoGridDismissed(false);
      if (mediaJoinedRef.current) {
        void mediaSwitchRoomRef.current('town-square');
      }
    },
  });
  const mySpectator = isSpectator
    ? state?.spectators?.find((sp) => sp.id === youId)
    : undefined;
  const spectatorCanSeeGrim = isSpectator && Boolean(mySpectator?.grimApproved);
  const spectatorHasSeenGrim =
    isSpectator && Boolean(mySpectator?.grimApproved || mySpectator?.grimSeen);
  const spectatorGrimRequested = isSpectator && Boolean(mySpectator?.grimRequested);
  const canSeeGrim = isStoryteller || spectatorCanSeeGrim;
  const pendingGrimRequests = isStoryteller
    ? (state?.spectators || []).filter((sp) => sp.grimRequested && !sp.grimApproved)
    : [];
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [showScriptLoader, setShowScriptLoader] = useState(false);
  const [showNightOrder, setShowNightOrder] = useState(false);
  const [showCustomBag, setShowCustomBag] = useState(false);
  const [showBluffPicker, setShowBluffPicker] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [prefsError, setPrefsError] = useState('');
  const [localPointerStyle, setLocalPointerStyle] = useState<PointerStyle>(() => {
    const saved = user?.nominationPointer || (localStorage.getItem('wt_nomination_pointer') as PointerStyle | null);
    return saved === 'axe' || saved === 'dagger' || saved === 'clock_hand' ? saved : 'clock_hand';
  });
  const [whisperTrailStyle, setWhisperTrailStyle] = useState<WhisperTrailStyle>(() => getWhisperTrailStyle());
  const [localPointerPreference, setLocalPointerPreference] = useState<PointerPreference>(() => {
    const saved =
      user?.pointerPreference || (localStorage.getItem('wt_pointer_preference') as PointerPreference | null);
    return saved === 'personal' ? 'personal' : 'storyteller';
  });
  const [localKeybinds, setLocalKeybinds] = useState<KeybindsMap>(() =>
    user && !user.isGuest
      ? resolveKeybinds(user.keybinds, user.pttKey)
      : loadLocalKeybinds(localStorage.getItem('wt_ptt_key') || undefined)
  );
  const [compactScriptDrawer, setCompactScriptDrawer] = useState<boolean>(() => {
    if (user && !user.isGuest) {
      return Boolean(user.compactScriptDrawer);
    }
    return localStorage.getItem('wt_compact_script_drawer') === '1';
  });

  useEffect(() => {
    if (user && !user.isGuest) {
      setCompactScriptDrawer(Boolean(user.compactScriptDrawer));
    }
  }, [user?.id, user?.isGuest, user?.compactScriptDrawer]);

  const handleToggleCompactScriptDrawer = (next: boolean) => {
    setCompactScriptDrawer(next);
    try {
      localStorage.setItem('wt_compact_script_drawer', next ? '1' : '0');
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
    if (user && !user.isGuest) {
      api
        .updateProfile({ compactScriptDrawer: next })
        .then((res) => onUserChange(res.user))
        .catch(() => {});
    }
  };
  const [videoGridDismissed, setVideoGridDismissed] = useState(false);
  const [followedPlayerId, setFollowedPlayerId] = useState<string | null>(null);
  const lastFollowSyncRef = useRef<{ playerId: string; roomId: string } | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showEndGameModal, setShowEndGameModal] = useState(false);
  const [showVisibilityModal, setShowVisibilityModal] = useState(false);
  const [showNominationModal, setShowNominationModal] = useState(false);
  const [nominationNominatorId, setNominationNominatorId] = useState('');
  const [nominationNomineeId, setNominationNomineeId] = useState('');
  const [nominationPick, setNominationPick] = useState<NominationPickState | null>(null);
  const [revealOnEnd, setRevealOnEnd] = useState(true);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmConfig | null>(null);
  const [leftPanelPinned, setLeftPanelPinned] = useState(false);
  const [leftPanelHovered, setLeftPanelHovered] = useState(false);
  const [leftPanelFocused, setLeftPanelFocused] = useState(false);
  const [rightPanelPinned, setRightPanelPinned] = useState(false);
  const [rightPanelHovered, setRightPanelHovered] = useState(false);
  const [rightPanelFocused, setRightPanelFocused] = useState(false);
  const [leftTab, setLeftTab] = useState<'role' | 'voice' | 'modifiers'>('role');
  const [sideTab, setSideTab] = useState<'sheet' | 'whispers' | 'spectators' | 'history'>(
    !asHost && asSpectator ? 'spectators' : 'sheet'
  );
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [unreadSpecCount, setUnreadSpecCount] = useState(0);
  const seenWhisperCountRef = useRef<number | null>(null);
  const seenSpecCountRef = useRef<number | null>(null);
  const [myPronounsDraft, setMyPronounsDraft] = useState(
    playerPronouns ?? localStorage.getItem('wt_pronouns') ?? ''
  );
  const [copied, setCopied] = useState(false);
  const [copiedCoHost, setCopiedCoHost] = useState(false);
  const [showSpectatorPromote, setShowSpectatorPromote] = useState(false);
  const [seatWandererTarget, setSeatWandererTarget] = useState<{ id: string; name: string } | null>(null);
  const [seatWandererRoleId, setSeatWandererRoleId] = useState<string>(PLATFORM_WANDERERS[0]?.id || '');
  const [seatWandererAlignment, setSeatWandererAlignment] = useState<'good' | 'evil'>('good');
  const [activeNotice, setActiveNotice] = useState<PlayerNotice | null>(null);
  const seenNoticeIdsRef = useRef<Set<string>>(new Set());
  const [promptResponseToasts, setPromptResponseToasts] = useState<
    Array<{
      id: string;
      playerName: string;
      promptLabel: string;
      answer: string;
      fading: boolean;
    }>
  >([]);
  const seenPromptResponseIdsRef = useRef<Set<string>>(new Set());
  const promptResponseInitRef = useRef(false);
  const promptResponseTimersRef = useRef<Map<string, number[]>>(new Map());
  const seenPingIdsRef = useRef<Set<string>>(new Set());
  const pingInitializedRef = useRef(false);
  const seenVoiceInviteIdsRef = useRef<Set<string>>(new Set());
  const voiceInviteInitializedRef = useRef(false);
  const seenVoiceJoinReqIdsRef = useRef<Set<string>>(new Set());
  const voiceJoinReqInitializedRef = useRef(false);
  const lastRecallAtRef = useRef<number>(0);
  const recallInitializedRef = useRef(false);
  const lastLotIdRef = useRef<string>('');
  const lotInitializedRef = useRef(false);
  const lastOpenGraveIdRef = useRef<string>('');
  const openGraveInitializedRef = useRef(false);
  const lastPhaseRef = useRef<'day' | 'night' | null>(null);
  const [showAmbience, setShowAmbience] = useState(false);
  const [openNavMenu, setOpenNavMenu] = useState<'table' | 'game' | null>(null);
  const navMenusRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openNavMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (navMenusRef.current && !navMenusRef.current.contains(e.target as Node)) {
        setOpenNavMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenNavMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openNavMenu]);
  const [townRecallBanner, setTownRecallBanner] = useState(false);
  const [showFairCoinPicker, setShowFairCoinPicker] = useState(false);
  const [showFairCoinOverlay, setShowFairCoinOverlay] = useState(false);
  const [timerPickerKind, setTimerPickerKind] = useState<'dusk' | 'recess' | 'debate' | null>(null);
  const [showOpenGraveOverlay, setShowOpenGraveOverlay] = useState(false);
  const ambience = useTableAmbience(Boolean(user?.hasPro));
  const [requestedWhisperKey, setRequestedWhisperKey] = useState<string | null>(null);
  const [requestedWhisperNonce, setRequestedWhisperNonce] = useState(0);
  const [neighborWhisperBubblesOpen, setNeighborWhisperBubblesOpen] = useState(false);
  const [guessTarget, setGuessTarget] = useState<Player | null>(null);
  const [showInviteToRoomModal, setShowInviteToRoomModal] = useState(false);
  const [reconnectAuthMode, setReconnectAuthMode] = useState<'login' | 'register' | null>(null);
  const [activeGameSlot, setActiveGameSlot] = useState<GameSlot>('hearth');
  const [scriptLoaderSlot, setScriptLoaderSlot] = useState<GameSlot>('hearth');
  const lastNominationAutoSwitchRef = useRef<string>('');
  const [playerGuesses, setPlayerGuesses] = useState<Record<string, PlayerGuess>>(() => {
    try {
      const raw = localStorage.getItem(`wt_guesses_${code.toUpperCase()}`);
      return raw ? (JSON.parse(raw) as Record<string, PlayerGuess>) : {};
    } catch {
      return {};
    }
  });
  const [shadowGuesses, setShadowGuesses] = useState<Record<string, PlayerGuess>>(() => {
    try {
      const raw = localStorage.getItem(`wt_guesses_${code.toUpperCase()}_shadow`);
      return raw ? (JSON.parse(raw) as Record<string, PlayerGuess>) : {};
    } catch {
      return {};
    }
  });
  const [playerReminders, setPlayerReminders] = useState<Record<string, ReminderToken[]>>(() => {
    try {
      const raw = localStorage.getItem(`wt_reminders_${code.toUpperCase()}`);
      return raw ? (JSON.parse(raw) as Record<string, ReminderToken[]>) : {};
    } catch {
      return {};
    }
  });
  const [shadowReminders, setShadowReminders] = useState<Record<string, ReminderToken[]>>(() => {
    try {
      const raw = localStorage.getItem(`wt_reminders_${code.toUpperCase()}_shadow`);
      return raw ? (JSON.parse(raw) as Record<string, ReminderToken[]>) : {};
    } catch {
      return {};
    }
  });

  // Automatically clear local player role guesses & private reminder tokens when the Storyteller clears the Grimoire.
  const grimResetCount = state?.grimResetCount ?? 0;
  useEffect(() => {
    if (!code || grimResetCount <= 0) return;
    const upper = code.toUpperCase();
    const seenKey = `wt_grim_reset_${upper}`;
    const lastSeen = Number(localStorage.getItem(seenKey) || '0');
    if (grimResetCount > lastSeen) {
      setPlayerGuesses({});
      setPlayerReminders({});
      setGuessTarget(null);
      try {
        localStorage.removeItem(`wt_guesses_${upper}`);
        localStorage.removeItem(`wt_reminders_${upper}`);
        localStorage.setItem(seenKey, String(grimResetCount));
      } catch {
        // ignore storage errors
      }
    }
  }, [code, grimResetCount]);

  const shadowGrimResetCount = state?.shadow?.grimResetCount ?? 0;
  useEffect(() => {
    if (!code || shadowGrimResetCount <= 0) return;
    const upper = code.toUpperCase();
    const seenKey = `wt_grim_reset_${upper}_shadow`;
    const lastSeen = Number(localStorage.getItem(seenKey) || '0');
    if (shadowGrimResetCount > lastSeen) {
      setShadowGuesses({});
      setShadowReminders({});
      setGuessTarget(null);
      try {
        localStorage.removeItem(`wt_guesses_${upper}_shadow`);
        localStorage.removeItem(`wt_reminders_${upper}_shadow`);
        localStorage.setItem(seenKey, String(shadowGrimResetCount));
      } catch {
        // ignore storage errors
      }
    }
  }, [code, shadowGrimResetCount]);

  // Reset active slot when Hearth & Shadow mode is turned off.
  useEffect(() => {
    if (!state?.hearthShadowMode && activeGameSlot !== 'hearth') {
      setActiveGameSlot('hearth');
    }
  }, [state?.hearthShadowMode, activeGameSlot]);

  // Auto-switch every viewer's board when a nomination starts in Hearth or Shadow.
  useEffect(() => {
    if (!state?.hearthShadowMode) {
      lastNominationAutoSwitchRef.current = '';
      return;
    }
    const nom = state.nomination;
    if (!nom || !nom.active) {
      lastNominationAutoSwitchRef.current = '';
      return;
    }
    const slot: GameSlot = nom.gameSlot === 'shadow' ? 'shadow' : 'hearth';
    const key = `${slot}:${nom.nominatorId}:${nom.nomineeId}`;
    if (lastNominationAutoSwitchRef.current !== key) {
      lastNominationAutoSwitchRef.current = key;
      setActiveGameSlot(slot);
    }
  }, [state?.hearthShadowMode, state?.nomination?.active, state?.nomination?.gameSlot, state?.nomination?.nominatorId, state?.nomination?.nomineeId]);

  // Tab shortcut to flip between Hearth and Shadow boards.
  useEffect(() => {
    if (!state?.hearthShadowMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (document.activeElement as HTMLElement | null)?.isContentEditable) {
        return;
      }
      e.preventDefault();
      setActiveGameSlot((prev) => (prev === 'hearth' ? 'shadow' : 'hearth'));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state?.hearthShadowMode]);

  const media = useMediaRoom({
    gameCode: code,
    identity: youId,
    name: playerName || 'Traveler',
    isSpectator,
    voiceConfigured: voiceConfigured !== false,
  });
  mediaLeaveRef.current = media.leave;
  mediaSwitchRoomRef.current = media.switchRoom;
  mediaJoinedRef.current = media.joined;

  // When a user transitions between Spectator and Seated/Storyteller while connected
  // to LiveKit, re-mint their token so Hidden / CanPublish permissions update live.
  const prevIsSpectatorForMediaRef = useRef<boolean>(isSpectator);
  useEffect(() => {
    const prev = prevIsSpectatorForMediaRef.current;
    prevIsSpectatorForMediaRef.current = isSpectator;
    if (prev !== isSpectator && media.joined && !media.connecting) {
      const targetRoom = isSpectator && !spectatorCanSeeGrim ? 'town-square' : media.activeRoom;
      void media.join(targetRoom);
    }
  }, [isSpectator, spectatorCanSeeGrim, media.joined, media.connecting, media.activeRoom, media.join]);

  useEffect(() => {
    setVideoGridDismissed(false);
    if (media.joined && voiceIdlePromptRef.current === 'disconnected') {
      setVoiceIdlePrompt(null);
    }
  }, [media.activeRoom, media.joined]);

  const prevVoicePhaseRef = useRef<'day' | 'night' | null>(null);
  useEffect(() => {
    const curPhase = state?.phase ?? null;
    const prevPhase = prevVoicePhaseRef.current;
    prevVoicePhaseRef.current = curPhase;
    if (prevPhase === 'day' && curPhase === 'night') {
      if (media.joined && media.activeRoom !== 'town-square' && !(isSpectator && canSeeGrim)) {
        setVideoGridDismissed(false);
        void media.switchRoom('town-square');
      }
    }
  }, [state?.phase, media.joined, media.activeRoom, media.switchRoom, isSpectator, canSeeGrim]);

  // Sync our active voice/video room to the table so everyone can see active whisper rooms.
  // Hidden spectators do not broadcast voice room presence.
  useEffect(() => {
    if (wsStatus !== 'connected') return;
    send({
      type: 'set_voice_room',
      roomId: media.joined && !isSpectator ? media.activeRoom : '',
    });
  }, [wsStatus, media.joined, media.activeRoom, isSpectator]);

  const inBreakoutRoom = media.joined && media.activeRoom !== 'town-square';
  const showVideoGrid = inBreakoutRoom && !videoGridDismissed;

  const followedPlayer = useMemo(() => {
    if (!isSpectator || !spectatorCanSeeGrim || !followedPlayerId || !state) return null;
    return state.players.find((p) => p.id === followedPlayerId && !p.isEmpty) ?? null;
  }, [isSpectator, spectatorCanSeeGrim, followedPlayerId, state]);

  const followedPlayerRoom =
    followedPlayer && state?.voicePresence?.[followedPlayer.id]
      ? (state.voicePresence[followedPlayer.id] as VoiceRoomId)
      : '';

  // Clear follow target if the viewer stops spectating, loses Grimoire access, or the seat vacates.
  useEffect(() => {
    if (!followedPlayerId) {
      lastFollowSyncRef.current = null;
      return;
    }
    if (!isSpectator || !spectatorCanSeeGrim) {
      setFollowedPlayerId(null);
      return;
    }
    if (state && !state.players.some((p) => p.id === followedPlayerId && !p.isEmpty)) {
      setFollowedPlayerId(null);
    }
  }, [isSpectator, spectatorCanSeeGrim, followedPlayerId, state]);

  // If a spectator loses Grimoire access while in a private voice room, return them to Town Square.
  useEffect(() => {
    if (!isSpectator || spectatorCanSeeGrim) return;
    if (media.joined && media.activeRoom !== 'town-square' && !media.connecting) {
      void media.switchRoom('town-square');
    }
  }, [isSpectator, spectatorCanSeeGrim, media.joined, media.activeRoom, media.connecting, media.switchRoom]);

  // Automatically follow the selected player into whichever voice/chat room they occupy.
  useEffect(() => {
    if (!isSpectator || !spectatorCanSeeGrim || !followedPlayerId || !followedPlayerRoom) return;
    if (media.connecting) return;
    if (media.joined && media.activeRoom === followedPlayerRoom) {
      lastFollowSyncRef.current = { playerId: followedPlayerId, roomId: followedPlayerRoom };
      return;
    }
    const last = lastFollowSyncRef.current;
    if (last && last.playerId === followedPlayerId && last.roomId === followedPlayerRoom) {
      return;
    }
    lastFollowSyncRef.current = { playerId: followedPlayerId, roomId: followedPlayerRoom };
    if (followedPlayerRoom !== 'town-square') {
      setVideoGridDismissed(false);
    }
    void (media.joined ? media.switchRoom(followedPlayerRoom) : media.join(followedPlayerRoom));
  }, [
    isSpectator,
    followedPlayerId,
    followedPlayerRoom,
    media.joined,
    media.activeRoom,
    media.connecting,
    media.join,
    media.switchRoom,
  ]);

  useEffect(() => {
    const me = state?.players.find((p) => p.id === youId);
    if (me && me.pronouns !== undefined) {
      setMyPronounsDraft(me.pronouns);
    }
  }, [youId, state?.players]);

  // Auto-open incoming private Storyteller night cards / Grimoire reveals for seated players.
  useEffect(() => {
    const list = state?.notices || [];
    if (list.length === 0) return;
    if (seenNoticeIdsRef.current.size === 0 && list.length > 0) {
      // Seed existing notices on first connect so refresh doesn't re-pop old cards;
      // only pop the latest if it arrived in the last 10 seconds.
      const now = Date.now();
      for (const n of list) {
        seenNoticeIdsRef.current.add(n.id);
      }
      const newest = list[list.length - 1];
      if (!isStoryteller && !isSpectator && newest.targetId === youId && now - newest.timestamp < 10_000) {
        setActiveNotice(newest);
      }
      return;
    }
    for (const n of list) {
      if (!seenNoticeIdsRef.current.has(n.id)) {
        seenNoticeIdsRef.current.add(n.id);
        if (!isStoryteller && !isSpectator && n.targetId === youId) {
          setActiveNotice(n);
        }
      }
    }
  }, [state?.notices, youId, isStoryteller, isSpectator]);

  // Keep currently open PlayerNoticeModal synced with updated state (e.g., after submitting a prompt response)
  useEffect(() => {
    if (!activeNotice || !state?.notices) return;
    const updated = state.notices.find((n) => n.id === activeNotice.id);
    if (updated && updated !== activeNotice) {
      setActiveNotice(updated);
    }
  }, [state?.notices, activeNotice]);

  const dismissPromptResponseToast = (id: string) => {
    const timers = promptResponseTimersRef.current.get(id);
    if (timers) {
      for (const t of timers) window.clearTimeout(t);
      promptResponseTimersRef.current.delete(id);
    }
    setPromptResponseToasts((prev) => prev.filter((item) => item.id !== id));
  };

  useEffect(() => {
    return () => {
      for (const timers of promptResponseTimersRef.current.values()) {
        for (const t of timers) window.clearTimeout(t);
      }
      promptResponseTimersRef.current.clear();
    };
  }, []);

  // Show a time-fading dismissible notification to the Storyteller when a player answers a prompt.
  useEffect(() => {
    if (!state) return;
    const responded = (state.notices || []).filter((n) => Boolean(n.response));
    if (!promptResponseInitRef.current) {
      for (const n of responded) {
        seenPromptResponseIdsRef.current.add(n.id);
      }
      promptResponseInitRef.current = true;
      return;
    }

    const playerNameById = new Map(state.players.map((p) => [p.id, p.name]));
    const roleNameById = new Map(state.script.roles.map((r) => [r.id, r.name]));
    let addedAny = false;

    for (const n of responded) {
      if (seenPromptResponseIdsRef.current.has(n.id)) continue;
      seenPromptResponseIdsRef.current.add(n.id);
      if (!isStoryteller || !n.response) continue;

      const respPlayers = (n.response.playerIds || [])
        .map((id) => playerNameById.get(id))
        .filter((name): name is string => Boolean(name));
      const respRoles = (n.response.roleIds || [])
        .map((id) => roleNameById.get(id))
        .filter((name): name is string => Boolean(name));
      const parts = [
        ...respPlayers,
        ...respRoles,
        ...(n.response.choice ? [n.response.choice] : []),
      ];
      const answer = parts.join(', ') || 'Response submitted';
      const promptLabel = (n.message || n.title || 'Night prompt').trim();

      addedAny = true;
      setPromptResponseToasts((prev) => [
        ...prev.filter((item) => item.id !== n.id).slice(-4),
        {
          id: n.id,
          playerName: n.targetName,
          promptLabel,
          answer,
          fading: false,
        },
      ]);

      const existingTimers = promptResponseTimersRef.current.get(n.id);
      if (existingTimers) {
        for (const t of existingTimers) window.clearTimeout(t);
      }
      const fadeTimer = window.setTimeout(() => {
        setPromptResponseToasts((prev) =>
          prev.map((item) => (item.id === n.id ? { ...item, fading: true } : item))
        );
      }, 8500);
      const removeTimer = window.setTimeout(() => {
        promptResponseTimersRef.current.delete(n.id);
        setPromptResponseToasts((prev) => prev.filter((item) => item.id !== n.id));
      }, 10000);
      promptResponseTimersRef.current.set(n.id, [fadeTimer, removeTimer]);
    }

    if (addedAny) {
      playStorytellerPingChime();
    }
  }, [state, state?.notices, isStoryteller]);

  // Play a subtle brass chime for the Storyteller whenever a new player ping arrives.
  useEffect(() => {
    const pings = state?.storytellerPings || [];
    if (!pingInitializedRef.current) {
      for (const p of pings) seenPingIdsRef.current.add(p.id);
      if (state) pingInitializedRef.current = true;
      return;
    }
    let hasNew = false;
    for (const p of pings) {
      if (!seenPingIdsRef.current.has(p.id)) {
        seenPingIdsRef.current.add(p.id);
        hasNew = true;
      }
    }
    if (hasNew && isStoryteller) {
      playStorytellerPingChime();
    }
  }, [state, state?.storytellerPings, isStoryteller]);

  // Play a subtle clock tick as the voting dial passes each seat (warmer chime when a vote is counted).
  const lastVoteSweepRef = useRef<{ nomineeId: string; countedSeats: number; voteCount: number }>({
    nomineeId: '',
    countedSeats: 0,
    voteCount: 0,
  });
  useEffect(() => {
    const nom = state?.nomination;
    if (!nom || !nom.active) {
      lastVoteSweepRef.current = { nomineeId: '', countedSeats: 0, voteCount: 0 };
      return;
    }
    const prev = lastVoteSweepRef.current;
    const countedSeats = nom.countedSeats || 0;
    if (prev.nomineeId === nom.nomineeId && countedSeats > prev.countedSeats) {
      playVoteTickSound(nom.voteCount > prev.voteCount);
    }
    lastVoteSweepRef.current = {
      nomineeId: nom.nomineeId,
      countedSeats,
      voteCount: nom.voteCount,
    };
  }, [state?.nomination?.nomineeId, state?.nomination?.active, state?.nomination?.countedSeats, state?.nomination?.voteCount]);

  const activeKeybinds: KeybindsMap =
    user && !user.isGuest
      ? resolveKeybinds(user.keybinds, user.pttKey || media.pttKey)
      : localKeybinds;

  // Global account-wide keyboard shortcuts for table, voice, drawers, and Storyteller controls.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (showPreferences) return; // Don't fire table shortcuts while rebinding keys in Preferences
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON' ||
          target.isContentEditable)
      ) {
        return;
      }

      const code = e.code;
      if (activeKeybinds.raiseHand && code === activeKeybinds.raiseHand) {
        if (isStoryteller || isSpectator || !youId) return;
        e.preventDefault();
        send({ type: 'toggle_hand' });
        return;
      }
      if (activeKeybinds.toggleCamera && code === activeKeybinds.toggleCamera) {
        if (!media.joined) return;
        e.preventDefault();
        void media.toggleCam();
        return;
      }
      if (activeKeybinds.leaveVoiceRoom && code === activeKeybinds.leaveVoiceRoom) {
        if (media.joined && media.activeRoom !== 'town-square') {
          e.preventDefault();
          void media.switchRoom('town-square');
        }
        return;
      }
      if (activeKeybinds.focusChat && code === activeKeybinds.focusChat) {
        e.preventDefault();
        setSideTab('whispers');
        setRightPanelPinned(true);
        const canWhisperNeighborsNow =
          !isStoryteller &&
          !isSpectator &&
          !(state?.phase === 'night' && state?.visibility && !state.visibility.allowNightWhispers);
        if (canWhisperNeighborsNow) {
          setNeighborWhisperBubblesOpen(true);
        }
        window.setTimeout(() => {
          const input = document.querySelector<HTMLInputElement>(
            'aside input[placeholder*="Message"], aside input[placeholder*="Whisper"]'
          );
          input?.focus();
        }, 60);
        return;
      }
      if (activeKeybinds.toggleScript && code === activeKeybinds.toggleScript) {
        e.preventDefault();
        if (rightPanelPinned && sideTab === 'sheet') {
          setRightPanelPinned(false);
        } else {
          setSideTab('sheet');
          setRightPanelPinned(true);
        }
        return;
      }
      if (activeKeybinds.toggleNightOrder && code === activeKeybinds.toggleNightOrder) {
        if (!canSeeGrim && state?.visibility && !state.visibility.showNightOrder) {
          return;
        }
        e.preventDefault();
        setShowNightOrder((v) => !v);
        return;
      }
      if (activeKeybinds.toggleVoteHistory && code === activeKeybinds.toggleVoteHistory) {
        if (!canSeeGrim && state?.visibility && !state.visibility.showVoteHistory) {
          return;
        }
        e.preventDefault();
        if (rightPanelPinned && sideTab === 'history') {
          setRightPanelPinned(false);
        } else {
          setSideTab('history');
          setRightPanelPinned(true);
        }
        return;
      }
      if (activeKeybinds.openPreferences && code === activeKeybinds.openPreferences) {
        e.preventDefault();
        setShowPreferences((v) => !v);
        return;
      }
      if (activeKeybinds.toggleFullscreen && code === activeKeybinds.toggleFullscreen) {
        e.preventDefault();
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        } else {
          void document.documentElement.requestFullscreen?.().catch(() => {});
        }
        return;
      }

      if (!isStoryteller || !state) return;

      if (activeKeybinds.toggleNightPhase && code === activeKeybinds.toggleNightPhase) {
        e.preventDefault();
        send({ type: 'set_phase', phase: state.phase === 'day' ? 'night' : 'day' });
        return;
      }
      if (activeKeybinds.callToTown && code === activeKeybinds.callToTown) {
        e.preventDefault();
        send({ type: 'recall_to_town' });
        return;
      }
      if (activeKeybinds.revealGrimoire && code === activeKeybinds.revealGrimoire) {
        e.preventDefault();
        if (!state.grimRevealed) {
          setConfirmDialog({
            title: 'Reveal All Roles?',
            message:
              'This will reveal all player roles to everyone at the table. Storyteller reminder tokens and notes stay private.',
            confirmLabel: 'Reveal Roles',
            tone: 'primary',
            onConfirm: () => send({ type: 'set_grim_revealed', reveal: true }),
          });
        } else {
          send({ type: 'set_grim_revealed', reveal: false });
        }
        return;
      }
      if (activeKeybinds.openScriptLoader && code === activeKeybinds.openScriptLoader) {
        e.preventDefault();
        setShowScriptLoader((v) => !v);
        return;
      }
      if (activeKeybinds.openCustomBag && code === activeKeybinds.openCustomBag) {
        if (state.players.length > 0) {
          e.preventDefault();
          setShowCustomBag((v) => !v);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeKeybinds,
    isStoryteller,
    isSpectator,
    youId,
    showPreferences,
    media,
    rightPanelPinned,
    sideTab,
    state,
  ]);

  // Play a resonant bell chime when another player invites you to join a voice/video room.
  useEffect(() => {
    const invites = state?.voiceInvites || [];
    if (!voiceInviteInitializedRef.current) {
      if (!state) return;
      voiceInviteInitializedRef.current = true;
      const now = Date.now();
      for (const inv of invites) {
        seenVoiceInviteIdsRef.current.add(inv.id);
      }
      const fresh = invites.find(
        (inv) => inv.targetId === youId && now - inv.timestamp < 15_000
      );
      if (fresh) {
        playRoomInviteBell();
      }
      return;
    }
    let hasNew = false;
    for (const inv of invites) {
      if (!seenVoiceInviteIdsRef.current.has(inv.id)) {
        seenVoiceInviteIdsRef.current.add(inv.id);
        if (inv.targetId === youId) {
          hasNew = true;
        }
      }
    }
    if (hasNew) {
      playRoomInviteBell();
    }
  }, [state, state?.voiceInvites, youId]);

  // Play a chime when another player knocks to join your active private whisper room.
  useEffect(() => {
    const reqs = state?.voiceJoinRequests || [];
    if (!voiceJoinReqInitializedRef.current) {
      if (!state) return;
      voiceJoinReqInitializedRef.current = true;
      for (const req of reqs) {
        seenVoiceJoinReqIdsRef.current.add(req.id);
      }
      return;
    }
    let hasNew = false;
    for (const req of reqs) {
      if (!seenVoiceJoinReqIdsRef.current.has(req.id)) {
        seenVoiceJoinReqIdsRef.current.add(req.id);
        if (
          req.requesterId !== youId &&
          media.joined &&
          media.activeRoom === req.roomId
        ) {
          hasNew = true;
        }
      }
    }
    if (hasNew) {
      playRoomInviteBell();
    }
  }, [state, state?.voiceJoinRequests, youId, media.joined, media.activeRoom]);

  // Toll the clocktower bell & show a banner when the Storyteller calls everyone back to Town Square.
  useEffect(() => {
    const recallAt = state?.townRecallAt || 0;
    if (!recallInitializedRef.current) {
      if (!state) return;
      recallInitializedRef.current = true;
      lastRecallAtRef.current = recallAt;
      if (recallAt > 0 && Date.now() - recallAt < 10_000) {
        ambience.playClocktowerChime();
        setTownRecallBanner(true);
      }
      return;
    }
    if (recallAt > lastRecallAtRef.current) {
      lastRecallAtRef.current = recallAt;
      ambience.playClocktowerChime();
      setTownRecallBanner(true);
    }
  }, [state?.townRecallAt, state, ambience.playClocktowerChime]);

  useEffect(() => {
    if (!townRecallBanner) return;
    const timer = window.setTimeout(() => setTownRecallBanner(false), 9000);
    return () => window.clearTimeout(timer);
  }, [townRecallBanner, state?.townRecallAt]);

  // Show the animated Fair Coin overlay to everyone whenever a new lot is cast.
  useEffect(() => {
    if (!state) return;
    const lot = state.lastLot;
    if (!lotInitializedRef.current) {
      lotInitializedRef.current = true;
      lastLotIdRef.current = lot?.id || '';
      if (lot && Date.now() - lot.timestamp < 15_000) {
        playFairLotSound(lot.kind);
        setShowFairCoinOverlay(true);
      }
      return;
    }
    if (!lot) {
      lastLotIdRef.current = '';
      setShowFairCoinOverlay(false);
      return;
    }
    if (lot.id !== lastLotIdRef.current) {
      lastLotIdRef.current = lot.id;
      playFairLotSound(lot.kind);
      setShowFairCoinOverlay(true);
    }
  }, [state, state?.lastLot]);

  // Show the Open Grave reveal modal to everyone when a day execution reveals a role.
  useEffect(() => {
    if (!state) return;
    const rev = state.openGraveReveal;
    if (!openGraveInitializedRef.current) {
      openGraveInitializedRef.current = true;
      lastOpenGraveIdRef.current = rev?.id || '';
      if (rev && Date.now() - rev.timestamp < 15_000) {
        setShowOpenGraveOverlay(true);
      }
      return;
    }
    if (!rev) {
      lastOpenGraveIdRef.current = '';
      setShowOpenGraveOverlay(false);
      return;
    }
    if (rev.id !== lastOpenGraveIdRef.current) {
      lastOpenGraveIdRef.current = rev.id;
      ambience.playClocktowerChime(0.55);
      setShowOpenGraveOverlay(true);
    }
  }, [state, state?.openGraveReveal, ambience.playClocktowerChime]);

  // Optional supporter Dusk/Dawn clocktower chime on phase transitions.
  useEffect(() => {
    const phase = state?.phase;
    if (!phase) return;
    if (lastPhaseRef.current === null) {
      lastPhaseRef.current = phase;
      return;
    }
    if (lastPhaseRef.current !== phase) {
      lastPhaseRef.current = phase;
      if (user?.hasPro && ambience.settings.phaseChimeEnabled) {
        ambience.playClocktowerChime(0.65);
      }
    }
  }, [state?.phase, user?.hasPro, ambience.settings.phaseChimeEnabled, ambience.playClocktowerChime]);

  const copyInviteLink = async () => {
    const inviteUrl = `${window.location.origin}/game/${encodeURIComponent(code)}`;
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const copyCoHostLink = async () => {
    if (!state?.coHostInviteToken) return;
    const inviteUrl = `${window.location.origin}/game/${encodeURIComponent(code)}?cost=${encodeURIComponent(state.coHostInviteToken)}`;
    await navigator.clipboard.writeText(inviteUrl);
    setCopiedCoHost(true);
    setTimeout(() => setCopiedCoHost(false), 2000);
  };

  useEffect(() => {
    if (!canSeeGrim && state?.visibility && !state.visibility.showNightOrder && showNightOrder) {
      setShowNightOrder(false);
    }
  }, [canSeeGrim, state?.visibility, showNightOrder]);

  useEffect(() => {
    if (!nominationPick) return;
    if (!isStoryteller) {
      setNominationPick(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNominationPick(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nominationPick, isStoryteller]);

  useEffect(() => {
    if (!neighborWhisperBubblesOpen) return;
    const nightBlocked =
      !isStoryteller &&
      !isSpectator &&
      state?.phase === 'night' &&
      state?.visibility &&
      !state.visibility.allowNightWhispers;
    if (isStoryteller || isSpectator || nightBlocked || sideTab !== 'whispers' || !rightPanelPinned) {
      setNeighborWhisperBubblesOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNeighborWhisperBubblesOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [neighborWhisperBubblesOpen, isStoryteller, isSpectator, state?.phase, state?.visibility, sideTab, rightPanelPinned]);

  const whisperNeighborIds = useMemo(() => {
    const ids = new Set<string>();
    if (!neighborWhisperBubblesOpen || isStoryteller || isSpectator || !state || !youId) {
      return ids;
    }
    const players = state.players;
    const n = players.length;
    if (n < 2) return ids;
    const idx = players.findIndex((p) => p.id === youId);
    if (idx === -1) return ids;
    const left = players[(idx + 1) % n];
    const right = players[(idx - 1 + n) % n];
    if (left && !left.isEmpty && left.id !== youId) ids.add(left.id);
    if (right && !right.isEmpty && right.id !== youId) ids.add(right.id);
    return ids;
  }, [neighborWhisperBubblesOpen, isStoryteller, isSpectator, state, youId]);

  const handleWhisperNeighbor = (neighbor: Player) => {
    if (!youId || neighbor.isEmpty || neighbor.id === youId) return;
    setRequestedWhisperKey(makeThreadKey(youId, neighbor.id));
    setRequestedWhisperNonce((n) => n + 1);
    setSideTab('whispers');
    setRightPanelPinned(true);
    setNeighborWhisperBubblesOpen(false);
  };

  const handleWhisperPlayer = (target: Player) => {
    if (!youId || target.isEmpty || target.id === youId) return;
    setRequestedWhisperKey(makeThreadKey(youId, target.id));
    setRequestedWhisperNonce((n) => n + 1);
    setSideTab('whispers');
    setRightPanelPinned(true);
    setSelectedPlayerId(null);
  };

  useEffect(() => {
    const whispers = state?.whispers ?? [];
    const viewingChat = (rightPanelPinned || rightPanelHovered || rightPanelFocused) && sideTab === 'whispers';
    if (seenWhisperCountRef.current === null) {
      if (state) {
        seenWhisperCountRef.current = whispers.length;
      }
      return;
    }
    if (viewingChat) {
      seenWhisperCountRef.current = whispers.length;
      if (unreadChatCount !== 0) setUnreadChatCount(0);
      return;
    }
    if (whispers.length > seenWhisperCountRef.current) {
      const added = whispers.slice(seenWhisperCountRef.current);
      const fromOthers = added.filter((w) => w.senderId !== youId).length;
      seenWhisperCountRef.current = whispers.length;
      if (fromOthers > 0) {
        setUnreadChatCount((prev) => prev + fromOthers);
      }
    } else if (whispers.length < seenWhisperCountRef.current) {
      seenWhisperCountRef.current = whispers.length;
    }
  }, [state, youId, rightPanelPinned, rightPanelHovered, rightPanelFocused, sideTab, unreadChatCount]);

  useEffect(() => {
    const specMsgs = state?.spectatorChat ?? [];
    const viewingSpec = (rightPanelPinned || rightPanelHovered || rightPanelFocused) && sideTab === 'spectators';
    if (seenSpecCountRef.current === null) {
      if (state) {
        seenSpecCountRef.current = specMsgs.length;
      }
      return;
    }
    if (viewingSpec) {
      seenSpecCountRef.current = specMsgs.length;
      if (unreadSpecCount !== 0) setUnreadSpecCount(0);
      return;
    }
    if (specMsgs.length > seenSpecCountRef.current) {
      const added = specMsgs.slice(seenSpecCountRef.current);
      const fromOthers = added.filter((m) => m.senderId !== youId).length;
      seenSpecCountRef.current = specMsgs.length;
      if (fromOthers > 0) {
        setUnreadSpecCount((prev) => prev + fromOthers);
      }
    } else if (specMsgs.length < seenSpecCountRef.current) {
      seenSpecCountRef.current = specMsgs.length;
    }
  }, [state, youId, rightPanelPinned, rightPanelHovered, rightPanelFocused, sideTab, unreadSpecCount]);

  if (kickedReason) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
        }}
      >
        <div
          className="card card-enter"
          style={{
            maxWidth: '420px',
            width: '100%',
            padding: '1.5rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.9rem',
            borderColor: 'var(--border-wax)',
          }}
        >
          <h2 className="display-title" style={{ margin: 0, fontSize: '1.3rem', color: '#f2e6cf' }}>
            Removed from Table {code}
          </h2>
          <p className="serif-body" style={{ margin: 0, fontSize: '0.98rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {kickedReason}
          </p>
          <div>
            <button className="btn btn-primary" onClick={onExit}>
              <ArrowLeft size={14} /> Return to Lobby
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.85rem',
          color: 'var(--text-secondary)',
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: '420px', lineHeight: 1.45 }}>
          {connectionError ? (
            connectionError
          ) : wsStatus === 'disconnected' ? (
            <>
              Could not reconnect to table <strong>{code}</strong>.
            </>
          ) : (
            <>
              Connecting to {appName} room <strong>{code}</strong>…
            </>
          )}
        </div>
        {(wsStatus === 'disconnected' || connectionError) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            {authExpired && (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setReconnectAuthMode('login')}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onUserChange(null);
                    retryConnect();
                  }}
                >
                  Continue as Guest
                </button>
              </>
            )}
            <button className="btn btn-sm" onClick={onExit}>
              <ArrowLeft size={14} /> Return to Lobby
            </button>
          </div>
        )}
        <GlobalAuthModal
          mode={reconnectAuthMode}
          onModeChange={setReconnectAuthMode}
          onSignedIn={(signedInUser) => {
            onUserChange(signedInUser);
            setReconnectAuthMode(null);
            retryConnect();
          }}
        />
      </div>
    );
  }

  const hearthShadowMode = Boolean(state.hearthShadowMode && state.shadow);
  const effectiveSlot: GameSlot = hearthShadowMode ? activeGameSlot : 'hearth';
  const otherSlot: GameSlot = effectiveSlot === 'hearth' ? 'shadow' : 'hearth';
  const activeState = projectStateForSlot(state, effectiveSlot);
  const companionState = hearthShadowMode ? projectStateForSlot(state, otherSlot) : undefined;
  const activeSlotTheme = HEARTH_SHADOW_THEMES[effectiveSlot];
  const activePlayerGuesses = effectiveSlot === 'shadow' ? shadowGuesses : playerGuesses;
  const activePlayerReminders = effectiveSlot === 'shadow' ? shadowReminders : playerReminders;

  const you = activeState.players.find((p) => p.id === youId);
  const hearthYou = state.players.find((p) => p.id === youId);
  const shadowStateProjected = hearthShadowMode ? projectStateForSlot(state, 'shadow') : null;
  const shadowYou = shadowStateProjected?.players.find((p) => p.id === youId);
  const selectedPlayer = activeState.players.find((p) => p.id === selectedPlayerId) || null;
  const stTitle = activeState.script.storytellerTitle?.trim() || state.script.storytellerTitle?.trim() || 'Storyteller';
  const availableWanderersById = new Map<string, Role>();
  for (const r of activeState.script.roles) {
    if (r.team === 'wanderer') availableWanderersById.set(r.id, r);
  }
  for (const r of activeState.customWanderers || []) {
    if (!availableWanderersById.has(r.id)) availableWanderersById.set(r.id, r);
  }
  for (const r of PLATFORM_WANDERERS) {
    if (!availableWanderersById.has(r.id)) availableWanderersById.set(r.id, r);
  }
  const availableWanderers = Array.from(availableWanderersById.values());
  const allTableRoles = getAllRolesForSlot(state, effectiveSlot, PLATFORM_WANDERERS);
  const roleMap = new Map<string, Role>(allTableRoles.map((r) => [r.id, r]));
  const hearthRoleMap = new Map<string, Role>(
    getAllRolesForSlot(state, 'hearth', PLATFORM_WANDERERS).map((r) => [r.id, r])
  );
  const shadowRoleMap = new Map<string, Role>(
    (hearthShadowMode ? getAllRolesForSlot(state, 'shadow', PLATFORM_WANDERERS) : []).map((r) => [r.id, r])
  );
  const yourRole = you?.roleId ? roleMap.get(you.roleId) : undefined;
  const yourHearthRole = hearthYou?.roleId ? hearthRoleMap.get(hearthYou.roleId) : undefined;
  const yourShadowRole = shadowYou?.roleId ? shadowRoleMap.get(shadowYou.roleId) : undefined;

  const groupedRoles = (['citizen', 'stranger', 'accomplice', 'fiend', 'wanderer', 'myth'] as TeamType[])
    .map((team) => ({
      team,
      roles: activeState.script.roles.filter((r) => r.team === team),
    }))
    .filter((g) => g.roles.length > 0);
  const activeMythIds = new Set([
    ...(state.activeMyths || []),
    ...(effectiveSlot === 'shadow' ? state.shadow?.activeMyths || [] : []),
  ]);
  const mythLookup = new Map<string, Role>();
  for (const r of PLATFORM_MODIFIERS) {
    mythLookup.set(r.id, r);
  }
  for (const r of state.customMyths || []) {
    mythLookup.set(r.id, r);
  }
  for (const r of state.script.roles) {
    if (r.team === 'myth') {
      mythLookup.set(r.id, r);
    }
  }
  for (const r of state.shadow?.script?.roles || []) {
    if (r.team === 'myth' && !mythLookup.has(r.id)) {
      mythLookup.set(r.id, r);
    }
  }
  const activeMythRoles = Array.from(activeMythIds)
    .map((id) => mythLookup.get(id))
    .filter((r): r is Role => !!r);
  const handleToggleMyth = (role: Role, isScriptMyth: boolean) => {
    if (isScriptMyth) {
      send({ type: 'toggle_myth', roleId: role.id, gameSlot: effectiveSlot });
    } else {
      send({ type: 'toggle_myth', roleId: role.id, role });
    }
  };
  const inPlayRoleIds = new Set(
    activeState.players.map((p) => p.roleId).filter((id): id is string => !!id)
  );

  const tableVisibility: TableVisibility = {
    showVoteHistory: state.visibility?.showVoteHistory ?? false,
    showVoterNames: state.visibility?.showVoterNames ?? true,
    hideNightDeathsUntilDawn: state.visibility?.hideNightDeathsUntilDawn ?? true,
    showNightOrder: state.visibility?.showNightOrder ?? true,
    allowNightWhispers: state.visibility?.allowNightWhispers ?? true,
    blockSpoiledSeatClaim: state.visibility?.blockSpoiledSeatClaim ?? true,
  };
  const updateTableVisibility = (patch: Partial<TableVisibility>) => {
    const next: TableVisibility = { ...tableVisibility, ...patch };
    send({
      type: 'set_visibility',
      visibility: next,
    });
    if (user && !user.isGuest) {
      api
        .updateProfile({ tableVisibility: next })
        .then((res) => onUserChange(res.user))
        .catch(() => {});
    }
  };
  const visibilityRestrictedCount = [
    !tableVisibility.showVoteHistory,
    tableVisibility.showVoteHistory && !tableVisibility.showVoterNames,
    !tableVisibility.hideNightDeathsUntilDawn,
    !tableVisibility.showNightOrder,
    !tableVisibility.allowNightWhispers,
  ].filter(Boolean).length;

  const leftPanelOpen = leftPanelPinned || leftPanelHovered || leftPanelFocused;
  const rightPanelOpen = rightPanelPinned || rightPanelHovered || rightPanelFocused;

  const handleSelectPlayer = (p: Player) => {
    setNeighborWhisperBubblesOpen(false);
    if (isStoryteller && nominationPick) {
      if (p.isEmpty) return;
      if (nominationPick.anchorRole === 'nominator') {
        send({ type: 'start_nomination', nominatorId: nominationPick.anchorId, nomineeId: p.id, gameSlot: effectiveSlot });
      } else {
        send({ type: 'start_nomination', nominatorId: p.id, nomineeId: nominationPick.anchorId, gameSlot: effectiveSlot });
      }
      setNominationPick(null);
      return;
    }
    setSelectedPlayerId(p.id);
    if (isStoryteller) {
      return;
    } else if (p.isEmpty) {
      if (isSpectator && spectatorHasSeenGrim && tableVisibility.blockSpoiledSeatClaim) {
        setConfirmDialog({
          title: 'Grimoire Already Viewed',
          message:
            'You have already seen the Grimoire for this game, so claiming a seat is blocked until the Storyteller clears the Grimoire for the next game.',
          confirmLabel: 'Got It',
          tone: 'primary',
          onConfirm: () => {
            setSelectedPlayerId(null);
          },
        });
        return;
      }
      const needsSTApproval = !isSpectator && Boolean(state.rolesDealt);
      setConfirmDialog({
        title: isSpectator
          ? `Claim Seat ${p.seat + 1}?`
          : needsSTApproval
            ? `Request Move to Seat ${p.seat + 1}?`
            : `Move to Seat ${p.seat + 1}?`,
        message: isSpectator
          ? `Take Seat ${p.seat + 1} and join the circle as a seated player? You will inherit any role, death state, or reminders currently on this seat.`
          : needsSTApproval
            ? `Tokens have been dealt, so moving to Seat ${p.seat + 1} requires Storyteller approval. Your current seat will stay open once approved.`
            : `Claim Seat ${p.seat + 1}? Your current seat will stay open in the circle for another player to claim.`,
        confirmLabel: needsSTApproval ? 'Request Move' : 'Claim Seat',
        tone: 'primary',
        onConfirm: () => {
          send({ type: 'claim_seat', targetId: p.id });
          setSelectedPlayerId(null);
        },
      });
    } else if (isSpectator) {
      if (spectatorCanSeeGrim) {
        setFollowedPlayerId((prev) => (prev === p.id ? null : p.id));
      }
    } else {
      setGuessTarget(p);
    }
  };

  const handleSaveGuess = (targetId: string, guess: PlayerGuess | null) => {
    const isShadow = effectiveSlot === 'shadow';
    const setter = isShadow ? setShadowGuesses : setPlayerGuesses;
    const key = isShadow ? `wt_guesses_${code.toUpperCase()}_shadow` : `wt_guesses_${code.toUpperCase()}`;
    setter((prev) => {
      const next = { ...prev };
      if (guess) next[targetId] = guess;
      else delete next[targetId];
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  };

  const handleAddPlayerReminder = (targetId: string, input: NewReminderInput) => {
    const isShadow = effectiveSlot === 'shadow';
    const setter = isShadow ? setShadowReminders : setPlayerReminders;
    const key = isShadow ? `wt_reminders_${code.toUpperCase()}_shadow` : `wt_reminders_${code.toUpperCase()}`;
    setter((prev) => {
      const existing = prev[targetId] || [];
      const token: ReminderToken = {
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        label: input.label,
        color: input.color,
        iconKey: input.iconKey,
        roleId: input.roleId,
        isCustom: input.isCustom,
      };
      const next = { ...prev, [targetId]: [...existing, token] };
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  };

  const handleRemovePlayerReminder = (targetId: string, reminderId: string) => {
    const isShadow = effectiveSlot === 'shadow';
    const setter = isShadow ? setShadowReminders : setPlayerReminders;
    const key = isShadow ? `wt_reminders_${code.toUpperCase()}_shadow` : `wt_reminders_${code.toUpperCase()}`;
    setter((prev) => {
      const existing = prev[targetId] || [];
      const filtered = existing.filter((r) => r.id !== reminderId);
      const next = { ...prev };
      if (filtered.length > 0) next[targetId] = filtered;
      else delete next[targetId];
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  };

  const handleScriptChange = (script: Script) => {
    send({ type: 'set_script', script, gameSlot: scriptLoaderSlot });
  };

  const handleToggleHearthShadow = (enabled: boolean) => {
    if (enabled) {
      send({ type: 'set_hearth_shadow_mode', enabled: true });
      return;
    }
    if (state.nomination?.active && state.nomination.gameSlot === 'shadow') {
      return;
    }
    setShowVisibilityModal(false);
    setConfirmDialog({
      title: 'Turn Off Hearth & Shadow Mode?',
      message:
        'This will end and clear the Shadow game (its roles, reminder tokens, bluffs, vote history, and night cards). Your Hearth game will stay completely intact.',
      confirmLabel: 'End & Clear Shadow',
      tone: 'danger',
      onConfirm: () => {
        send({ type: 'set_hearth_shadow_mode', enabled: false });
        setActiveGameSlot('hearth');
      },
    });
  };

  const handleSavePreferences = async (values: UserPreferencesValues) => {
    setPrefsError('');
    setPrefsBusy(true);
    try {
      const cleanedName = values.displayName.trim();
      const cleanedPronouns = values.pronouns.trim();
      const cleanedPttKey = values.pttKey && values.pttKey !== 'Space' ? values.pttKey : 'KeyV';

      if (user && !user.isGuest) {
        const res = await api.updateProfile({
          displayName: cleanedName,
          pronouns: cleanedPronouns,
          pttKey: cleanedPttKey,
          nominationPointer: values.nominationPointer,
          pointerPreference: values.pointerPreference,
          tableTheme: user.hasPro ? values.tableTheme : undefined,
          tokenArtStyle: values.tokenArtStyle,
          avatarUrl:
            user.hasPro || isBaseAvatarUrl(values.avatarUrl) || values.avatarUrl === ''
              ? values.avatarUrl
              : undefined,
          waxSealColor: user.hasPro ? values.waxSealColor : undefined,
          speakingColor: user.hasPro ? values.speakingColor : undefined,
          nameplateTheme: values.nameplateTheme,
          nameplateStyle: values.nameplateStyle,
          keybinds: values.keybinds,
        });
        onUserChange(res.user);
      }

      localStorage.setItem('wt_pronouns', cleanedPronouns);
      localStorage.setItem('wt_nameplate_theme', values.nameplateTheme);
      localStorage.setItem('wt_nameplate_style', values.nameplateStyle);
      localStorage.setItem('wt_nomination_pointer', values.nominationPointer);
      localStorage.setItem('wt_pointer_preference', values.pointerPreference);
      saveLocalBaseAvatarUrl(values.avatarUrl);
      applyTokenArtStyle(values.tokenArtStyle);
      if (values.whisperTrailStyle) {
        saveWhisperTrailStyle(values.whisperTrailStyle);
        setWhisperTrailStyle(values.whisperTrailStyle);
      }
      saveLocalKeybinds(values.keybinds);
      setLocalPointerStyle(values.nominationPointer);
      setLocalPointerPreference(values.pointerPreference);
      setLocalKeybinds(values.keybinds);
      media.setPttKey(cleanedPttKey);
      setMyPronounsDraft(cleanedPronouns);
      onUpdateSession({ name: cleanedName, pronouns: cleanedPronouns });

      // Apply immediately to the active game room over WebSocket as well
      // (covers guests, memory-only dev mode, and instant UI feedback).
      send({ type: 'rename_self', name: cleanedName });
      if (!isStoryteller && !isSpectator) {
        send({ type: 'set_pronouns', pronouns: cleanedPronouns });
        send({
          type: 'set_nameplate',
          nameplateTheme: values.nameplateTheme,
          nameplateStyle: values.nameplateStyle,
        });
      }
      if (!isSpectator && (isBaseAvatarUrl(values.avatarUrl) || values.avatarUrl === '')) {
        send({ type: 'set_avatar', avatarUrl: values.avatarUrl });
      }
      if (isStoryteller) {
        send({ type: 'set_pointer_style', pointerStyle: values.nominationPointer });
      }

      setShowPreferences(false);
    } catch (err) {
      setPrefsError(err instanceof Error ? err.message : 'Failed to update preferences');
    } finally {
      setPrefsBusy(false);
    }
  };

  const allCoHosts =
    state.coHosts && state.coHosts.length > 0
      ? state.coHosts
      : state.coHost
      ? [state.coHost]
      : [];
  const totalStorytellerCount = 1 + allCoHosts.length;
  const canAddMoreCoHosts = totalStorytellerCount < 4;

  const isPrimaryHost = Boolean(
    isStoryteller && (!state.hostUserId || state.hostUserId === youId)
  );
  const isStorytellerTargetId = (id: string) =>
    Boolean(
      (state.hostUserId && id === state.hostUserId) ||
        allCoHosts.some((ch) => ch.id === id)
    );

  const inviteTargets = (() => {
    const list: { id: string; name: string }[] = [];
    if (state.hostUserId && state.hostUserId !== youId) {
      list.push({ id: state.hostUserId, name: `${state.hostName || 'Storyteller'} (ST)` });
    }
    for (const ch of allCoHosts) {
      if (ch.id && ch.id !== youId) {
        list.push({ id: ch.id, name: `${ch.name || 'Storyteller'} (ST)` });
      }
    }
    // At night, regular players can only ring Storyteller(s), never other players.
    if (state.phase !== 'night' || isStoryteller) {
      for (const p of state.players) {
        if (!p.isEmpty && p.id !== youId) {
          list.push({ id: p.id, name: p.name });
        }
      }
    }
    return list;
  })();

  const currentRoomOccupantIds = (() => {
    if (!media.joined) return [] as string[];
    if (media.configured) return media.participants.map((p) => p.identity);
    return Object.entries(state.voicePresence || {})
      .filter(([, rid]) => rid === media.activeRoom)
      .map(([uid]) => uid);
  })();

  const roomVideoInviteTargets = (() => {
    if (state.phase !== 'night') return inviteTargets;
    // Inside an active night private room that already includes a seated player, only allow inviting Storyteller(s).
    const hasPlayerInCurrentRoom = currentRoomOccupantIds.some(
      (id) => !isStorytellerTargetId(id)
    );
    if (isStoryteller && hasPlayerInCurrentRoom) {
      return inviteTargets.filter((t) => isStorytellerTargetId(t.id));
    }
    return inviteTargets;
  })();

  const handleInviteToRoom = (targetId: string) => {
    const isNight = state.phase === 'night';
    const targetIsST = isStorytellerTargetId(targetId);
    const inPrivate = media.joined && media.activeRoom.startsWith('private-');
    const inSanctum = media.joined && media.activeRoom === 'sanctum';
    const hasOtherPlayerInRoom =
      (inPrivate || inSanctum) &&
      currentRoomOccupantIds.some((id) => id !== targetId && !isStorytellerTargetId(id));
    const useCurrent = isNight
      ? (inPrivate || (inSanctum && isStoryteller)) && (targetIsST || !hasOtherPlayerInRoom)
      : media.joined && media.activeRoom !== 'town-square';
    const roomId: VoiceRoomId = useCurrent ? media.activeRoom : createPrivateRoomId();
    const label = formatVoiceRoomLabel(roomId);
    // Notify the server first so private subroom access is granted before minting the LiveKit token.
    send({
      type: 'invite_voice_room',
      targetId,
      roomId,
      label,
    });
    if (!useCurrent) {
      setVideoGridDismissed(false);
      void (media.joined ? media.switchRoom(roomId) : media.join(roomId));
    }
  };

  const incomingVoiceInvites = (state.voiceInvites || []).filter(
    (inv) => inv.targetId === youId
  );

  const pendingVoiceJoinRequests = (state.voiceJoinRequests || []).filter(
    (req) => req.requesterId === youId
  );

  const incomingVoiceJoinRequests = (state.voiceJoinRequests || []).filter(
    (req) =>
      req.requesterId !== youId &&
      media.joined &&
      media.activeRoom === req.roomId
  );

  const voiceParticipantNames: Record<string, string> = {};
  if (state.hostUserId) {
    voiceParticipantNames[state.hostUserId] = state.hostName || stTitle;
  }
  for (const ch of allCoHosts) {
    if (ch.id) {
      voiceParticipantNames[ch.id] = ch.name || `Co-${stTitle}`;
    }
  }
  for (const p of state.players) {
    if (!p.isEmpty) {
      voiceParticipantNames[p.id] = p.name;
    }
  }

  const handleRequestJoinVoiceRoom = (roomId: VoiceRoomId) => {
    send({
      type: 'request_voice_join',
      roomId,
      label: formatVoiceRoomLabel(roomId),
    });
  };

  const handleCancelVoiceJoinRequest = (requestId: string) => {
    send({
      type: 'respond_voice_join',
      targetId: requestId,
      choice: 'cancel',
    });
  };

  const handleDirectJoinVoiceRoom = (roomId: VoiceRoomId) => {
    setFollowedPlayerId(null);
    setVideoGridDismissed(false);
    void (media.joined ? media.switchRoom(roomId) : media.join(roomId));
  };

  const handleFollowPlayer = (targetId: string | null) => {
    lastFollowSyncRef.current = null;
    setFollowedPlayerId(targetId);
  };

  const dmCountsByStId: Record<string, number> = {};
  if (!isStoryteller && youId) {
    if (state.hostUserId) {
      dmCountsByStId[state.hostUserId] = (state.whispers || []).filter(
        (w) => !w.isPublic && w.threadKey === makeThreadKey(youId, state.hostUserId)
      ).length;
    }
    for (const ch of allCoHosts) {
      if (ch.id) {
        dmCountsByStId[ch.id] = (state.whispers || []).filter(
          (w) => !w.isPublic && w.threadKey === makeThreadKey(youId, ch.id)
        ).length;
      }
    }
  }
  const broadcastDmCount =
    !isStoryteller && youId
      ? (state.whispers || []).filter(
          (w) => !w.isPublic && w.threadKey === makeStorytellerBroadcastKey(youId)
        ).length
      : 0;

  const storytellerCardBaseProps = {
    hostUserId: state.hostUserId,
    hostName: state.hostName,
    hostAvatarUrl: state.hostAvatarUrl,
    hostSpeakingColor: state.hostSpeakingColor,
    hostConnected: state.hostConnected,
    hostVacant: state.hostVacant,
    canClaimStoryteller:
      !isStoryteller && Boolean(state.hostVacant || !state.hostConnected || !state.hostUserId),
    onClaimStoryteller: () => {
      setConfirmDialog({
        title: `Claim ${stTitle} Seat?`,
        message: state.hostVacant
          ? `Take over the open ${stTitle} seat and manage the Grimoire?${
              !isSpectator ? ' Your current player seat will stay open with its role and reminders intact.' : ''
            }`
          : `${state.hostName || stTitle} is currently disconnected. Claim the ${stTitle} seat to take over the Grimoire?${
              !isSpectator ? ' Your current player seat will stay open with its role and reminders intact.' : ''
            }`,
        confirmLabel: `Claim ${stTitle}`,
        tone: 'primary',
        onConfirm: () => send({ type: 'claim_storyteller' }),
      });
    },
    storytellerTitle: stTitle,
    isStoryteller,
    isSpeaking: state.hostUserId ? media.speakingIds.has(state.hostUserId) : false,
    inVoice: state.hostUserId ? media.connectedIds.has(state.hostUserId) : false,
    connectionQuality: state.hostUserId ? media.connectionQualities[state.hostUserId] : undefined,
    hostVoiceRoom: state.hostUserId ? state.voicePresence?.[state.hostUserId] : undefined,
    coHost: state.coHost,
    coHosts: allCoHosts,
    coSpeakingIds: media.speakingIds,
    coConnectedIds: media.connectedIds,
    coConnectionQualities: media.connectionQualities,
    coVoiceRooms: state.voicePresence,
    activeVoiceRoom: media.joined ? media.activeRoom : undefined,
    isSpectator,
    canSeeGrim,
    phase: state.phase,
    whisperCurfewActive: Boolean(state.whisperCurfewActive),
    voiceJoinRequests: state.voiceJoinRequests,
    onRequestJoinVoiceRoom: !isSpectator ? handleRequestJoinVoiceRoom : undefined,
    onCancelVoiceJoinRequest: !isSpectator ? handleCancelVoiceJoinRequest : undefined,
    onDirectJoinVoiceRoom: !isSpectator || spectatorCanSeeGrim ? handleDirectJoinVoiceRoom : undefined,
    canManageCoHost: isPrimaryHost,
    pings: state.storytellerPings || [],
    youId,
    dmCount: state.hostUserId ? dmCountsByStId[state.hostUserId] || 0 : 0,
    broadcastDmCount,
    dmCountsByStId,
    onPing: () => send({ type: 'ping_storyteller' }),
    onDmStoryteller: () => {
      if (!youId || !state.hostUserId) return;
      setRequestedWhisperKey(makeThreadKey(youId, state.hostUserId));
      setRequestedWhisperNonce((n) => n + 1);
      setSideTab('whispers');
      setRightPanelPinned(true);
    },
    onDmAllStorytellers: () => {
      if (!youId) return;
      setRequestedWhisperKey(makeStorytellerBroadcastKey(youId));
      setRequestedWhisperNonce((n) => n + 1);
      setSideTab('whispers');
      setRightPanelPinned(true);
    },
    onDmSpecificStoryteller: (stId: string) => {
      if (!youId || !stId) return;
      setRequestedWhisperKey(makeThreadKey(youId, stId));
      setRequestedWhisperNonce((n) => n + 1);
      setSideTab('whispers');
      setRightPanelPinned(true);
    },
    onRemoveCoHost: (coHostId: string) => {
      const targetCo = allCoHosts.find((ch) => ch.id === coHostId);
      if (!targetCo) return;
      const isSelf = targetCo.id === youId;
      const coName = targetCo.name || 'Storyteller';
      setConfirmDialog({
        title: isSelf ? 'Step Down to Spectator?' : `Remove ${coName} as Storyteller?`,
        message: isSelf
          ? 'You will move to the Spectator Box and keep Grimoire visibility without Storyteller controls.'
          : `${coName} will be moved back to the Spectator Box and lose Storyteller controls.`,
        confirmLabel: isSelf ? 'Step Down' : 'Remove',
        tone: 'danger',
        onConfirm: () => send({ type: 'remove_co_storyteller', targetId: targetCo.id }),
      });
    },
    onReplyPing: (ping: StorytellerPing) => {
      if (!youId) return;
      setRequestedWhisperKey(makeThreadKey(youId, ping.senderId));
      setRequestedWhisperNonce((n) => n + 1);
      setSideTab('whispers');
      setRightPanelPinned(true);
      send({ type: 'dismiss_ping', targetId: ping.id });
    },
    onDismissPing: (pingId: string) => send({ type: 'dismiss_ping', targetId: pingId }),
  };

  const hostVideoTrack =
    !inBreakoutRoom && state.hostUserId ? media.videoTracks[state.hostUserId] : undefined;
  const coHostVideoTracks: Record<string, (typeof media.videoTracks)[string]> = {};
  if (!inBreakoutRoom) {
    for (const ch of allCoHosts) {
      if (ch.id && media.videoTracks[ch.id]) {
        coHostVideoTracks[ch.id] = media.videoTracks[ch.id];
      }
    }
  }

  return (
    <div
      className={`wt-workspace ${state.phase === 'night' ? 'is-night' : 'is-day'}`}
      style={{ height: '100vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
    >
      {/* Top Toolbar */}
      <header
        style={{
          position: 'relative',
          zIndex: 50,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.65rem',
          padding: '0.6rem 1.05rem',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--header-bg)',
          backdropFilter: 'blur(8px)',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button className="btn btn-sm" onClick={() => setShowLeaveConfirm(true)}>
            <ArrowLeft size={14} /> Lobby
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span className="display-title" style={{ fontWeight: 700, fontSize: '1.05rem', color: '#f2e6cf' }}>
                {state.name}
              </span>
              <span className="badge" style={{ color: wsStatus === 'connected' ? '#a5c79b' : '#f2b4ab' }}>
                {wsStatus}
              </span>
              {isStoryteller && (
                <span className="badge" style={{ color: '#f2b8ad', background: 'var(--accent-wax-dim)', borderColor: 'var(--border-wax)' }}>
                  {stTitle}
                </span>
              )}
              {isSpectator && (
                <span className="badge" style={{ color: '#e6cfa3', background: 'var(--accent-brass-dim)', borderColor: 'var(--border-brass)' }}>
                  <Eye size={11} /> {spectatorCanSeeGrim ? 'Spectator · Grim' : 'Spectator'}
                </span>
              )}
              {isSpectator && !spectatorCanSeeGrim && (
                spectatorGrimRequested ? (
                  <span
                    className="badge"
                    style={{
                      color: '#f3d89c',
                      background: 'rgba(196, 152, 82, 0.16)',
                      borderColor: 'var(--border-brass)',
                    }}
                    title="Waiting for the Storyteller to approve your Grimoire request"
                  >
                    <Eye size={11} /> Grim Requested
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.18rem 0.5rem', fontSize: '0.7rem' }}
                    title="Request Grimoire access from the Storyteller (stay unspoiled if you plan to join as a Wanderer)"
                    onClick={() => send({ type: 'request_grim' })}
                  >
                    <Eye size={11} /> Request Grim
                  </button>
                )
              )}
              {state.grimRevealed && (
                <span className="badge" style={{ color: '#f2e6cf', background: 'var(--accent-wax-dim)', borderColor: 'var(--border-wax)' }}>
                  <Eye size={11} /> Grimoire Revealed
                </span>
              )}
              {state.spectators && state.spectators.length > 0 && (
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="badge"
                    style={{
                      cursor: isStoryteller ? 'pointer' : 'default',
                      border:
                        pendingGrimRequests.length > 0
                          ? '1px solid #d4aa5a'
                          : isStoryteller
                          ? '1px solid var(--border-brass)'
                          : undefined,
                      background:
                        pendingGrimRequests.length > 0
                          ? 'rgba(196, 152, 82, 0.22)'
                          : undefined,
                      color: pendingGrimRequests.length > 0 ? '#f3d89c' : undefined,
                    }}
                    title={
                      isStoryteller
                        ? 'Click to manage spectator Grimoire access or promote a Storyteller'
                        : state.spectators.map((s) => s.name).join(', ')
                    }
                    onClick={() => {
                      if (isStoryteller) setShowSpectatorPromote((v) => !v);
                    }}
                  >
                    <Eye size={11} /> {state.spectators.length} watching
                    {pendingGrimRequests.length > 0 ? ` · ${pendingGrimRequests.length} req` : ''}
                  </button>
                  {isStoryteller && showSpectatorPromote && (
                    <div
                      className="card"
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 6px)',
                        left: 0,
                        minWidth: '290px',
                        padding: '0.65rem 0.75rem',
                        zIndex: 80,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem',
                        borderColor: 'var(--border-brass)',
                        boxShadow: '0 14px 32px rgba(0,0,0,0.75)',
                      }}
                    >
                      <div style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: '#e6cfa3' }}>
                        Spectators
                      </div>
                      {state.spectators.map((sp) => (
                        <div
                          key={sp.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                            fontSize: '0.8rem',
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                            <span style={{ color: '#f2e6cf', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {sp.name}
                            </span>
                            <span
                              style={{
                                fontSize: '0.66rem',
                                color: sp.grimRequested
                                  ? '#f3d89c'
                                  : sp.grimApproved
                                  ? '#a5c79b'
                                  : sp.grimSeen
                                  ? '#e6b89c'
                                  : 'var(--text-muted)',
                              }}
                            >
                              {sp.grimRequested
                                ? 'Requested Grimoire'
                                : sp.grimApproved
                                ? 'Grimoire visible'
                                : sp.grimSeen
                                ? 'Spoiled this game (Grim hidden)'
                                : 'Unspoiled (Grim hidden)'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                            {sp.grimRequested ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  style={{ fontSize: '0.66rem', padding: '0.16rem 0.42rem', whiteSpace: 'nowrap' }}
                                  onClick={() =>
                                    send({ type: 'set_spectator_grim', targetId: sp.id, approved: true })
                                  }
                                >
                                  Approve Grim
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ fontSize: '0.66rem', padding: '0.16rem 0.4rem', whiteSpace: 'nowrap' }}
                                  onClick={() =>
                                    send({ type: 'set_spectator_grim', targetId: sp.id, approved: false })
                                  }
                                >
                                  Deny
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ fontSize: '0.66rem', padding: '0.16rem 0.42rem', whiteSpace: 'nowrap' }}
                                onClick={() =>
                                  send({
                                    type: 'set_spectator_grim',
                                    targetId: sp.id,
                                    approved: !sp.grimApproved,
                                  })
                                }
                              >
                                {sp.grimApproved ? 'Hide Grim' : 'Show Grim'}
                              </button>
                            )}
                            {!(
                              (sp.grimApproved || sp.grimSeen) &&
                              tableVisibility.blockSpoiledSeatClaim
                            ) && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{
                                  fontSize: '0.66rem',
                                  padding: '0.16rem 0.42rem',
                                  whiteSpace: 'nowrap',
                                  borderColor: 'rgba(164, 132, 196, 0.5)',
                                  color: '#d4b8f0',
                                }}
                                title="Seat this spectator directly as a drop-in Wanderer"
                                onClick={() => {
                                  setSeatWandererTarget({ id: sp.id, name: sp.name });
                                  setSeatWandererRoleId(availableWanderers[0]?.id || '');
                                  setSeatWandererAlignment('good');
                                  setShowSpectatorPromote(false);
                                }}
                              >
                                <UserPlus size={11} /> Wanderer
                              </button>
                            )}
                            {isPrimaryHost && canAddMoreCoHosts && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                style={{ fontSize: '0.66rem', padding: '0.16rem 0.42rem', whiteSpace: 'nowrap' }}
                                title="Promote to Co-Storyteller (up to 4 Storytellers total)"
                                onClick={() => {
                                  send({ type: 'promote_co_storyteller', targetId: sp.id });
                                  setShowSpectatorPromote(false);
                                }}
                              >
                                <Crown size={11} /> ST
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {activeState.script.name} • {state.phase === 'day' ? `Day ${activeState.dayNumber}` : `Night ${activeState.dayNumber}`}
            </div>
          </div>
        </div>

        {hearthShadowMode && (
          <div className="wt-hearth-shadow-switcher-wrap">
            <div
              data-testid="hearth-shadow-switcher"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.2rem',
                padding: '0.16rem',
                borderRadius: '999px',
                background: 'rgba(14, 11, 9, 0.92)',
                border: `1px solid ${activeSlotTheme.border}`,
                boxShadow: `0 0 14px ${activeSlotTheme.ringGlow}`,
              }}
            >
              {(['hearth', 'shadow'] as GameSlot[]).map((slot) => {
                const theme = HEARTH_SHADOW_THEMES[slot];
                const isSelected = effectiveSlot === slot;
                const scriptTitle =
                  slot === 'hearth'
                    ? state.script.name
                    : state.shadow?.script?.roles?.length
                    ? state.shadow.script.name
                    : 'Load Script';
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setActiveGameSlot(slot)}
                    title={`Switch to ${theme.label} (${scriptTitle}) - shortcut: Tab`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.32rem',
                      padding: '0.24rem 0.68rem',
                      borderRadius: '999px',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      background: isSelected ? theme.badgeBg : 'transparent',
                      color: isSelected ? theme.badgeText : 'var(--text-secondary)',
                      transition: 'background 0.2s ease, color 0.2s ease',
                    }}
                  >
                    {slot === 'hearth' ? <Sun size={12} /> : <Moon size={12} />}
                    <span>{theme.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          ref={navMenusRef}
          style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}
        >
          {isStoryteller ? (
            <>
              <button
                type="button"
                className="btn btn-sm btn-brass"
                onClick={() => send({ type: 'set_phase', phase: state.phase === 'day' ? 'night' : 'day' })}
                title="Switch between Day and Night"
              >
                {state.phase === 'day' ? <Moon size={13} /> : <Sun size={13} />}
                {state.phase === 'day' ? 'Go to Night' : 'Dawn'}
              </button>

              <button
                type="button"
                className="btn btn-sm"
                onClick={() => send({ type: 'recall_to_town' })}
                title="Toll the clocktower bell and call everyone back to Town Square"
              >
                <BellRing size={13} /> Call to Town
              </button>

              <div className="nav-divider" />

              {/* Table Menu */}
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${openNavMenu === 'table' ? 'btn-brass' : ''}`}
                  aria-expanded={openNavMenu === 'table'}
                  onClick={() => {
                    setShowAmbience(false);
                    setOpenNavMenu((v) => (v === 'table' ? null : 'table'));
                  }}
                >
                  <BookOpen size={13} /> Table <ChevronDown size={12} />
                </button>

                {openNavMenu === 'table' && (
                  <div className="nav-popover" role="menu">
                    <div className="nav-menu-label">Setup</div>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setScriptLoaderSlot('hearth');
                        setShowScriptLoader(true);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <BookOpen size={13} /> {hearthShadowMode ? 'Change Hearth Script...' : 'Change Script...'}
                      </span>
                    </button>
                    {hearthShadowMode && (
                      <button
                        type="button"
                        className="nav-menu-item"
                        onClick={() => {
                          setOpenNavMenu(null);
                          setScriptLoaderSlot('shadow');
                          setShowScriptLoader(true);
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#c4d9ff' }}>
                          <Moon size={13} /> {state.shadow?.script?.roles?.length ? 'Change Shadow Script...' : 'Load Shadow Script...'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setShowVisibilityModal(true);
                      }}
                      title="Configure Hearth & Shadow mode, player visibility, and night info preferences"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <SlidersHorizontal size={13} /> ST Preferences...
                      </span>
                      {(hearthShadowMode || visibilityRestrictedCount > 0) && (
                        <span className="badge" style={{ fontSize: '0.65rem', color: hearthShadowMode ? '#dce8ff' : '#f6e6c2' }}>
                          {hearthShadowMode ? 'Hearth & Shadow' : `${visibilityRestrictedCount} custom`}
                        </span>
                      )}
                    </button>
                    {(() => {
                      const lastEmptySeat = [...state.players].reverse().find((p) => p.isEmpty);
                      const hasEmptySeat = Boolean(lastEmptySeat);
                      const atMaxSeats = state.players.length >= 20;
                      const stepperBtnStyle = (disabled: boolean): React.CSSProperties => ({
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 24,
                        height: 22,
                        padding: 0,
                        borderRadius: '5px',
                        border: '1px solid var(--border-subtle)',
                        background: disabled ? 'transparent' : 'var(--bg-elevated)',
                        color: disabled ? 'var(--text-muted)' : 'var(--text-primary)',
                        opacity: disabled ? 0.38 : 1,
                        cursor: disabled ? 'not-allowed' : 'pointer',
                      });
                      return (
                        <div
                          className="nav-menu-item"
                          style={{ cursor: 'default' }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Plus size={13} /> Open Seats
                          </span>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                            }}
                          >
                            <button
                              type="button"
                              aria-label="Remove open seat"
                              disabled={!hasEmptySeat}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (lastEmptySeat) {
                                  send({ type: 'remove_seat', targetId: lastEmptySeat.id, ban: false });
                                }
                              }}
                              title={
                                hasEmptySeat
                                  ? 'Remove an open seat (seated players are never removed)'
                                  : 'No open seats to remove (kick seated players manually from their seat)'
                              }
                              style={stepperBtnStyle(!hasEmptySeat)}
                            >
                              <Minus size={12} />
                            </button>
                            <span
                              style={{
                                minWidth: 34,
                                textAlign: 'center',
                                fontSize: '0.72rem',
                                fontVariantNumeric: 'tabular-nums',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {state.players.length}/20
                            </span>
                            <button
                              type="button"
                              aria-label="Add open seat"
                              disabled={atMaxSeats}
                              onClick={(e) => {
                                e.stopPropagation();
                                send({ type: 'add_seat' });
                              }}
                              title="Add an open seat to the Town Circle (up to 20 including 5 Wanderers)"
                              style={stepperBtnStyle(atMaxSeats)}
                            >
                              <Plus size={12} />
                            </button>
                          </span>
                        </div>
                      );
                    })()}
                    <button
                      type="button"
                      className="nav-menu-item"
                      disabled={state.players.length >= 15}
                      onClick={() => {
                        setOpenNavMenu(null);
                        send({
                          type: 'add_demo_players',
                          seedCount: state.players.length === 0 ? 15 : 3,
                        });
                      }}
                      title="Add demo players (15 on empty table, +3 up to 15)"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <UserPlus size={13} />
                        {state.players.length === 0 ? 'Add +15 Demo Players' : 'Add +3 Demo Players'}
                      </span>
                    </button>
                    {isPrimaryHost && state.coHostInviteToken && canAddMoreCoHosts && (
                      <button
                        type="button"
                        className="nav-menu-item"
                        onClick={() => {
                          void copyCoHostLink();
                        }}
                        title="Copy a direct invite link for a Co-Storyteller (up to 4 Storytellers total, no paid tier required)"
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                          <Crown size={13} color="#c49852" />
                          {copiedCoHost
                            ? 'Co-ST Link Copied!'
                            : `Invite Co-Storyteller (${totalStorytellerCount}/4)`}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setConfirmDialog({
                          title: `Vacate ${stTitle} Seat?`,
                          message:
                            isPrimaryHost && allCoHosts.length > 0
                              ? `Step down to Spectator mode? ${allCoHosts[0].name} will become the primary ${stTitle}.`
                              : `Step down to Spectator mode and leave the ${stTitle} seat open so someone else at the table can claim it?`,
                          confirmLabel: `Vacate ${stTitle} Seat`,
                          tone: 'primary',
                          onConfirm: () => send({ type: 'vacate_storyteller' }),
                        });
                      }}
                      title="Step down from Storyteller to Spectator so someone else can claim the seat"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <UserMinus size={13} /> Vacate {stTitle} Seat
                      </span>
                    </button>

                    <div className="nav-menu-sep" />
                    <div className="nav-menu-label">Pinned Drawers</div>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => setLeftPanelPinned((v) => !v)}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        {leftPanelPinned ? <PinOff size={13} /> : <Pin size={13} />} Pin Bluffs
                      </span>
                      {leftPanelPinned && <Check size={13} color="var(--accent-brass)" />}
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => setRightPanelPinned((v) => !v)}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        {rightPanelPinned ? <PinOff size={13} /> : <Pin size={13} />} Pin Script
                      </span>
                      {rightPanelPinned && <Check size={13} color="var(--accent-brass)" />}
                    </button>
                  </div>
                )}
              </div>

              {/* Game Menu */}
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  aria-expanded={openNavMenu === 'game'}
                  onClick={() => {
                    setShowAmbience(false);
                    setOpenNavMenu((v) => (v === 'game' ? null : 'game'));
                  }}
                >
                  <ScrollText size={13} /> Game <ChevronDown size={12} />
                </button>

                {openNavMenu === 'game' && (
                  <div className="nav-popover" role="menu">
                    <div className="nav-menu-label">Round Actions</div>
                    <button
                      type="button"
                      className="nav-menu-item"
                      disabled={state.players.every((p) => p.isEmpty)}
                      onClick={() => {
                        setOpenNavMenu(null);
                        const seated = state.players.filter((p) => !p.isEmpty);
                        const defaultNominee =
                          (selectedPlayerId && seated.some((p) => p.id === selectedPlayerId)
                            ? selectedPlayerId
                            : seated[1]?.id || seated[0]?.id) || '';
                        const defaultNominator =
                          seated.find((p) => p.id !== defaultNominee)?.id || seated[0]?.id || '';
                        setNominationNomineeId(defaultNominee);
                        setNominationNominatorId(defaultNominator);
                        setShowNominationModal(true);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#f6e6c2' }}>
                        <Gavel size={13} /> Start Nomination...
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setShowNightOrder(true);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Moon size={13} /> Night Order
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      disabled={state.players.length === 0}
                      onClick={() => {
                        setOpenNavMenu(null);
                        setShowCustomBag(true);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#f6e6c2' }}>
                        <Package size={13} /> Build Custom Bag...
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      disabled={state.players.length === 0 || (effectiveSlot === 'shadow' && !state.shadow?.script?.roles?.length)}
                      onClick={() => {
                        setOpenNavMenu(null);
                        send({ type: 'deal_random_roles', gameSlot: effectiveSlot });
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: '#f6e6c2' }}>
                        <Shuffle size={13} /> {hearthShadowMode ? `Deal Random (${activeSlotTheme.label})` : 'Deal Random Roles'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setShowBluffPicker(true);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Sparkles size={13} /> {hearthShadowMode ? `Choose ${activeSlotTheme.label} Bluffs...` : 'Choose Fiend Bluffs...'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        if (!activeState.grimRevealed) {
                          setConfirmDialog({
                            title: hearthShadowMode ? `Reveal ${activeSlotTheme.label} Roles?` : 'Reveal All Roles?',
                            message: hearthShadowMode
                              ? `This will reveal all ${activeSlotTheme.label} roles to everyone at the table. The other game and all Storyteller reminders stay private.`
                              : 'This will reveal all player roles to everyone at the table. Storyteller reminder tokens and notes stay private.',
                            confirmLabel: 'Reveal Roles',
                            tone: 'primary',
                            onConfirm: () => send({ type: 'set_grim_revealed', reveal: true, gameSlot: effectiveSlot }),
                          });
                          return;
                        }
                        send({ type: 'set_grim_revealed', reveal: false, gameSlot: effectiveSlot });
                      }}
                      title={
                        activeState.grimRevealed
                          ? 'Hide revealed roles from players again'
                          : 'End-of-game reveal: show all player roles to everyone'
                      }
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        {activeState.grimRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
                        {activeState.grimRevealed
                          ? hearthShadowMode ? `Hide ${activeSlotTheme.label} Grimoire` : 'Hide Grimoire'
                          : hearthShadowMode ? `Reveal ${activeSlotTheme.label} Grimoire` : 'Reveal Grimoire'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setShowEndGameModal(true);
                      }}
                      title="Declare Good or Evil victorious and record personal win/loss stats"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Trophy size={13} /> {hearthShadowMode ? `Declare ${activeSlotTheme.label} Winner...` : 'Declare Winner...'}
                      </span>
                      {activeState.winner && (
                        <span className="badge" style={{ fontSize: '0.65rem', color: '#f6e6c2' }}>
                          {activeState.winner === 'good' ? 'Good Won' : 'Evil Won'}
                        </span>
                      )}
                    </button>

                    <div className="nav-menu-sep" />
                    <div className="nav-menu-label">Between Games</div>
                    {hearthShadowMode && (
                      <button
                        type="button"
                        className="nav-menu-item nav-menu-item-danger"
                        onClick={() => {
                          setOpenNavMenu(null);
                          setConfirmDialog({
                            title: `Clear ${activeSlotTheme.label} Grimoire?`,
                            message: `Reset roles, reminders, deaths, bluffs, and vote history for ${activeSlotTheme.label} only. The other game stays untouched.`,
                            confirmLabel: `Clear ${activeSlotTheme.label}`,
                            tone: 'danger',
                            onConfirm: () => send({ type: 'clear_grimoire', clearScope: effectiveSlot }),
                          });
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                          <RotateCcw size={13} /> Clear {activeSlotTheme.label} Only...
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="nav-menu-item nav-menu-item-danger"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setConfirmDialog({
                          title: hearthShadowMode ? 'Clear Both Grimoires?' : 'Clear Whole Grimoire?',
                          message:
                            'Reset all role tokens, Storyteller and player reminder tokens, player notes, deaths, bluffs, whispers, spectator chat, myths, vote history, and night cards for a fresh game. Seated players and voice rooms stay connected.',
                          confirmLabel: hearthShadowMode ? 'Clear Both' : 'Clear Grimoire',
                          tone: 'danger',
                          onConfirm: () => send({ type: 'clear_grimoire', clearScope: 'both' }),
                        });
                      }}
                      title="Reset all roles, tokens, deaths, bluffs, and vote history for a fresh game"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <RotateCcw size={13} /> {hearthShadowMode ? 'Clear Both Grimoires...' : 'Clear Whole Grimoire...'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {(canSeeGrim || tableVisibility.showNightOrder) && (
                <button type="button" className="btn btn-sm" onClick={() => setShowNightOrder(true)}>
                  <Moon size={13} /> Night Order
                </button>
              )}

              <button
                type="button"
                className={`btn btn-sm ${leftPanelPinned ? 'btn-primary' : ''}`}
                onClick={() => setLeftPanelPinned((v) => !v)}
                title={leftPanelPinned ? 'Unpin role drawer (hover to peek)' : 'Pin role drawer open'}
              >
                {leftPanelPinned ? <PinOff size={13} /> : <Pin size={13} />}
                {leftPanelPinned
                  ? spectatorCanSeeGrim
                    ? 'Unpin Bluffs'
                    : isSpectator
                    ? 'Unpin Panel'
                    : 'Unpin Role'
                  : spectatorCanSeeGrim
                  ? 'Pin Bluffs'
                  : isSpectator
                  ? 'Pin Panel'
                  : 'Pin Role'}
              </button>

              <button
                type="button"
                className={`btn btn-sm ${rightPanelPinned ? 'btn-primary' : ''}`}
                onClick={() => setRightPanelPinned((v) => !v)}
                title={rightPanelPinned ? 'Unpin script drawer (hover to peek)' : 'Pin script drawer open'}
              >
                {rightPanelPinned ? <PinOff size={13} /> : <Pin size={13} />}
                {rightPanelPinned ? 'Unpin Script' : 'Pin Script'}
              </button>
            </>
          )}

          <div className="nav-divider" />

          {/* Compact Utility Cluster */}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void copyInviteLink()}
            title="Copy direct invite link with room code"
          >
            <Copy size={13} /> {copied ? 'Link Copied!' : code}
          </button>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className={`btn btn-sm btn-icon ${ambience.anyLoopActive ? 'btn-brass' : ''}`}
              onClick={() => {
                setOpenNavMenu(null);
                setShowAmbience((v) => !v);
              }}
              aria-label="Table Ambience"
              title="Local table ambience (hearth fire, evening rain, clocktower bell)"
            >
              <Volume2 size={14} />
              {ambience.anyLoopActive && (
                <span
                  style={{
                    position: 'absolute',
                    top: '4px',
                    right: '4px',
                    width: '6px',
                    height: '6px',
                    borderRadius: '999px',
                    background: 'var(--accent-brass)',
                  }}
                />
              )}
            </button>
            <AmbiencePopover
              open={showAmbience}
              hasPro={Boolean(user?.hasPro)}
              ambience={ambience}
              onClose={() => setShowAmbience(false)}
            />
          </div>

          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={() => {
              setOpenNavMenu(null);
              setShowAmbience(false);
              setPrefsError('');
              setShowPreferences(true);
            }}
            aria-label="Preferences"
            title="Update your display name, pronouns, Push-to-Talk key, and Storyteller pointer"
          >
            <SlidersHorizontal size={14} />
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0.4rem 4rem 3.8rem',
        }}
      >
        {/* Book-Rail Left Drawer: Role/Bluffs, Voice, Table Modifiers */}
        <aside
          onMouseEnter={() => setLeftPanelHovered(true)}
          onMouseLeave={(e) => {
            setLeftPanelHovered(false);
            const active = document.activeElement as HTMLElement | null;
            const isTextField =
              active &&
              (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);
            if (!isTextField) {
              setLeftPanelFocused(false);
              if (active && e.currentTarget.contains(active)) {
                active.blur();
              }
            }
          }}
          onFocusCapture={() => setLeftPanelFocused(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setLeftPanelFocused(false);
            }
          }}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            bottom: 0,
            zIndex: 40,
            display: 'flex',
            alignItems: 'stretch',
            transform: leftPanelOpen ? 'translateX(0)' : 'translateX(-290px)',
            transition: 'transform 0.28s var(--ease-spring)',
          }}
        >
          {/* Sliding Role, Voice & Modifiers Panel */}
          <div
            className="card"
            style={{
              width: '290px',
              height: '100%',
              overflowY: 'auto',
              padding: '0.8rem',
              borderRadius: 0,
              borderTop: 'none',
              borderBottom: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              borderColor: 'var(--border-brass)',
              boxShadow: '14px 0 36px rgba(0, 0, 0, 0.65)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div
              style={{
                opacity: leftPanelOpen ? 1 : 0,
                transform: leftPanelOpen ? 'translateY(0)' : 'translateY(-6px)',
                transition: 'opacity 0.24s ease, transform 0.24s ease',
                pointerEvents: leftPanelOpen ? 'auto' : 'none',
              }}
            >
              <StorytellerCard
                {...storytellerCardBaseProps}
                videoTrack={leftPanelOpen ? hostVideoTrack : undefined}
                coVideoTracks={leftPanelOpen ? coHostVideoTracks : undefined}
                inDrawer
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                paddingBottom: '0.55rem',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <span
                className="display-title"
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  color: '#e6cfa3',
                }}
              >
                {leftTab === 'role'
                  ? isStoryteller
                    ? 'Fiend Bluffs'
                    : isSpectator
                    ? spectatorCanSeeGrim
                      ? 'Fiend Bluffs'
                      : 'Spectator View'
                    : 'Your Secret Role'
                  : leftTab === 'voice'
                  ? media.configured
                    ? 'Voice & Rooms'
                    : 'Chat Rooms'
                  : 'Table Modifiers'}
              </span>
            </div>

          {leftTab === 'role' && !isStoryteller && !isSpectator && (
            <div className="card" style={{ padding: '0.95rem' }}>
              {hearthShadowMode ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {([
                    { slot: 'hearth' as GameSlot, role: yourHearthRole, player: hearthYou, scriptName: state.script.name },
                    { slot: 'shadow' as GameSlot, role: yourShadowRole, player: shadowYou, scriptName: state.shadow?.script?.name || 'Shadow' },
                  ]).map(({ slot, role: slotRole, player: slotPlayer, scriptName }) => {
                    const theme = HEARTH_SHADOW_THEMES[slot];
                    const isFocused = effectiveSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setActiveGameSlot(slot)}
                        style={{
                          textAlign: 'left',
                          padding: '0.65rem 0.72rem',
                          borderRadius: '9px',
                          background: isFocused ? theme.bgStrong : theme.bgTint,
                          border: `1px solid ${isFocused ? theme.accent : theme.border}`,
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.35rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: theme.bright }}>
                            {slot === 'hearth' ? <Sun size={11} /> : <Moon size={11} />}
                            {theme.label} · {scriptName}
                          </span>
                          {slotPlayer && (
                            <span style={{ fontSize: '0.64rem', color: slotPlayer.isDead ? '#b5b8c2' : '#a8d9a8' }}>
                              {slotPlayer.isDead ? (slotPlayer.hasGhostVote ? 'Dead (Ghost)' : 'Dead') : 'Alive'}
                            </span>
                          )}
                        </div>
                        {slotRole ? (
                          <>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <RoleIcon role={slotRole} size={22} alignmentOverride={slotPlayer?.alignment} />
                              <div className="display-title" style={{ fontWeight: 700, fontSize: '0.96rem', color: '#f5ebd8' }}>
                                {slotRole.name}
                              </div>
                            </div>
                            <p className="serif-body" style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.38 }}>
                              {slotRole.ability}
                            </p>
                          </>
                        ) : (
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            Waiting for {theme.label} role...
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.55rem' }}>
                    Your Secret Role
                  </div>
                  {yourRole ? (
                    <div key={yourRole.id} className="wt-role-reveal" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <RoleIcon role={yourRole} size={26} alignmentOverride={you?.alignment} />
                        <div>
                          <div className="display-title" style={{ fontWeight: 700, fontSize: '1.05rem' }}>
                            {yourRole.name}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                            <span
                              className="badge"
                              style={{ color: TEAM_COLORS[yourRole.team], background: `${TEAM_COLORS[yourRole.team]}22` }}
                            >
                              {TEAM_LABELS[yourRole.team]}
                            </span>
                            {you?.alignment && (
                              <span
                                className="badge"
                                style={{
                                  color: you.alignment === 'evil' ? '#f29b96' : '#9ed4f5',
                                  background:
                                    you.alignment === 'evil'
                                      ? 'rgba(186, 56, 50, 0.24)'
                                      : 'rgba(72, 132, 186, 0.24)',
                                  borderColor:
                                    you.alignment === 'evil'
                                      ? 'rgba(224, 96, 88, 0.5)'
                                      : 'rgba(116, 178, 224, 0.5)',
                                }}
                                title="Only you and the Storyteller can see your secret alignment"
                              >
                                {you.alignment === 'evil' ? 'Evil' : 'Good'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <p className="serif-body" style={{ margin: 0, fontSize: '0.95rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                        {yourRole.ability}
                      </p>
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      Waiting for the {stTitle} to deal roles.
                    </div>
                  )}
                </>
              )}

              <div style={{ marginTop: '0.75rem', paddingTop: '0.65rem', borderTop: '1px solid var(--border-subtle)' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.7rem',
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginBottom: '0.3rem',
                  }}
                >
                  Your Pronouns
                </label>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <input
                    className="input"
                    maxLength={32}
                    style={{ padding: '0.36rem 0.55rem', fontSize: '0.8rem' }}
                    placeholder="she/her, they/them…"
                    value={myPronounsDraft}
                    onChange={(e) => setMyPronounsDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const val = myPronounsDraft.trim();
                        localStorage.setItem('wt_pronouns', val);
                        send({ type: 'set_pronouns', pronouns: val });
                      }
                    }}
                  />
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      const val = myPronounsDraft.trim();
                      localStorage.setItem('wt_pronouns', val);
                      send({ type: 'set_pronouns', pronouns: val });
                    }}
                  >
                    Save
                  </button>
                </div>
              </div>

              <div style={{ marginTop: '0.65rem', paddingTop: '0.6rem', borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => {
                    setConfirmDialog({
                      title: 'Vacate Your Seat?',
                      message:
                        'Step out of your seat and move to Spectator mode? Your seat will stay open in the circle with its role and reminders intact for another player to claim.',
                      confirmLabel: 'Vacate Seat',
                      tone: 'primary',
                      onConfirm: () => {
                        send({ type: 'vacate_seat' });
                      },
                    });
                  }}
                >
                  <UserMinus size={13} /> Vacate Seat
                </button>
              </div>
            </div>
          )}

          {leftTab === 'role' && !isStoryteller && !isSpectator && state.notices && state.notices.length > 0 && (
            <div className="card" style={{ padding: '0.85rem' }}>
              <div style={{ fontSize: '0.72rem', color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.45rem' }}>
                Night Info Cards ({state.notices.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {[...state.notices].reverse().map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    className="btn btn-sm"
                    style={{ justifyContent: 'space-between', textAlign: 'left', width: '100%' }}
                    onClick={() => setActiveNotice(n)}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {n.title}
                    </span>
                    <span style={{ fontSize: '0.68rem', color: '#c49852', flexShrink: 0 }}>
                      {n.kind === 'grimoire' ? 'Grim' : 'View'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {leftTab === 'role' && isSpectator && !spectatorCanSeeGrim && (
            <div className="card" style={{ padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.72rem', color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Spectator View
              </div>
              <div className="serif-body" style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                The Grimoire, private whispers, and room role tokens are hidden by default so you can still sit down to play or join as a Wanderer.
              </div>
              {!(spectatorHasSeenGrim && tableVisibility.blockSpoiledSeatClaim) &&
                (state.players.some((p) => p.isEmpty) || state.players.length < 15) && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ width: '100%', justifyContent: 'center' }}
                    onClick={() => send({ type: 'take_seat' })}
                  >
                    <UserPlus size={13} /> Take a Seat
                  </button>
                )}
              {spectatorGrimRequested ? (
                <div className="badge" style={{ justifyContent: 'center', color: '#f3d89c', borderColor: 'var(--border-brass)' }}>
                  <Eye size={12} /> Grimoire Request Pending
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => send({ type: 'request_grim' })}
                >
                  <Eye size={13} /> Request to See Grimoire
                </button>
              )}
            </div>
          )}

          {leftTab === 'role' && (isStoryteller || (spectatorCanSeeGrim && activeState.bluffs && activeState.bluffs.length > 0)) && (
            <div
              className="card"
              style={{
                padding: '0.9rem',
                borderColor: hearthShadowMode ? activeSlotTheme.border : undefined,
                background: hearthShadowMode ? activeSlotTheme.bgTint : undefined,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.4rem',
                  marginBottom: '0.5rem',
                }}
              >
                <div style={{ fontSize: '0.72rem', color: hearthShadowMode ? activeSlotTheme.bright : '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {hearthShadowMode ? `${activeSlotTheme.label} Fiend Bluffs` : 'Fiend Bluffs'}
                </div>
                {isStoryteller && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ fontSize: '0.68rem', padding: '0.16rem 0.45rem' }}
                    onClick={() => setShowBluffPicker(true)}
                  >
                    <Send size={11} /> {activeState.bluffs && activeState.bluffs.length > 0 ? 'Edit / Send' : 'Choose'}
                  </button>
                )}
              </div>
              {activeState.bluffs && activeState.bluffs.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  {activeState.bluffs.map((id) => {
                    const r = roleMap.get(id);
                    if (!r) return null;
                    return (
                      <RoleTooltip key={id} role={r} showStorytellerMeta={isStoryteller}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.84rem', cursor: 'help' }}>
                          <RoleIcon role={r} size={16} />
                          <span>{r.name}</span>
                        </div>
                      </RoleTooltip>
                    );
                  })}
                </div>
              ) : (
                <div style={{ fontSize: '0.76rem', color: '#9d8a6d' }}>
                  No bluffs selected yet. Click Choose to pick and send bluffs to the Fiend.
                </div>
              )}
            </div>
          )}

          {leftTab === 'modifiers' && (
            <ModifiersPanel
              isStoryteller={isStoryteller}
              scriptRoles={state.script.roles}
              activeMythIds={activeMythIds}
              activeMythRoles={activeMythRoles}
              onToggleMyth={handleToggleMyth}
              lastLot={state.lastLot}
              onCastLot={(kind, sides, label) =>
                send({ type: 'cast_lot', lotKind: kind, lotSides: sides, title: label })
              }
              onOpenFairCoinPicker={() => setShowFairCoinPicker(true)}
              onViewLastLot={() => setShowFairCoinOverlay(true)}
              whisperCurfewActive={Boolean(state.whisperCurfewActive)}
              onToggleWhisperCurfew={() => send({ type: 'toggle_whisper_curfew' })}
              onStartTimer={(kind, durationSec, label) =>
                send({ type: 'start_table_timer', timerKind: kind, durationSec, title: label })
              }
              onOpenTimerPicker={(kind) => setTimerPickerKind(kind)}
              youIsSilentWitness={Boolean(you?.isSilentWitness)}
              onToggleSelfSilentWitness={
                !isStoryteller && !isSpectator && you
                  ? () => send({ type: 'toggle_silent_witness' })
                  : undefined
              }
            />
          )}

          {leftTab === 'voice' && (
            <VoicePanel
              media={media}
              youId={youId}
              isStoryteller={isStoryteller}
              isSpectator={isSpectator}
              canSeeGrim={canSeeGrim}
              phase={state.phase}
              whisperCurfewActive={Boolean(state.whisperCurfewActive)}
              voicePresence={state.voicePresence}
              participantNames={voiceParticipantNames}
              pendingJoinRequests={pendingVoiceJoinRequests}
              inviteTargets={!isSpectator ? roomVideoInviteTargets : []}
              onInviteToRoom={!isSpectator ? handleInviteToRoom : undefined}
              onOpenInviteModal={!isSpectator ? () => setShowInviteToRoomModal(true) : undefined}
              onRequestJoinRoom={!isSpectator ? handleRequestJoinVoiceRoom : undefined}
              onCancelJoinRequest={!isSpectator ? handleCancelVoiceJoinRequest : undefined}
              onDirectJoinRoom={isStoryteller || spectatorCanSeeGrim ? handleDirectJoinVoiceRoom : undefined}
              onKickFromRoom={
                isStoryteller
                  ? (targetId) => send({ type: 'kick_from_voice_room', targetId })
                  : undefined
              }
              storytellerIds={
                new Set(
                  [state.hostUserId, ...allCoHosts.map((ch) => ch.id)].filter(Boolean) as string[]
                )
              }
              followablePlayers={
                spectatorCanSeeGrim
                  ? state.players
                      .filter((p) => !p.isEmpty)
                      .map((p) => ({ id: p.id, name: p.name }))
                  : []
              }
              followedPlayerId={followedPlayer?.id ?? null}
              onFollowPlayer={spectatorCanSeeGrim ? handleFollowPlayer : undefined}
              roomChat={state.roomChat}
              onSendRoomChat={(roomId, body) => send({ type: 'send_room_chat', roomId, body })}
            />
          )}
          </div>

          {/* Solid full-height left tooled-leather book rail */}
          <div className="wt-book-rail wt-book-rail-left">
            <span className="wt-leather-rib" style={{ top: '22px' }} />
            <span className="wt-leather-rib" style={{ bottom: '22px' }} />
            <svg width="32" height="14" viewBox="0 0 32 14" className="wt-rail-filigree" style={{ top: '6px' }} fill="none" aria-hidden="true">
              <path d="M2 12 C6 4, 12 2, 16 7 C20 2, 26 4, 30 12" stroke="var(--accent-brass)" strokeWidth="1.2" />
              <circle cx="16" cy="5" r="1.8" fill="var(--accent-brass)" />
            </svg>
            <svg width="32" height="14" viewBox="0 0 32 14" className="wt-rail-filigree is-bottom" style={{ bottom: '6px' }} fill="none" aria-hidden="true">
              <path d="M2 12 C6 4, 12 2, 16 7 C20 2, 26 4, 30 12" stroke="var(--accent-brass)" strokeWidth="1.2" />
              <circle cx="16" cy="5" r="1.8" fill="var(--accent-brass)" />
            </svg>

            <button
              type="button"
              className={`wt-binder-tab wt-binder-tab-left ${leftPanelOpen && leftTab === 'role' ? 'is-active' : ''}`}
              onClick={() => setLeftTab('role')}
              title={isStoryteller ? 'Fiend Bluffs' : isSpectator ? 'Spectator View' : 'Your Secret Role'}
            >
              <span className="wt-binder-tab-inner">
                {isStoryteller ? <Sparkles size={13} /> : <Shield size={13} />}
                <span>{isStoryteller ? 'Bluffs' : isSpectator ? (spectatorCanSeeGrim ? 'Bluffs' : 'View') : 'Role'}</span>
              </span>
            </button>

            <button
              type="button"
              className={`wt-binder-tab wt-binder-tab-left ${leftPanelOpen && leftTab === 'voice' ? 'is-active' : ''} ${
                pendingVoiceJoinRequests.length > 0 && !(leftPanelOpen && leftTab === 'voice') ? 'is-glowing' : ''
              }`}
              onClick={() => setLeftTab('voice')}
              title={media.configured ? 'Voice & Rooms' : 'Chat Rooms'}
            >
              {pendingVoiceJoinRequests.length > 0 && !(leftPanelOpen && leftTab === 'voice') && (
                <span className="wt-binder-unread">{pendingVoiceJoinRequests.length}</span>
              )}
              <span className="wt-binder-tab-inner">
                {media.configured ? <Mic size={13} /> : <MessageSquare size={13} />}
                <span>{media.configured ? 'Voice' : 'Chat'}</span>
              </span>
            </button>

            <button
              type="button"
              className={`wt-binder-tab wt-binder-tab-left ${leftPanelOpen && leftTab === 'modifiers' ? 'is-active' : ''}`}
              onClick={() => setLeftTab('modifiers')}
              title="Table Modifiers"
            >
              <span className="wt-binder-tab-inner">
                <SlidersHorizontal size={13} />
                <span>Rules</span>
              </span>
            </button>

            <button
              type="button"
              className={`wt-binder-pin-btn ${leftPanelPinned ? 'is-pinned' : ''}`}
              onClick={(e) => {
                if (leftPanelPinned) {
                  setLeftPanelPinned(false);
                  setLeftPanelFocused(false);
                  e.currentTarget.blur();
                } else {
                  setLeftPanelPinned(true);
                }
              }}
              title={leftPanelPinned ? 'Unpin left drawer' : 'Pin left drawer open'}
              aria-label={leftPanelPinned ? 'Unpin left drawer' : 'Pin left drawer'}
            >
              {leftPanelPinned ? <PinOff size={14} /> : <Pin size={14} />}
            </button>
          </div>
        </aside>

      {/* Center Column: Town Circle + Live Vote Clock */}
        <div
          style={{
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
          }}
        >
          {/* Upper-Left Corner Stack: Storyteller Portrait + Live Vote Clock */}
          <div
            data-testid="st-corner-overlay"
            className={state.nomination?.active ? undefined : 'wt-corner-overlay'}
            style={{
              position: 'absolute',
              top: '0.35rem',
              left: leftPanelPinned ? 'calc(358px - 4rem + 0.35rem)' : '0.35rem',
              transition: 'left 0.28s var(--ease-spring), opacity 0.22s ease',
              zIndex: state.nomination?.active ? 25 : undefined,
              pointerEvents: 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: '0.55rem',
            }}
          >
            <div
              aria-hidden={leftPanelOpen}
              style={{
                opacity: leftPanelOpen ? 0 : 1,
                transform: leftPanelOpen ? 'translateX(-12px) scale(0.97)' : 'translateX(0) scale(1)',
                maxHeight: leftPanelOpen ? '0px' : '360px',
                overflow: leftPanelOpen ? 'hidden' : 'visible',
                marginBottom: leftPanelOpen ? '-0.55rem' : '0',
                pointerEvents: leftPanelOpen ? 'none' : 'auto',
                transition:
                  'opacity 0.22s ease, transform 0.24s ease, max-height 0.26s ease, margin-bottom 0.26s ease',
              }}
            >
              <StorytellerCard
                {...storytellerCardBaseProps}
                videoTrack={leftPanelOpen ? undefined : hostVideoTrack}
                coVideoTracks={leftPanelOpen ? undefined : coHostVideoTracks}
              />
            </div>

            {state.nomination && state.nomination.active && (() => {
              const nomSlot: GameSlot = state.nomination.gameSlot === 'shadow' ? 'shadow' : 'hearth';
              const nomState = hearthShadowMode ? projectStateForSlot(state, nomSlot) : state;
              const nomTheme = HEARTH_SHADOW_THEMES[nomSlot];
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  {hearthShadowMode && (
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        alignSelf: 'flex-start',
                        padding: '0.16rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                        background: nomTheme.bgStrong,
                        border: `1px solid ${nomTheme.accent}`,
                        color: nomTheme.bright,
                      }}
                    >
                      {nomSlot === 'shadow' ? <Moon size={11} /> : <Sun size={11} />}
                      {nomTheme.label} Nomination
                    </div>
                  )}
                  <VoteClock
                    nomination={state.nomination}
                    seatCount={nomState.players.length}
                    eligibleVoterCount={nomState.players.filter((p) => !p.isEmpty && (!p.isDead || p.hasGhostVote)).length}
                    roomVoteStepMs={state.voteStepMs}
                    you={nomState.players.find((p) => p.id === youId)}
                    isStoryteller={isStoryteller}
                    canSwap={Boolean(
                      state.nomination?.nominatorId !== state.nomination?.nomineeId &&
                        state.players.some((p) => !p.isEmpty && p.id === state.nomination?.nominatorId) &&
                        state.players.some((p) => !p.isEmpty && p.id === state.nomination?.nomineeId)
                    )}
                    onVote={() => send({ type: 'toggle_hand' })}
                    onSwap={() => send({ type: 'swap_nomination' })}
                    onSetVoteStepMs={(stepMs) => send({ type: 'set_vote_timer', voteStepMs: stepMs })}
                    onStartVote={() => send({ type: 'start_vote_timer' })}
                    onPauseVote={() => send({ type: 'pause_vote_timer' })}
                    onResetVote={() => send({ type: 'reset_vote_timer' })}
                    onLock={() => send({ type: 'lock_vote' })}
                    onEnd={() => send({ type: 'end_nomination' })}
                  />
                </div>
              );
            })()}
          </div>

          {/* Victory Banner when Storyteller declares Good or Evil victorious */}
          {activeState.winner && (
            <div
              className="card"
              style={{
                position: 'absolute',
                top: '0.35rem',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 28,
                padding: '0.42rem 0.9rem',
                borderRadius: '999px',
                borderColor:
                  activeState.winner === 'good' ? 'rgba(79, 150, 214, 0.7)' : 'rgba(224, 72, 80, 0.72)',
                background:
                  activeState.winner === 'good'
                    ? 'linear-gradient(180deg, rgba(22, 48, 76, 0.94), rgba(14, 28, 46, 0.96))'
                    : 'linear-gradient(180deg, rgba(78, 20, 26, 0.94), rgba(44, 11, 15, 0.96))',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.72)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                whiteSpace: 'nowrap',
              }}
            >
              <Trophy
                size={15}
                style={{ color: activeState.winner === 'good' ? '#8abce8' : '#f2a4a8' }}
              />
              <span
                className="display-title"
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: activeState.winner === 'good' ? '#dceeff' : '#ffe2e4',
                }}
              >
                {hearthShadowMode ? `${activeSlotTheme.label}: ` : ''}
                {activeState.winner === 'good' ? 'Good Prevails!' : 'Evil Triumphs!'}
              </span>
              {isStoryteller && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '0.1rem 0.4rem', fontSize: '0.68rem' }}
                  onClick={() => send({ type: 'declare_winner', winner: '', gameSlot: effectiveSlot })}
                  title="Clear victory banner"
                >
                  Clear
                </button>
              )}
            </div>
          )}

          {/* Synced Table Timer (Swift Dusk / Hearth Keeper Recess & Debate) */}
          {state.tableTimer && (
            <TableTimerBanner
              timer={state.tableTimer}
              isStoryteller={isStoryteller}
              topOffsetRem={state.winner ? 3.25 : 0.4}
              onPause={() => send({ type: 'pause_table_timer' })}
              onResume={() => send({ type: 'resume_table_timer' })}
              onAddSeconds={(sec) => send({ type: 'add_table_timer', durationSec: sec })}
              onClear={() => send({ type: 'clear_table_timer' })}
              onExpired={() => ambience.playClocktowerChime(0.75)}
            />
          )}

          {/* Active Myths / Fables (Global Table Rules) */}
          {activeMythRoles.length > 0 && (
            <div
              data-testid="myths-corner-overlay"
              className="card wt-corner-overlay"
              style={{
                position: 'absolute',
                top: '0.35rem',
                right: rightPanelPinned ? 'calc(400px - 4rem + 0.35rem)' : '0.35rem',
                transition: 'right 0.28s var(--ease-spring), opacity 0.22s ease',
                maxWidth: '270px',
                padding: '0.6rem 0.72rem',
                borderColor: 'var(--border-brass)',
                background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <div
                className="display-title"
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  color: '#e6cfa3',
                }}
              >
                Active Myths · Table Rules
              </div>
              {activeMythRoles.map((myth) => (
                <div
                  key={myth.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.5rem',
                    paddingTop: '0.32rem',
                    borderTop: '1px solid rgba(196, 152, 82, 0.2)',
                  }}
                >
                  <RoleIcon role={myth} diameter={34} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#f2e6cf', lineHeight: 1.2 }}>
                        {myth.name}
                      </span>
                      <span style={{ fontSize: '0.6rem', color: '#e6cfa3', opacity: 0.85, textTransform: 'uppercase' }}>
                        {myth.subtype === 'variant' ? 'Variant' : 'Rule'}
                      </span>
                    </div>
                    <div className="serif-body" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.32, marginTop: '0.12rem' }}>
                      {myth.ability}
                    </div>
                    {myth.id === 'grim_fair_coin' && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.28rem', marginTop: '0.38rem' }}>
                        {isStoryteller && (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ fontSize: '0.64rem', padding: '0.14rem 0.44rem', gap: '0.24rem' }}
                              onClick={() => send({ type: 'cast_lot', lotKind: 'coin', lotSides: 2 })}
                            >
                              <Coins size={11} /> Flip Coin
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ fontSize: '0.64rem', padding: '0.14rem 0.42rem', gap: '0.22rem' }}
                              onClick={() => send({ type: 'cast_lot', lotKind: 'die', lotSides: 6 })}
                            >
                              <Dices size={11} /> d6
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ fontSize: '0.64rem', padding: '0.14rem 0.42rem' }}
                              onClick={() => setShowFairCoinPicker(true)}
                            >
                              Dice...
                            </button>
                          </>
                        )}
                        {state.lastLot && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{
                              fontSize: '0.64rem',
                              padding: '0.12rem 0.44rem',
                              borderColor: 'var(--border-brass)',
                              color: '#f7e1a8',
                            }}
                            onClick={() => setShowFairCoinOverlay(true)}
                            title="Show latest Fair Coin result"
                          >
                            Last: {state.lastLot.kind === 'coin'
                              ? state.lastLot.outcome
                              : `d${state.lastLot.sides || 6} = ${state.lastLot.outcome}`}
                          </button>
                        )}
                      </div>
                    )}
                    {myth.id === 'grim_swift_dusk' && isStoryteller && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.26rem', marginTop: '0.38rem' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ fontSize: '0.64rem', padding: '0.14rem 0.42rem', gap: '0.22rem' }}
                          onClick={() =>
                            send({ type: 'start_table_timer', timerKind: 'dusk', durationSec: 300, title: 'Swift Dusk' })
                          }
                        >
                          <Hourglass size={11} /> 5m Dusk
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ fontSize: '0.64rem', padding: '0.14rem 0.38rem' }}
                          onClick={() =>
                            send({ type: 'start_table_timer', timerKind: 'dusk', durationSec: 180, title: 'Swift Dusk' })
                          }
                        >
                          3m
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ fontSize: '0.64rem', padding: '0.14rem 0.4rem' }}
                          onClick={() => setTimerPickerKind('dusk')}
                        >
                          Custom...
                        </button>
                      </div>
                    )}
                    {myth.id === 'grim_hearth_keeper' && isStoryteller && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.26rem', marginTop: '0.38rem' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ fontSize: '0.64rem', padding: '0.14rem 0.42rem', gap: '0.22rem' }}
                          onClick={() =>
                            send({ type: 'start_table_timer', timerKind: 'recess', durationSec: 300, title: 'Table Recess' })
                          }
                        >
                          <Bell size={11} /> 5m Recess
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ fontSize: '0.64rem', padding: '0.14rem 0.4rem', gap: '0.22rem' }}
                          onClick={() =>
                            send({ type: 'start_table_timer', timerKind: 'debate', durationSec: 60, title: 'Debate Timer' })
                          }
                        >
                          <Timer size={11} /> 1m Debate
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ fontSize: '0.64rem', padding: '0.14rem 0.4rem' }}
                          onClick={() => setTimerPickerKind('recess')}
                        >
                          Custom...
                        </button>
                      </div>
                    )}
                    {myth.id === 'grim_whisper_curfew' && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.28rem', marginTop: '0.38rem' }}>
                        <span
                          className="badge"
                          style={{
                            fontSize: '0.6rem',
                            padding: '0.06rem 0.36rem',
                            color: state.whisperCurfewActive ? '#ffd6cc' : '#c8b896',
                            borderColor: state.whisperCurfewActive ? 'var(--border-wax)' : 'var(--border-subtle)',
                            background: state.whisperCurfewActive ? 'rgba(153, 38, 38, 0.25)' : 'transparent',
                          }}
                        >
                          {state.whisperCurfewActive ? 'Curfew Active' : 'Whispers Open'}
                        </span>
                        {isStoryteller && (
                          <button
                            type="button"
                            className={`btn btn-sm ${state.whisperCurfewActive ? 'btn-primary' : ''}`}
                            style={{ fontSize: '0.64rem', padding: '0.12rem 0.4rem', gap: '0.2rem' }}
                            onClick={() => send({ type: 'toggle_whisper_curfew' })}
                          >
                            {state.whisperCurfewActive ? <Unlock size={11} /> : <Lock size={11} />}
                            {state.whisperCurfewActive ? 'Lift Curfew' : 'Enforce Now'}
                          </button>
                        )}
                      </div>
                    )}
                    {myth.id === 'grim_open_grave' && state.openGraveReveal && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem', marginTop: '0.38rem' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{
                            fontSize: '0.64rem',
                            padding: '0.12rem 0.44rem',
                            borderColor: 'rgba(208, 128, 92, 0.65)',
                            color: '#f5cbb7',
                          }}
                          onClick={() => setShowOpenGraveOverlay(true)}
                        >
                          Revealed: {state.openGraveReveal.playerName}
                        </button>
                      </div>
                    )}
                    {myth.id === 'grim_silent_witness' && !isStoryteller && !isSpectator && you && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem', marginTop: '0.38rem' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${you.isSilentWitness ? 'btn-primary' : ''}`}
                          style={{ fontSize: '0.64rem', padding: '0.12rem 0.42rem', gap: '0.22rem' }}
                          onClick={() => send({ type: 'toggle_silent_witness' })}
                        >
                          <Feather size={11} />
                          {you.isSilentWitness ? 'Text-Only Badge On' : 'Mark Myself Text-Only'}
                        </button>
                      </div>
                    )}
                  </div>
                  {isStoryteller && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '0.12rem 0.34rem', fontSize: '0.68rem', color: '#f2b4ab' }}
                      title={`Deactivate ${myth.name}`}
                      onClick={() => send({ type: 'toggle_myth', roleId: myth.id })}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {isStoryteller && nominationPick && (() => {
            const anchor = state.players.find((p) => p.id === nominationPick.anchorId);
            if (!anchor) return null;
            return (
              <div
                className="card"
                style={{
                  position: 'absolute',
                  top: '0.45rem',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 32,
                  padding: '0.45rem 0.75rem',
                  borderColor: 'var(--border-brass)',
                  background: 'linear-gradient(180deg, rgba(42, 30, 22, 0.96), rgba(24, 17, 13, 0.97))',
                  boxShadow: '0 10px 28px rgba(0, 0, 0, 0.72)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  flexWrap: 'wrap',
                  maxWidth: '92%',
                }}
              >
                <span style={{ fontSize: '0.78rem', color: '#f3dfba' }}>
                  {nominationPick.anchorRole === 'nominator' ? (
                    <>
                      <strong style={{ color: '#e6be70' }}>{anchor.name}</strong> nominates... click the{' '}
                      <strong style={{ color: '#f08a84' }}>Nominee</strong> on the circle (or{' '}
                      <strong style={{ color: '#e6be70' }}>{anchor.name}</strong> to self-nominate)
                    </>
                  ) : (
                    <>
                      <strong style={{ color: '#f08a84' }}>{anchor.name}</strong> nominated by... click the{' '}
                      <strong style={{ color: '#e6be70' }}>Nominator</strong> on the circle (or{' '}
                      <strong style={{ color: '#f08a84' }}>{anchor.name}</strong> to self-nominate)
                    </>
                  )}
                </span>
                <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.18rem 0.5rem', fontSize: '0.7rem' }}
                    onClick={() =>
                      setNominationPick((prev) =>
                        prev
                          ? {
                              ...prev,
                              anchorRole: prev.anchorRole === 'nominator' ? 'nominee' : 'nominator',
                            }
                          : null
                      )
                    }
                  >
                    <ArrowUpDown size={11} /> Flip
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.18rem 0.5rem', fontSize: '0.7rem' }}
                    onClick={() => setNominationPick(null)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            );
          })()}

          <TownCircle
            state={activeState}
            companionState={companionState}
            hearthShadowMode={hearthShadowMode}
            activeGameSlot={effectiveSlot}
            onToggleGameSlot={setActiveGameSlot}
            youId={youId}
            isStoryteller={isStoryteller}
            isSpectator={isSpectator}
            canSeeGrim={canSeeGrim}
            followedPlayerId={followedPlayer?.id ?? null}
            selectedPlayerId={selectedPlayerId}
            nominationPick={isStoryteller ? nominationPick : null}
            playerGuesses={activePlayerGuesses}
            playerReminders={activePlayerReminders}
            videoTracks={inBreakoutRoom ? {} : media.videoTracks}
            speakingIds={media.speakingIds}
            connectedVoiceIds={media.connectedIds}
            connectionQualities={media.connectionQualities}
            activeVoiceRoom={media.joined ? media.activeRoom : undefined}
            onRequestJoinVoiceRoom={!isSpectator ? handleRequestJoinVoiceRoom : undefined}
            onCancelVoiceJoinRequest={!isSpectator ? handleCancelVoiceJoinRequest : undefined}
            onDirectJoinVoiceRoom={!isSpectator || spectatorCanSeeGrim ? handleDirectJoinVoiceRoom : undefined}
            pointerStyleOverride={
              isStoryteller
                ? state.pointerStyle || (user && !user.isGuest ? user.nominationPointer : undefined) || localPointerStyle
                : (user && !user.isGuest ? user.pointerPreference || localPointerPreference : localPointerPreference) === 'personal'
                ? (user && !user.isGuest ? user.nominationPointer || localPointerStyle : localPointerStyle)
                : state.pointerStyle || 'clock_hand'
            }
            whisperTrailStyle={whisperTrailStyle}
            whisperNeighborIds={whisperNeighborIds}
            onWhisperNeighbor={handleWhisperNeighbor}
            onSelectPlayer={handleSelectPlayer}
            onSwapSeats={
              isStoryteller
                ? (fromId, toId) => send({ type: 'swap_seats', fromId, toId })
                : undefined
            }
            onMoveSeat={
              isStoryteller
                ? (fromId, targetIndex) => send({ type: 'move_seat', fromId, targetIndex })
                : undefined
            }
          />

          {/* On-screen Spectator Following Banner with Stop Following button */}
          {isSpectator && followedPlayer && (
            <div
              role="status"
              aria-live="polite"
              data-testid="spectator-following-banner"
              style={{
                position: 'fixed',
                bottom: '64px',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 46,
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                padding: '0.38rem 0.55rem 0.38rem 0.78rem',
                borderRadius: '999px',
                background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
                border: '1.5px solid var(--border-brass)',
                boxShadow: '0 8px 26px rgba(0, 0, 0, 0.78), 0 0 14px rgba(196, 152, 82, 0.25)',
                backdropFilter: 'blur(8px)',
                maxWidth: 'calc(100vw - 2rem)',
              }}
            >
              <Eye size={14} style={{ color: '#f3d89c', flexShrink: 0 }} />
              <span
                style={{
                  fontSize: '0.78rem',
                  color: '#f2e6cf',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                Following <strong style={{ color: '#f3d89c' }}>{followedPlayer.name}</strong>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>
                  {' · '}
                  {followedPlayerRoom
                    ? formatVoiceRoomLabel(followedPlayerRoom)
                    : 'Not in voice yet'}
                </span>
              </span>
              <button
                type="button"
                data-testid="stop-following-btn"
                className="btn btn-sm"
                onClick={() => handleFollowPlayer(null)}
                style={{
                  borderRadius: '999px',
                  padding: '0.24rem 0.62rem',
                  fontSize: '0.72rem',
                  borderColor: 'rgba(224, 96, 88, 0.55)',
                  color: '#f7c5be',
                  flexShrink: 0,
                }}
              >
                Stop Following
              </button>
            </div>
          )}

          {/* Always-visible Quick Controls Dock: Mic, Video & Raise Hand (Space) */}
          <div
            style={{
              position: 'fixed',
              bottom: '12px',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 35,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.45rem 0.7rem',
              borderRadius: '999px',
              background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
              border: '1px solid var(--border-brass)',
              boxShadow: '0 8px 26px rgba(0, 0, 0, 0.72)',
              backdropFilter: 'blur(8px)',
            }}
          >
            {isSpectator ? (
              <>
                {!(spectatorHasSeenGrim && tableVisibility.blockSpoiledSeatClaim) &&
                  (state.players.some((p) => p.isEmpty) || state.players.length < 15 ? (
                    <button
                      type="button"
                      data-testid="take-seat-btn"
                      className="btn btn-primary btn-sm"
                      disabled={!youId}
                      onClick={() => send({ type: 'take_seat' })}
                      title="Sit down in the Town Circle to play"
                      style={{ borderRadius: '999px', padding: '0.42rem 0.9rem' }}
                    >
                      <UserPlus size={15} />
                      <span>Take a Seat</span>
                    </button>
                  ) : (
                    <span
                      className="badge"
                      title="All 15 standard seats are full. Ask the Storyteller to seat you as a Wanderer (up to 5)."
                      style={{
                        borderRadius: '999px',
                        padding: '0.35rem 0.72rem',
                        color: '#e6cfa3',
                        borderColor: 'var(--border-brass)',
                        fontSize: '0.74rem',
                      }}
                    >
                      Table Full (15/15)
                    </span>
                  ))}
                {media.configured ? (
                <button
                  type="button"
                  className={`btn btn-sm ${media.joined ? 'btn-primary' : ''}`}
                  disabled={media.connecting || !youId}
                  onClick={() => {
                    if (media.joined) {
                      setFollowedPlayerId(null);
                      void media.leave();
                    } else {
                      void media.join();
                    }
                  }}
                  title={
                    media.joined
                      ? 'Connected as hidden spectator (listen and watch only). Click to leave.'
                      : 'Listen and watch Town Square as a hidden spectator'
                  }
                  style={{ borderRadius: '999px', padding: '0.42rem 0.85rem' }}
                >
                  <Headphones size={15} />
                  <span>
                    {media.connecting
                      ? 'Joining…'
                      : media.joined
                      ? 'Listening (Hidden)'
                      : 'Listen In'}
                  </span>
                </button>
                ) : (
                <button
                  type="button"
                  className={`btn btn-sm ${media.joined ? 'btn-primary' : ''}`}
                  disabled={!youId}
                  onClick={() => {
                    setLeftTab('voice');
                    setLeftPanelPinned(true);
                  }}
                  title="Open Chat Rooms panel"
                  style={{ borderRadius: '999px', padding: '0.42rem 0.85rem' }}
                >
                  <MessageSquare size={15} />
                  <span>{media.joined ? formatVoiceRoomLabel(media.activeRoom) : 'Chat'}</span>
                </button>
                )}
              </>
            ) : !media.configured ? (
              <button
                type="button"
                className={`btn btn-sm ${media.joined ? 'btn-primary' : ''}`}
                disabled={!youId}
                onClick={() => {
                  if (!media.joined) {
                    void media.join('town-square');
                  }
                  setLeftTab('voice');
                  setLeftPanelPinned(true);
                }}
                title={
                  media.joined
                    ? 'Open Chat Rooms panel'
                    : 'Enter Town Square chat and open Chat Rooms panel'
                }
                style={{ borderRadius: '999px', padding: '0.42rem 0.85rem' }}
              >
                <MessageSquare size={15} />
                <span>{media.joined ? formatVoiceRoomLabel(media.activeRoom) : 'Chat'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`btn btn-sm ${media.micEnabled ? 'btn-primary' : ''}`}
                  disabled={media.connecting || !youId}
                  onClick={() => void media.toggleMic()}
                  title={
                    media.pushToTalk
                      ? `Hold ${formatKeyCode(media.pttKey)} to talk, or click to toggle mic`
                      : media.micEnabled
                      ? 'Mute microphone'
                      : 'Unmute microphone (joins voice if needed)'
                  }
                  style={{ borderRadius: '999px', padding: '0.42rem 0.85rem' }}
                >
                  {media.micEnabled ? <Mic size={15} /> : <MicOff size={15} />}
                  <span>
                    {media.connecting
                      ? 'Joining…'
                      : media.micEnabled
                      ? 'Mic On'
                      : media.pushToTalk
                      ? `PTT (${formatKeyCode(media.pttKey)})`
                      : 'Mic Off'}
                  </span>
                </button>

                <button
                  type="button"
                  className={`btn btn-sm ${media.camEnabled ? 'btn-primary' : ''}`}
                  disabled={media.connecting || !youId}
                  onClick={() => void media.toggleCam()}
                  title={media.camEnabled ? 'Turn off camera' : 'Turn on camera (joins A/V if needed)'}
                  style={{ borderRadius: '999px', padding: '0.42rem 0.85rem' }}
                >
                  {media.camEnabled ? <Video size={15} /> : <VideoOff size={15} />}
                  <span>{media.camEnabled ? 'Cam On' : 'Cam Off'}</span>
                </button>
              </>
            )}

            {media.reconnecting && (
              <span
                className="badge"
                style={{
                  fontSize: '0.7rem',
                  padding: '0.28rem 0.6rem',
                  borderRadius: '999px',
                  color: '#f5d284',
                  borderColor: 'rgba(230, 180, 80, 0.5)',
                  background: 'rgba(138, 92, 18, 0.35)',
                }}
              >
                Reconnecting…
              </span>
            )}

            {!isStoryteller && !isSpectator && you && (() => {
              const nom = state.nomination?.active ? state.nomination : null;
              const inSweep = !!nom && (nom.voteStatus === 'running' || nom.voteStatus === 'paused');
              const yourCounted = inSweep && !!nom?.counted?.[you.id];
              const yourHandActive = you.handRaised || !!nom?.votes?.[you.id];
              return (
              <>
                <span style={{ width: 1, height: 22, background: 'var(--border-subtle)' }} />
                <button
                  type="button"
                  disabled={yourCounted}
                  className={`btn btn-sm ${yourHandActive ? 'btn-primary' : ''}`}
                  onClick={() => send({ type: 'toggle_hand' })}
                  title={
                    yourCounted
                      ? 'The voting dial has already passed your seat'
                      : 'Raise or lower your hand (Spacebar)'
                  }
                  style={{ borderRadius: '999px', padding: '0.42rem 0.9rem' }}
                >
                  <Hand size={15} />
                  <span>
                    {yourCounted
                      ? nom?.votes?.[you.id]
                        ? 'Vote Counted'
                        : 'Dial Passed'
                      : yourHandActive
                      ? 'Lower Hand'
                      : 'Raise Hand'}
                  </span>
                  {!yourCounted && (
                    <kbd
                      style={{
                        fontSize: '0.64rem',
                        padding: '0.06rem 0.34rem',
                        borderRadius: '4px',
                        background: 'rgba(0, 0, 0, 0.35)',
                        border: '1px solid rgba(230, 207, 163, 0.32)',
                        color: '#e6cfa3',
                        fontFamily: 'inherit',
                      }}
                    >
                      Space
                    </kbd>
                  )}
                </button>
              </>
              );
            })()}

            {media.audioBlocked && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void media.unlockAudio()}
                title="Allow browser audio playback"
                style={{ borderRadius: '999px', padding: '0.42rem 0.8rem' }}
              >
                <Volume2 size={15} /> Enable Audio
              </button>
            )}

            {inBreakoutRoom && (
              <button
                type="button"
                className={`btn btn-sm ${showVideoGrid ? 'btn-primary' : ''}`}
                onClick={() => setVideoGridDismissed((v) => !v)}
                title={showVideoGrid ? 'Minimize whisper video to peek at Town Circle' : 'Show whisper room video stage'}
                style={{ borderRadius: '999px', padding: '0.42rem 0.78rem' }}
              >
                <LayoutGrid size={14} />
                <span>
                  {showVideoGrid ? 'Peek Circle' : 'Show Whisper'}
                </span>
              </button>
            )}

            {media.joined && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setFollowedPlayerId(null);
                  void media.leave();
                }}
                title="Leave voice & video"
                style={{ borderRadius: '999px', padding: '0.42rem 0.55rem', color: '#f2b4ab' }}
              >
                <PhoneOff size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Hover-to-Expand Right Drawer: Script Reference / Chat / Spectator Box / Vote History */}
        <aside
          onMouseEnter={() => setRightPanelHovered(true)}
          onMouseLeave={(e) => {
            setRightPanelHovered(false);
            const active = document.activeElement as HTMLElement | null;
            const isTextField =
              active &&
              (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);
            if (!isTextField) {
              setRightPanelFocused(false);
              if (active && e.currentTarget.contains(active)) {
                active.blur();
              }
            }
          }}
          onFocusCapture={() => setRightPanelFocused(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setRightPanelFocused(false);
            }
          }}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            zIndex: 40,
            display: 'flex',
            alignItems: 'stretch',
            transform: rightPanelOpen ? 'translateX(0)' : 'translateX(332px)',
            transition: 'transform 0.28s var(--ease-spring)',
          }}
        >
          {/* Solid full-height right tooled-leather book rail */}
          <div className="wt-book-rail wt-book-rail-right">
            <span className="wt-leather-rib" style={{ top: '22px' }} />
            <span className="wt-leather-rib" style={{ bottom: '22px' }} />
            <svg width="32" height="14" viewBox="0 0 32 14" className="wt-rail-filigree" style={{ top: '6px' }} fill="none" aria-hidden="true">
              <path d="M2 12 C6 4, 12 2, 16 7 C20 2, 26 4, 30 12" stroke="var(--accent-brass)" strokeWidth="1.2" />
              <circle cx="16" cy="5" r="1.8" fill="var(--accent-brass)" />
            </svg>
            <svg width="32" height="14" viewBox="0 0 32 14" className="wt-rail-filigree is-bottom" style={{ bottom: '6px' }} fill="none" aria-hidden="true">
              <path d="M2 12 C6 4, 12 2, 16 7 C20 2, 26 4, 30 12" stroke="var(--accent-brass)" strokeWidth="1.2" />
              <circle cx="16" cy="5" r="1.8" fill="var(--accent-brass)" />
            </svg>

            <button
              type="button"
              className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'sheet' ? 'is-active' : ''}`}
              onClick={() => setSideTab('sheet')}
              title="Script Reference"
            >
              <span className="wt-binder-tab-inner">
                <ScrollText size={13} />
                <span>Script</span>
              </span>
            </button>

            <button
              type="button"
              className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'whispers' ? 'is-active' : ''} ${
                unreadChatCount > 0 && !(rightPanelOpen && sideTab === 'whispers') ? 'is-glowing' : ''
              }`}
              onClick={() => {
                setSideTab('whispers');
                setUnreadChatCount(0);
              }}
              title="Whispers & Table Chat"
            >
              {unreadChatCount > 0 && !(rightPanelOpen && sideTab === 'whispers') && (
                <span className="wt-binder-unread">{unreadChatCount}</span>
              )}
              <span className="wt-binder-tab-inner">
                <MessageSquare size={13} />
                <span>Chat</span>
              </span>
            </button>

            {(isStoryteller || isSpectator) && (
              <button
                type="button"
                className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'spectators' ? 'is-active' : ''} ${
                  unreadSpecCount > 0 && !(rightPanelOpen && sideTab === 'spectators') ? 'is-glowing' : ''
                }`}
                onClick={() => {
                  setSideTab('spectators');
                  setUnreadSpecCount(0);
                }}
                title="Spectator Box"
              >
                {unreadSpecCount > 0 && !(rightPanelOpen && sideTab === 'spectators') && (
                  <span className="wt-binder-unread">{unreadSpecCount}</span>
                )}
                <span className="wt-binder-tab-inner">
                  <Eye size={13} />
                  <span>Spec</span>
                </span>
              </button>
            )}

            <button
              type="button"
              className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'history' ? 'is-active' : ''}`}
              onClick={() => setSideTab('history')}
              title="Vote History"
            >
              <span className="wt-binder-tab-inner">
                <Gavel size={13} />
                <span>Votes</span>
              </span>
            </button>

            <button
              type="button"
              className={`wt-binder-pin-btn ${rightPanelPinned ? 'is-pinned' : ''}`}
              onClick={(e) => {
                if (rightPanelPinned) {
                  setRightPanelPinned(false);
                  setRightPanelFocused(false);
                  e.currentTarget.blur();
                } else {
                  setRightPanelPinned(true);
                }
              }}
              title={rightPanelPinned ? 'Unpin drawer (auto-collapse on mouse leave)' : 'Pin drawer open'}
              aria-label={rightPanelPinned ? 'Unpin drawer' : 'Pin drawer'}
            >
              {rightPanelPinned ? <PinOff size={14} /> : <Pin size={14} />}
            </button>
          </div>

          {/* Sliding Grimoire Panel */}
          <div
            className="card"
            style={{
              width: '332px',
              height: '100%',
              overflowY: 'auto',
              padding: '0.9rem',
              borderRadius: 0,
              borderTop: 'none',
              borderBottom: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              borderColor: 'var(--border-brass)',
              boxShadow: '-14px 0 36px rgba(0, 0, 0, 0.65)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                marginBottom: '0.8rem',
                paddingBottom: '0.55rem',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <span
                className="display-title"
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  color: '#e6cfa3',
                }}
              >
                {sideTab === 'sheet'
                  ? 'Script Reference'
                  : sideTab === 'whispers'
                  ? 'Whispers & Table Chat'
                  : sideTab === 'spectators'
                  ? 'Spectator Box'
                  : 'Vote History'}
              </span>
              {sideTab === 'sheet' && (
                <button
                  type="button"
                  className={`btn btn-sm ${compactScriptDrawer ? 'btn-brass' : ''}`}
                  aria-pressed={compactScriptDrawer}
                  title={compactScriptDrawer ? 'Show full script abilities' : 'Show role tokens only'}
                  onClick={() => handleToggleCompactScriptDrawer(!compactScriptDrawer)}
                  style={{
                    padding: '0.18rem 0.52rem',
                    fontSize: '0.72rem',
                    gap: '0.32rem',
                  }}
                >
                  <LayoutGrid size={12} />
                  <span>Tokens</span>
                </button>
              )}
            </div>

            {sideTab === 'whispers' && (
              <div key="whispers" className="wt-tab-content">
                <WhisperPanel
                  youId={youId}
                  hostUserId={state.hostUserId}
                  hostName={state.hostName}
                  coHosts={allCoHosts}
                  isStoryteller={isStoryteller}
                  isSpectator={isSpectator}
                  canSeeGrim={canSeeGrim}
                  players={state.players}
                  spectators={state.spectators}
                  whispers={state.whispers || []}
                  nightWhispersBlocked={
                    !isStoryteller &&
                    !isSpectator &&
                    state.phase === 'night' &&
                    !tableVisibility.allowNightWhispers
                  }
                  whisperCurfewActive={Boolean(state.whisperCurfewActive)}
                  silentWitnessActive={activeMythIds.has('grim_silent_witness')}
                  selectedThreadKey={requestedWhisperKey}
                  selectedThreadNonce={requestedWhisperNonce}
                  onSendWhisper={(recipientIds, body) =>
                    send({ type: 'send_whisper', targetIds: recipientIds, body })
                  }
                  onSendPublicChat={(body) =>
                    send({ type: 'send_whisper', public: true, body })
                  }
                  onDeleteWhisper={
                    isStoryteller
                      ? (messageId) => send({ type: 'delete_whisper', targetId: messageId })
                      : undefined
                  }
                  onRelayToTable={(senderId, senderName, body) =>
                    send({ type: 'relay_silent_witness', targetId: senderId, name: senderName, body })
                  }
                />
              </div>
            )}

            {sideTab === 'spectators' && (isStoryteller || isSpectator) && (
              <div key="spectators" className="wt-tab-content">
                <SpectatorChatPanel
                  youId={youId}
                  spectators={state.spectators || []}
                  messages={state.spectatorChat || []}
                  canSeeGrim={canSeeGrim}
                  grimRequested={spectatorGrimRequested}
                  onRequestGrim={isSpectator ? () => send({ type: 'request_grim' }) : undefined}
                  onSend={(body) => send({ type: 'send_spectator_chat', body })}
                />
              </div>
            )}

          {sideTab === 'sheet' && (
            <div key="sheet" className="wt-tab-content" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {hearthShadowMode && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                  {(['hearth', 'shadow'] as GameSlot[]).map((slot) => {
                    const theme = HEARTH_SHADOW_THEMES[slot];
                    const isSelected = effectiveSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setActiveGameSlot(slot)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.3rem',
                          padding: '0.38rem 0.5rem',
                          borderRadius: '8px',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          background: isSelected ? theme.bgStrong : 'rgba(18, 14, 12, 0.72)',
                          border: `1px solid ${isSelected ? theme.accent : 'var(--border-subtle)'}`,
                          color: isSelected ? theme.bright : 'var(--text-secondary)',
                        }}
                      >
                        {slot === 'hearth' ? <Sun size={12} /> : <Moon size={12} />}
                        {theme.label} Script
                      </button>
                    );
                  })}
                </div>
              )}
              {effectiveSlot === 'shadow' && (!state.shadow?.script?.roles?.length) && (
                <div
                  style={{
                    padding: '0.85rem 0.75rem',
                    borderRadius: '9px',
                    border: `1px dashed ${HEARTH_SHADOW_THEMES.shadow.border}`,
                    background: HEARTH_SHADOW_THEMES.shadow.bgTint,
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                    alignItems: 'center',
                  }}
                >
                  <div style={{ fontSize: '0.8rem', color: '#dce8ff', fontWeight: 600 }}>
                    No Shadow Script Loaded Yet
                  </div>
                  {isStoryteller && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{
                        borderColor: HEARTH_SHADOW_THEMES.shadow.border,
                        background: HEARTH_SHADOW_THEMES.shadow.bgStrong,
                        color: '#dce8ff',
                      }}
                      onClick={() => {
                        setScriptLoaderSlot('shadow');
                        setShowScriptLoader(true);
                      }}
                    >
                      <Moon size={12} /> Load Shadow Script...
                    </button>
                  )}
                </div>
              )}
              {groupedRoles.map(({ team, roles }) => (
                <div key={team}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.72rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                      fontWeight: 700,
                      color: TEAM_COLORS[team],
                      marginBottom: '0.4rem',
                    }}
                  >
                    <span className="team-dot" style={{ background: TEAM_COLORS[team] }} />
                    {TEAM_LABELS[team]}s
                  </div>
                  {compactScriptDrawer ? (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                        gap: '0.45rem',
                        justifyItems: 'center',
                      }}
                    >
                      {roles.map((r) => {
                        const isMyth = r.team === 'myth';
                        const isMythActive = isMyth && activeMythIds.has(r.id);
                        const canToggleMyth = isMyth && isStoryteller;
                        return (
                          <RoleTooltip
                            key={r.id}
                            role={r}
                            subtitle={
                              isMyth
                                ? isMythActive
                                  ? canToggleMyth
                                    ? 'Active Myth (click to deactivate)'
                                    : 'Active Myth'
                                  : canToggleMyth
                                  ? 'Click token to activate Myth'
                                  : undefined
                                : undefined
                            }
                            showStorytellerMeta={isStoryteller}
                          >
                            {canToggleMyth ? (
                              <button
                                type="button"
                                aria-label={`${r.name}${isMythActive ? ' (Active Myth)' : ''}`}
                                aria-pressed={isMythActive}
                                onClick={() => send({ type: 'toggle_myth', roleId: r.id })}
                                style={{
                                  position: 'relative',
                                  padding: 0,
                                  border: 'none',
                                  background: 'transparent',
                                  cursor: 'pointer',
                                  borderRadius: '999px',
                                  boxShadow: isMythActive
                                    ? '0 0 0 2px var(--accent-brass), 0 0 12px rgba(196, 152, 82, 0.5)'
                                    : undefined,
                                }}
                              >
                                <RoleIcon role={r} diameter={64} showName />
                                {isMythActive && (
                                  <span
                                    aria-hidden="true"
                                    style={{
                                      position: 'absolute',
                                      top: -2,
                                      right: -2,
                                      width: 12,
                                      height: 12,
                                      borderRadius: '999px',
                                      background: '#c49852',
                                      border: '2px solid var(--bg-surface)',
                                    }}
                                  />
                                )}
                              </button>
                            ) : (
                              <div
                                tabIndex={0}
                                aria-label={r.name}
                                style={{
                                  position: 'relative',
                                  borderRadius: '999px',
                                  cursor: 'help',
                                  boxShadow: isMythActive
                                    ? '0 0 0 2px var(--accent-brass), 0 0 12px rgba(196, 152, 82, 0.5)'
                                    : undefined,
                                }}
                              >
                                <RoleIcon role={r} diameter={64} showName />
                                {isMythActive && (
                                  <span
                                    aria-hidden="true"
                                    style={{
                                      position: 'absolute',
                                      top: -2,
                                      right: -2,
                                      width: 12,
                                      height: 12,
                                      borderRadius: '999px',
                                      background: '#c49852',
                                      border: '2px solid var(--bg-surface)',
                                    }}
                                  />
                                )}
                              </div>
                            )}
                          </RoleTooltip>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      {roles.map((r) => (
                        <div
                          key={r.id}
                          style={{
                            display: 'flex',
                            gap: '0.55rem',
                            alignItems: 'flex-start',
                            padding: '0.45rem 0.5rem',
                            borderRadius: '7px',
                            background: 'rgba(212, 195, 160, 0.04)',
                            border: '1px solid rgba(212, 195, 160, 0.06)',
                          }}
                        >
                          <RoleIcon role={r} size={18} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                              <span style={{ fontWeight: 600, fontSize: '0.84rem' }}>{r.name}</span>
                              {r.team === 'myth' && isStoryteller && (
                                <button
                                  type="button"
                                  className={`btn btn-sm ${activeMythIds.has(r.id) ? 'btn-primary' : ''}`}
                                  style={{ fontSize: '0.64rem', padding: '0.12rem 0.42rem' }}
                                  onClick={() => send({ type: 'toggle_myth', roleId: r.id })}
                                >
                                  {activeMythIds.has(r.id) ? 'Active' : 'Activate'}
                                </button>
                              )}
                              {r.team === 'myth' && !isStoryteller && activeMythIds.has(r.id) && (
                                <span className="badge" style={{ fontSize: '0.62rem', color: '#e6cfa3', borderColor: 'var(--border-brass)' }}>
                                  Active
                                </span>
                              )}
                            </div>
                            <div className="serif-body" style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.32 }}>
                              {r.ability}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {/* Script Jinxes (Role-Pair Rules) */}
              {activeState.script.jinxes && activeState.script.jinxes.length > 0 && (
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.72rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                      fontWeight: 700,
                      color: '#e6cfa3',
                      marginBottom: '0.4rem',
                    }}
                  >
                    <span className="team-dot" style={{ background: '#c49852' }} />
                    Script Jinxes ({activeState.script.jinxes.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.42rem' }}>
                    {activeState.script.jinxes.map((jx, idx) => {
                      const r1 = roleMap.get(jx.role1);
                      const r2 = roleMap.get(jx.role2);
                      const bothInPlay =
                        canSeeGrim &&
                        inPlayRoleIds.has(jx.role1) &&
                        inPlayRoleIds.has(jx.role2);
                      return (
                        <div
                          key={`${jx.role1}-${jx.role2}-${idx}`}
                          style={{
                            padding: '0.48rem 0.55rem',
                            borderRadius: '7px',
                            background: bothInPlay
                              ? 'rgba(196, 152, 82, 0.14)'
                              : 'rgba(212, 195, 160, 0.045)',
                            border: `1px solid ${
                              bothInPlay ? 'var(--border-brass)' : 'rgba(212, 195, 160, 0.1)'
                            }`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.28rem',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem', fontSize: '0.8rem', fontWeight: 600, color: '#f2e6cf', flexWrap: 'wrap' }}>
                              <RoleTooltip role={r1} showStorytellerMeta={isStoryteller}>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', cursor: r1 ? 'help' : undefined }}>
                                  {r1 && <RoleIcon role={r1} size={15} />}
                                  <span>{r1?.name || jx.role1}</span>
                                </span>
                              </RoleTooltip>
                              <span style={{ color: '#c49852' }}>+</span>
                              <RoleTooltip role={r2} showStorytellerMeta={isStoryteller}>
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', cursor: r2 ? 'help' : undefined }}>
                                  {r2 && <RoleIcon role={r2} size={15} />}
                                  <span>{r2?.name || jx.role2}</span>
                                </span>
                              </RoleTooltip>
                            </div>
                            {bothInPlay && (
                              <span
                                className="badge"
                                style={{
                                  fontSize: '0.6rem',
                                  color: '#f2e6cf',
                                  background: 'var(--accent-brass-dim)',
                                  borderColor: 'var(--border-brass)',
                                }}
                              >
                                In Play
                              </span>
                            )}
                          </div>
                          <div className="serif-body" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.32 }}>
                            {jx.reason}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {sideTab === 'history' && (
            <div key="history" className="wt-tab-content" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {hearthShadowMode && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                  {(['hearth', 'shadow'] as GameSlot[]).map((slot) => {
                    const theme = HEARTH_SHADOW_THEMES[slot];
                    const isSelected = effectiveSlot === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setActiveGameSlot(slot)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.3rem',
                          padding: '0.35rem 0.5rem',
                          borderRadius: '8px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          background: isSelected ? theme.bgStrong : 'rgba(18, 14, 12, 0.72)',
                          border: `1px solid ${isSelected ? theme.accent : 'var(--border-subtle)'}`,
                          color: isSelected ? theme.bright : 'var(--text-secondary)',
                        }}
                      >
                        {slot === 'hearth' ? <Sun size={11} /> : <Moon size={11} />}
                        {theme.label} Votes
                      </button>
                    );
                  })}
                </div>
              )}
              {isStoryteller && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                    padding: '0.4rem 0.55rem',
                    borderRadius: '7px',
                    background: 'rgba(212, 195, 160, 0.05)',
                    border: '1px solid rgba(212, 195, 160, 0.12)',
                    fontSize: '0.73rem',
                  }}
                >
                  <span style={{ color: tableVisibility.showVoteHistory ? '#a5c79b' : '#f2b8ad' }}>
                    {!tableVisibility.showVoteHistory
                      ? 'Hidden from players'
                      : !tableVisibility.showVoterNames
                      ? 'Totals only for players'
                      : 'Visible to players'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.14rem 0.45rem', fontSize: '0.68rem' }}
                    onClick={() => setShowVisibilityModal(true)}
                  >
                    <Eye size={11} /> Visibility
                  </button>
                </div>
              )}

              {!canSeeGrim && !tableVisibility.showVoteHistory ? (
                <div
                  style={{
                    padding: '0.75rem 0.65rem',
                    borderRadius: '8px',
                    border: '1px dashed rgba(212, 195, 160, 0.2)',
                    fontSize: '0.8rem',
                    color: 'var(--text-secondary)',
                    textAlign: 'center',
                  }}
                >
                  Vote history is hidden by the Storyteller for this table.
                </div>
              ) : activeState.voteHistory.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>No locked votes yet.</div>
              ) : (
                activeState.voteHistory.map((v, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '0.55rem 0.65rem',
                      borderRadius: '7px',
                      background: 'rgba(212, 195, 160, 0.045)',
                      border: '1px solid rgba(212, 195, 160, 0.08)',
                      fontSize: '0.8rem',
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>
                      Day {v.day}: {v.nominator} → {v.nominee} ({v.votes})
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                      {!canSeeGrim && !tableVisibility.showVoterNames
                        ? v.votes > 0
                          ? 'Voter names hidden by Storyteller'
                          : 'No votes'
                        : v.voters.length > 0
                        ? v.voters.join(', ')
                        : 'No votes'}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
          </div>
        </aside>

        <RoomVideoGrid
          media={media}
          youId={youId}
          voicePresence={state.voicePresence}
          roomChat={state.roomChat}
          onSendRoomChat={(roomId, body) => send({ type: 'send_room_chat', roomId, body })}
          players={state.players}
          roles={allTableRoles}
          isStoryteller={isStoryteller}
          canSeeGrim={canSeeGrim}
          isSpectator={isSpectator}
          grimRevealed={Boolean(state.grimRevealed)}
          playerGuesses={playerGuesses}
          onSelectPlayer={!isSpectator ? handleSelectPlayer : undefined}
          hostUserId={state.hostUserId}
          hostName={state.hostName}
          hostAvatarUrl={state.hostAvatarUrl}
          hostSpeakingColor={state.hostSpeakingColor}
          coHost={state.coHost}
          coHosts={allCoHosts}
          inviteTargets={!isSpectator ? roomVideoInviteTargets : []}
          onOpenInviteModal={!isSpectator ? () => setShowInviteToRoomModal(true) : undefined}
          onKickFromRoom={
            isStoryteller
              ? (targetId) => send({ type: 'kick_from_voice_room', targetId })
              : undefined
          }
          followingPlayerName={followedPlayer?.name}
          onStopFollowing={followedPlayer ? () => handleFollowPlayer(null) : undefined}
          open={inBreakoutRoom}
          minimized={videoGridDismissed}
          onToggleMinimize={() => setVideoGridDismissed((v) => !v)}
          onLeaveRoom={() => {
            setFollowedPlayerId(null);
            setVideoGridDismissed(false);
            void media.switchRoom('town-square');
          }}
        />
      </main>

      <TableBanners
        isStoryteller={isStoryteller}
        hostName={state.hostName}
        stTitle={stTitle}
        pendingGrimRequests={pendingGrimRequests}
        promptResponseToasts={promptResponseToasts}
        onDismissPromptResponseToast={dismissPromptResponseToast}
        townRecallBanner={townRecallBanner}
        onDismissTownRecall={() => setTownRecallBanner(false)}
        canReturnToTown={media.joined && media.activeRoom !== 'town-square'}
        onReturnToTown={() => {
          void media.switchRoom('town-square');
          setTownRecallBanner(false);
        }}
        incomingVoiceJoinRequests={incomingVoiceJoinRequests}
        incomingVoiceInvites={incomingVoiceInvites}
        seatMoveRequests={state.seatMoveRequests || []}
        onAcceptVoiceInvite={(inv) => {
          setVideoGridDismissed(false);
          void media
            .join(inv.roomId as VoiceRoomId)
            .finally(() => send({ type: 'dismiss_voice_invite', targetId: inv.id }));
        }}
        send={send}
      />

      <ScriptLoaderModal
        open={showScriptLoader}
        currentScriptId={scriptLoaderSlot === 'shadow' ? (state.shadow?.script?.id || '') : state.script.id}
        onClose={() => setShowScriptLoader(false)}
        onSelectScript={handleScriptChange}
      />
      <NightOrderModal
        open={showNightOrder}
        roles={activeState.script.roles}
        jinxes={activeState.script.jinxes}
        players={activeState.players}
        notices={(state.notices || []).filter((n) => (n.gameSlot === 'shadow' ? 'shadow' : 'hearth') === effectiveSlot)}
        nightCompletedSteps={activeState.nightCompletedSteps}
        dayNumber={activeState.dayNumber}
        isStoryteller={isStoryteller}
        hearthShadowMode={hearthShadowMode}
        activeGameSlot={effectiveSlot}
        hearthScriptName={state.script.name}
        shadowScriptName={state.shadow?.script?.roles?.length ? state.shadow.script.name : 'No Script'}
        onChangeGameSlot={setActiveGameSlot}
        onClose={() => setShowNightOrder(false)}
        onToggleNightStepCompleted={(roleId, night, completed) =>
          send({
            type: 'toggle_night_step_completed',
            gameSlot: effectiveSlot,
            roleId,
            night,
            completed,
          })
        }
        onSendNotice={(payload) =>
          send({
            type: 'send_player_notice',
            gameSlot: effectiveSlot,
            targetId: payload.targetId,
            roleId: payload.roleId,
            title: payload.title,
            body: payload.body,
            roleIds: payload.roleIds,
            playerIds: payload.playerIds,
            promptKind: payload.promptKind,
            promptCount: payload.promptCount,
          })
        }
        onSendGrimoireReveal={(payload) =>
          send({
            type: 'send_grimoire_reveal',
            gameSlot: effectiveSlot,
            targetId: payload.targetId,
            roleId: payload.roleId,
            title: payload.title,
            body: payload.body,
          })
        }
      />
      <PlayerNoticeModal
        notice={activeNotice}
        roles={
          activeNotice?.gameSlot === 'shadow' && state.shadow?.script?.roles
            ? state.shadow.script.roles
            : state.script.roles
        }
        players={activeNotice?.gameSlot === 'shadow' && shadowStateProjected ? shadowStateProjected.players : state.players}
        hearthShadowMode={hearthShadowMode}
        onClose={() => setActiveNotice(null)}
        onRespond={(payload) =>
          send({
            type: 'respond_player_notice',
            noticeId: payload.noticeId,
            playerIds: payload.playerIds,
            roleIds: payload.roleIds,
            choice: payload.choice,
          })
        }
      />
      <UserPreferencesModal
        open={showPreferences}
        title="Preferences"
        subtitle={
          isStoryteller
            ? 'Changes update this active table immediately for everyone.'
            : 'Changes update your seat and voice controls immediately.'
        }
        initialValues={{
          displayName:
            (isStoryteller ? state.hostName : you?.name) ||
            user?.displayName ||
            playerName,
          pronouns:
            you?.pronouns ??
            myPronounsDraft ??
            user?.pronouns ??
            localStorage.getItem('wt_pronouns') ??
            '',
          pttKey: media.pttKey || user?.pttKey || 'KeyV',
          nominationPointer: isStoryteller
            ? state.pointerStyle || (user && !user.isGuest ? user.nominationPointer : undefined) || localPointerStyle
            : (user && !user.isGuest ? user.nominationPointer : undefined) || localPointerStyle,
          pointerPreference:
            (user && !user.isGuest ? user.pointerPreference : undefined) || localPointerPreference,
          tableTheme: user?.tableTheme || 'parchment_wax',
          tokenArtStyle: (user && !user.isGuest ? user.tokenArtStyle : undefined) || getTokenArtStyle(),
          whisperTrailStyle,
          avatarUrl:
            (user && !user.isGuest ? user.avatarUrl : undefined) || loadLocalBaseAvatarUrl(),
          waxSealColor: user?.waxSealColor || 'crimson',
          speakingColor: user?.speakingColor || 'amber',
          nameplateTheme:
            (user && !user.isGuest ? user.nameplateTheme : undefined) ||
            ((localStorage.getItem('wt_nameplate_theme') as typeof user extends { nameplateTheme?: infer T } ? T : never) || 'none'),
          nameplateStyle:
            (user && !user.isGuest ? user.nameplateStyle : undefined) ||
            ((localStorage.getItem('wt_nameplate_style') as typeof user extends { nameplateStyle?: infer S } ? S : never) || 'halo'),
          keybinds: activeKeybinds,
        }}
        showPointerOption={isStoryteller || !!user?.canHost}
        hasPro={!!user?.hasPro}
        isGuest={!user || user.isGuest}
        busy={prefsBusy}
        error={prefsError}
        onClose={() => setShowPreferences(false)}
        onSave={handleSavePreferences}
      />
      <ConfirmModal config={confirmDialog} onClose={() => setConfirmDialog(null)} />
      {voiceIdlePrompt && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 82 }}
          onClick={() => {
            if (voiceIdlePrompt === 'disconnected') {
              setVoiceIdlePrompt(null);
            }
          }}
        >
          <div
            className="modal-panel"
            style={{
              maxWidth: '430px',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.9rem',
              borderColor: 'var(--border-brass)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem' }}>
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.2rem', color: '#f2e6cf' }}>
                {voiceIdlePrompt === 'warning' ? 'Still Playing?' : 'Voice Disconnected'}
              </h2>
              {voiceIdlePrompt === 'disconnected' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setVoiceIdlePrompt(null)}
                  aria-label="Close"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <p
              className="serif-body"
              style={{
                margin: 0,
                fontSize: '0.98rem',
                lineHeight: 1.5,
                color: 'var(--text-secondary)',
              }}
            >
              {voiceIdlePrompt === 'warning'
                ? 'This table has been quiet for a while, so voice & video will disconnect soon to save resources. Anyone at the table can extend the session by 30 minutes.'
                : 'Voice & video disconnected after 30 minutes of table inactivity. Your game table is still open whenever you are ready to rejoin.'}
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.2rem' }}>
              {voiceIdlePrompt === 'warning' ? (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setVoiceIdlePrompt(null);
                      void media.leave();
                    }}
                  >
                    Leave Voice
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      send({ type: 'extend_voice_session' });
                      setVoiceIdlePrompt(null);
                    }}
                  >
                    Extend 30 Minutes
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setVoiceIdlePrompt(null)}
                  >
                    Stay Without Voice
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setVoiceIdlePrompt(null);
                      void media.join('town-square');
                    }}
                  >
                    Rejoin Voice
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {isStoryteller && (
        <StorytellerSeatModal
          player={selectedPlayer}
          players={activeState.players}
          scriptRoles={activeState.script.roles}
          availableWanderers={availableWanderers}
          roleMap={roleMap}
          scriptStatuses={activeState.script.statuses}
          phase={state.phase}
          nightMasks={activeState.nightMasks}
          activeMythIds={activeMythIds}
          isPrimaryHost={isPrimaryHost && canAddMoreCoHosts}
          confirmOpen={Boolean(confirmDialog)}
          hearthShadowMode={hearthShadowMode}
          activeGameSlot={effectiveSlot}
          onChangeGameSlot={setActiveGameSlot}
          onClose={() => setSelectedPlayerId(null)}
          onSelectPlayerId={(id) => setSelectedPlayerId(id)}
          onAssignRole={(targetId, roleId, externalRole) =>
            send({
              type: 'assign_role',
              gameSlot: effectiveSlot,
              targetId,
              roleId,
              ...(externalRole ? { role: externalRole } : {}),
            })
          }
          onSetAlignment={(targetId, alignment) =>
            send({ type: 'set_alignment', gameSlot: effectiveSlot, targetId, alignment })
          }
          onSetPerceivedRole={(targetId, perceivedRoleId) =>
            send({ type: 'set_perceived_role', gameSlot: effectiveSlot, targetId, perceivedRoleId })
          }
          onToggleDead={(targetId) => send({ type: 'toggle_dead', gameSlot: effectiveSlot, targetId })}
          onToggleGhostVote={(targetId) => send({ type: 'toggle_ghost_vote', gameSlot: effectiveSlot, targetId })}
          onToggleDeparted={(targetId) => send({ type: 'toggle_departed', gameSlot: effectiveSlot, targetId })}
          onToggleSilentWitness={(targetId) => send({ type: 'toggle_silent_witness', gameSlot: effectiveSlot, targetId })}
          onToggleRevealSeat={(target) => {
            if (!target.roleRevealed && !activeState.winner) {
              setConfirmDialog({
                title: `Reveal ${target.name}'s ${hearthShadowMode ? `${activeSlotTheme.label} ` : ''}Role?`,
                message: `This will reveal ${target.name}'s ${hearthShadowMode ? `${activeSlotTheme.label} ` : ''}role token to every player at the table. Storyteller reminders and notes stay private.`,
                confirmLabel: 'Reveal Token',
                tone: 'primary',
                onConfirm: () => send({ type: 'toggle_reveal_seat', gameSlot: effectiveSlot, targetId: target.id }),
              });
              return;
            }
            send({ type: 'toggle_reveal_seat', gameSlot: effectiveSlot, targetId: target.id });
          }}
          onSendGrimoirePeek={(targetId) =>
            send({
              type: 'send_grimoire_reveal',
              gameSlot: effectiveSlot,
              targetId,
              title: `${hearthShadowMode ? `${activeSlotTheme.label} ` : ''}Grimoire Peek · Night ${activeState.dayNumber}`,
            })
          }
          onStartNomination={(nominatorId, nomineeId) => {
            const payload: Record<string, unknown> = {
              type: 'start_nomination',
              gameSlot: effectiveSlot,
              nomineeId,
            };
            if (nominatorId) {
              payload.nominatorId = nominatorId;
            }
            send(payload);
          }}
          onStartNominationPick={(anchorId, anchorRole) => {
            setNominationPick({ anchorId, anchorRole });
            setRightPanelPinned(false);
          }}
          onAddReminder={(targetId, token) =>
            send({
              type: 'add_reminder',
              gameSlot: effectiveSlot,
              targetId,
              label: token.label,
              color: token.color,
              iconKey: token.iconKey,
              roleId: token.roleId,
              isCustom: token.isCustom,
            })
          }
          onRemoveReminder={(targetId, reminderId) =>
            send({
              type: 'remove_reminder',
              gameSlot: effectiveSlot,
              targetId,
              reminderId,
            })
          }
          onVacateSeat={(target) => {
            setConfirmDialog({
              title: `Remove ${target.name} from Seat?`,
              message: `${target.name} will be unseated, while Seat ${target.seat + 1} stays in the circle with its role, death state, and reminders intact for the next player who joins.`,
              confirmLabel: 'Remove Player (Keep Seat)',
              tone: 'primary',
              onConfirm: () => {
                send({ type: 'vacate_seat', targetId: target.id, ban: false });
                setSelectedPlayerId(null);
              },
            });
          }}
          onRemoveSeat={(target) => {
            setConfirmDialog({
              title: target.isEmpty
                ? `Remove Seat ${target.seat + 1}?`
                : `Remove Seat ${target.seat + 1} (${target.name})?`,
              message: target.isEmpty
                ? `Delete Seat ${target.seat + 1} from the Town Circle? Remaining seats will shift to close the gap.`
                : `Remove ${target.name} and delete Seat ${target.seat + 1} from the circle? They can still rejoin later if they reconnect.`,
              confirmLabel: 'Remove Seat',
              tone: 'danger',
              onConfirm: () => {
                send({ type: 'remove_seat', targetId: target.id, ban: false });
                setSelectedPlayerId(null);
              },
            });
          }}
          onKickBan={(target) => {
            setConfirmDialog({
              title: `Kick & Ban ${target.name}?`,
              message: `${target.name} will be disconnected immediately and blocked from rejoining table ${code}. Seat ${target.seat + 1} will remain open with its role and reminders intact.`,
              confirmLabel: 'Kick & Ban',
              tone: 'danger',
              onConfirm: () => {
                send({ type: 'vacate_seat', targetId: target.id, ban: true });
                setSelectedPlayerId(null);
              },
            });
          }}
          onPromoteCoStoryteller={(target) => {
            setConfirmDialog({
              title: `Make ${target.name} a Storyteller?`,
              message: `${target.name} will leave their seat and share full Grimoire controls with you (no paid Storyteller tier required).`,
              confirmLabel: 'Make Storyteller',
              tone: 'primary',
              onConfirm: () => {
                send({ type: 'promote_co_storyteller', targetId: target.id });
                setSelectedPlayerId(null);
              },
            });
          }}
          canInviteToRoom={Boolean(
            selectedPlayer &&
              !selectedPlayer.isEmpty &&
              roomVideoInviteTargets.some((t) => t.id === selectedPlayer.id)
          )}
          inviteRoomLabel={
            media.joined && media.activeRoom !== 'town-square'
              ? formatVoiceRoomLabel(media.activeRoom)
              : undefined
          }
          onInviteToRoom={handleInviteToRoom}
          onWhisperPlayer={handleWhisperPlayer}
        />
      )}
      <RoleGuessModal
        player={guessTarget}
        isSelf={!!guessTarget && guessTarget.id === youId}
        roles={activeState.script.roles}
        scriptStatuses={activeState.script.statuses}
        currentGuess={guessTarget ? activePlayerGuesses[guessTarget.id] : undefined}
        reminders={guessTarget ? activePlayerReminders[guessTarget.id] || [] : []}
        onClose={() => setGuessTarget(null)}
        onSave={handleSaveGuess}
        onAddReminder={handleAddPlayerReminder}
        onRemoveReminder={handleRemovePlayerReminder}
        canInviteToRoom={Boolean(
          !isSpectator &&
            guessTarget &&
            guessTarget.id !== youId &&
            roomVideoInviteTargets.some((t) => t.id === guessTarget.id)
        )}
        inviteRoomLabel={
          media.joined && media.activeRoom !== 'town-square'
            ? formatVoiceRoomLabel(media.activeRoom)
            : undefined
        }
        onInviteToRoom={!isSpectator ? handleInviteToRoom : undefined}
      />

      <InviteToRoomModal
        open={showInviteToRoomModal && !isSpectator}
        roomLabel={
          media.joined && media.activeRoom === 'sanctum' && isStoryteller
            ? 'Pull Into Sanctum'
            : media.joined && media.activeRoom !== 'town-square'
              ? `Invite to ${formatVoiceRoomLabel(media.activeRoom)}`
              : state.phase === 'night'
                ? isStoryteller
                  ? 'Start Private Night Call'
                  : 'Call Storyteller'
                : 'Invite to Private Room'
        }
        subtitle={
          media.joined && media.activeRoom === 'sanctum' && isStoryteller
            ? 'Sanctum calls stay hidden from Town.'
            : media.joined && media.activeRoom !== 'town-square'
              ? `Ring anyone at the table to join ${formatVoiceRoomLabel(media.activeRoom)}.`
              : 'Select someone to start a private voice and video room.'
        }
        targets={roomVideoInviteTargets}
        alreadyInRoomIds={
          media.joined && media.activeRoom !== 'town-square'
            ? media.configured
              ? media.connectedIds
              : new Set(
                  Object.entries(state.voicePresence || {})
                    .filter(([, rid]) => rid === media.activeRoom)
                    .map(([uid]) => uid)
                )
            : undefined
        }
        onInvite={handleInviteToRoom}
        onClose={() => setShowInviteToRoomModal(false)}
      />

      <EndGameModal
        open={showEndGameModal && isStoryteller}
        winner={activeState.winner}
        revealOnEnd={revealOnEnd}
        onRevealOnEndChange={setRevealOnEnd}
        onDeclareWinner={(winner, reveal) =>
          send(
            reveal !== undefined
              ? { type: 'declare_winner', gameSlot: effectiveSlot, winner, reveal }
              : { type: 'declare_winner', gameSlot: effectiveSlot, winner }
          )
        }
        onClose={() => setShowEndGameModal(false)}
      />

      <CustomBagModal
        open={showCustomBag && isStoryteller}
        scriptName={hearthShadowMode ? `${activeSlotTheme.label}: ${activeState.script.name}` : activeState.script.name}
        roles={activeState.script.roles}
        players={activeState.players}
        distributions={activeState.script.distributions}
        onClose={() => setShowCustomBag(false)}
        onDeal={({ assignments, roleIds, perceivedRoles, openBluffsAfter }) => {
          send({
            type: 'deal_custom_bag',
            gameSlot: effectiveSlot,
            assignments,
            roleIds,
            perceivedRoles,
          });
          setShowCustomBag(false);
          if (openBluffsAfter) {
            setShowBluffPicker(true);
          }
        }}
      />

      <BluffPickerModal
        open={showBluffPicker && isStoryteller}
        roles={activeState.script.roles}
        players={activeState.players}
        currentBluffs={activeState.bluffs || []}
        onClose={() => setShowBluffPicker(false)}
        onSave={({ bluffs, targetIds, title, body }) => {
          send({
            type: 'update_bluffs',
            gameSlot: effectiveSlot,
            bluffs,
            targetIds,
            title,
            body,
          });
        }}
      />

      <NominationModal
        open={showNominationModal && isStoryteller}
        players={activeState.players}
        activeNomination={state.nomination}
        nominatorId={nominationNominatorId}
        nomineeId={nominationNomineeId}
        onNominatorChange={setNominationNominatorId}
        onNomineeChange={setNominationNomineeId}
        onStartNomination={(nomineeId, nominatorId) => {
          const payload: Record<string, unknown> = {
            type: 'start_nomination',
            gameSlot: effectiveSlot,
            nomineeId,
          };
          if (nominatorId) {
            payload.nominatorId = nominatorId;
          }
          send(payload);
        }}
        onClose={() => setShowNominationModal(false)}
      />

      <TableVisibilityModal
        open={showVisibilityModal && isStoryteller}
        visibility={tableVisibility}
        hearthShadowMode={hearthShadowMode}
        hearthScriptName={state.script.name}
        shadowScriptName={state.shadow?.script?.roles?.length ? state.shadow.script.name : undefined}
        shadowNominationActive={Boolean(state.nomination?.active && state.nomination.gameSlot === 'shadow')}
        onToggleHearthShadow={handleToggleHearthShadow}
        onLoadShadowScript={() => {
          setScriptLoaderSlot('shadow');
          setShowScriptLoader(true);
        }}
        onUpdate={updateTableVisibility}
        onClose={() => setShowVisibilityModal(false)}
      />

      <SeatWandererModal
        target={isStoryteller ? seatWandererTarget : null}
        availableWanderers={availableWanderers}
        roleMap={roleMap}
        roleId={seatWandererRoleId}
        alignment={seatWandererAlignment}
        onRoleIdChange={setSeatWandererRoleId}
        onAlignmentChange={setSeatWandererAlignment}
        onConfirm={(targetId, chosenRole, alignment) =>
          send({
            type: 'seat_spectator_as_wanderer',
            targetId,
            roleId: chosenRole.id,
            role: chosenRole,
            alignment,
          })
        }
        onClose={() => setSeatWandererTarget(null)}
      />

      {isStoryteller && (
        <FairCoinPickerModal
          open={showFairCoinPicker}
          onClose={() => setShowFairCoinPicker(false)}
          onCast={(kind, sides, label) =>
            send({ type: 'cast_lot', lotKind: kind, lotSides: sides, title: label })
          }
        />
      )}

      {showFairCoinOverlay && state.lastLot && (
        <FairCoinOverlay
          lot={state.lastLot}
          isStoryteller={isStoryteller}
          onClose={() => setShowFairCoinOverlay(false)}
          onRecast={(kind, sides, label) =>
            send({ type: 'cast_lot', lotKind: kind, lotSides: sides, title: label })
          }
          onOpenPicker={() => setShowFairCoinPicker(true)}
          onClearForTable={() => send({ type: 'clear_lot' })}
        />
      )}

      {isStoryteller && (
        <TableTimerPickerModal
          kind={timerPickerKind}
          onClose={() => setTimerPickerKind(null)}
          onStart={(kind, durationSec, label) =>
            send({ type: 'start_table_timer', timerKind: kind, durationSec, title: label })
          }
        />
      )}

      {showOpenGraveOverlay && state.openGraveReveal && (
        <OpenGraveOverlay
          reveal={state.openGraveReveal}
          role={roleMap.get(state.openGraveReveal.roleId)}
          isStoryteller={isStoryteller}
          onClose={() => setShowOpenGraveOverlay(false)}
          onClearForTable={() => send({ type: 'clear_open_grave' })}
        />
      )}

      {showLeaveConfirm && (
        <div className="modal-backdrop" onClick={() => setShowLeaveConfirm(false)}>
          <div
            className="modal-panel"
            style={{ maxWidth: isStoryteller ? '450px' : '400px', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="display-title" style={{ margin: 0, fontSize: '1.25rem' }}>
              {isStoryteller ? `Leave Table ${code}?` : `Leave Table ${code}?`}
            </h2>
            {isStoryteller ? (
              <>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  Choose whether to vacate your {stTitle} seat (keeping the room open so{' '}
                  {isPrimaryHost && allCoHosts.length > 0
                    ? `${allCoHosts[0].name} takes over`
                    : 'someone else can claim Storyteller'}
                  ), or close the room for everyone.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ justifyContent: 'center', padding: '0.5rem 0.75rem' }}
                    onClick={() => {
                      setShowLeaveConfirm(false);
                      send({ type: 'vacate_storyteller' });
                      window.setTimeout(() => onExit(), 80);
                    }}
                  >
                    <UserMinus size={14} /> Vacate {stTitle} Seat &amp; Leave (Keep Room Open)
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ justifyContent: 'center', padding: '0.5rem 0.75rem' }}
                    onClick={() => {
                      setShowLeaveConfirm(false);
                      send({ type: 'close_room' });
                      window.setTimeout(() => onExit(), 100);
                    }}
                  >
                    <X size={14} /> Close Room for Everyone
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginTop: '0.15rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setShowLeaveConfirm(false);
                      onExit();
                    }}
                    title="Leave temporarily without vacating your Storyteller seat"
                  >
                    Leave Temporarily
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setShowLeaveConfirm(false)}>
                    Stay in Game
                  </button>
                </div>
              </>
            ) : (
              <>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  You will return to the lobby. You can rejoin anytime using room code{' '}
                  <strong>{code}</strong>.
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
                  <button className="btn btn-sm" onClick={() => setShowLeaveConfirm(false)}>
                    Stay in Game
                  </button>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      setShowLeaveConfirm(false);
                      onExit();
                    }}
                  >
                    Leave Table
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
