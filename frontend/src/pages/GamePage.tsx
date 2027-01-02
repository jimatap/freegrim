import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowUpDown,
  ArrowUpRight,
  Bell,
  BellRing,
  BookOpen,
  Check,
  ChevronDown,
  Coffee,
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
  Pencil,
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
  Tag,
  Timer,
  Trophy,
  Unlock,
  UserMinus,
  UserPlus,
  Users,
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
  FloatingPanelMinimizedTray,
  FloatingPanelWindow,
  type FloatingPanelRect,
} from '../components/FloatingPanelWindow';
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
import {
  getWhisperTrailDisplayMode,
  getWhisperTrailStyle,
  saveWhisperTrailDisplayMode,
  saveWhisperTrailStyle,
  type WhisperTrailDisplayMode,
  type WhisperTrailStyle,
} from '../whisperTrail';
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
import { MiniCharacterEditorModal } from '../components/MiniCharacterEditorModal';
import { QuickRenameModal } from '../components/QuickRenameModal';
import { SpectatorChatPanel } from '../components/SpectatorChatPanel';
import { StorytellerCard } from '../components/StorytellerCard';
import { StorytellerSeatModal } from '../components/StorytellerSeatModal';
import { TownCircle, type NominationPickState, type PlayerGuess, type QuickReminderTemplate } from '../components/TownCircle';
import {
  UserPreferencesModal,
  type UserPreferencesValues,
} from '../components/UserPreferencesModal';
import { VoicePanel } from '../components/VoicePanel';
import { VoteClock } from '../components/VoteClock';
import {
  makeStorytellerBroadcastKey,
  makeThreadKey,
  WhisperPanel,
  type WhisperPanelPersistedState,
} from '../components/WhisperPanel';
import { useGameSocket } from '../hooks/useGameSocket';
import {
  createPrivateRoomId,
  formatVoiceRoomLabel,
  useMediaRoom,
  type VoiceRoomId,
} from '../hooks/useMediaRoom';
import { useTableAmbience } from '../hooks/useTableAmbience';
import {
  encodeSecretKnock,
  extractAndStripSecretKnockFromUrl,
  generateRandomSecretKnock,
  saveStoredSecretKnock,
} from '../utils/secretKnock';
import {
  playRoomInviteBell,
  playStorytellerPingChime,
  playVoteTickSound,
} from '../utils/tableSounds';
import {
  HEARTH_SHADOW_THEMES,
  applyRoleAlias,
  getAllRolesForSlot,
  getRawRolesForSlot,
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
  const { appName, voiceConfigured, voiceProviders } = useAppConfig();
  const [cfUpdateSignal, setCfUpdateSignal] = useState<{ roomId: string; nonce: number } | null>(null);
  const mediaLeaveRef = useRef<() => Promise<void>>(async () => {});
  const mediaJoinRef = useRef<(roomId: VoiceRoomId) => Promise<void>>(async () => {});
  const mediaSwitchRoomRef = useRef<(roomId: VoiceRoomId) => Promise<void>>(async () => {});
  const mediaJoinedRef = useRef(false);
  const [voiceIdlePrompt, setVoiceIdlePrompt] = useState<'warning' | 'disconnected' | null>(null);
  const voiceIdlePromptRef = useRef<'warning' | 'disconnected' | null>(null);
  voiceIdlePromptRef.current = voiceIdlePrompt;
  const [secretKnock, setSecretKnock] = useState<string>(() =>
    extractAndStripSecretKnockFromUrl(code)
  );
  const [knockDraft, setKnockDraft] = useState<string>('');
  const [knockAttemptError, setKnockAttemptError] = useState<string>('');
  const [joinAsSpectatorOverride, setJoinAsSpectatorOverride] = useState<boolean>(false);
  const [showSecretKnockPopover, setShowSecretKnockPopover] = useState<boolean>(false);
  const [secretKnockRevealed, setSecretKnockRevealed] = useState<boolean>(false);
  const [copiedKnockOnly, setCopiedKnockOnly] = useState<boolean>(false);
  const [showSecretKnockModal, setShowSecretKnockModal] = useState<boolean>(false);
  const [stKnockDraft, setStKnockDraft] = useState<string>('');
  const [stKnockScopeDraft, setStKnockScopeDraft] = useState<'all' | 'players'>('all');
  const [seatKnockModal, setSeatKnockModal] = useState<
    { mode: 'claim_seat'; targetId: string; seatNumber: number } | { mode: 'take_seat' } | null
  >(null);
  const [seatKnockInput, setSeatKnockInput] = useState<string>('');
  const [seatKnockError, setSeatKnockError] = useState<string>('');

  const {
    state,
    youId,
    isStoryteller,
    isSpectator,
    wsStatus,
    kickedReason,
    connectionError,
    authExpired,
    secretKnockRequired,
    secretKnockScope,
    retryConnect,
    send,
  } = useGameSocket({
    code,
    playerName,
    playerPronouns: playerPronouns || user?.pronouns || localStorage.getItem('wt_pronouns') || '',
    asHost,
    asSpectator: asSpectator || joinAsSpectatorOverride,
    coHostToken,
    secretKnock,
    playerId,
    onKicked: () => {
      void mediaLeaveRef.current();
    },
    onSecretKnockError: (message) => {
      setSeatKnockError(message);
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
    onVoiceInviteAccepted: (roomId) => {
      const targetRoom = roomId as VoiceRoomId;
      void (mediaJoinedRef.current
        ? mediaSwitchRoomRef.current(targetRoom)
        : mediaJoinRef.current(targetRoom));
    },
    onCFVoiceUpdate: (roomId) => {
      setCfUpdateSignal((prev) => ({ roomId, nonce: (prev?.nonce ?? 0) + 1 }));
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

  // Auto-close the spectator seat Secret Knock modal once verified or seated.
  useEffect(() => {
    if (!seatKnockModal) return;
    if (!isSpectator || !state?.needsSecretKnockForSeat) {
      if (seatKnockInput.trim()) {
        saveStoredSecretKnock(code, seatKnockInput.trim());
      }
      setSeatKnockModal(null);
      setSeatKnockInput('');
      setSeatKnockError('');
    }
  }, [seatKnockModal, isSpectator, state?.needsSecretKnockForSeat, seatKnockInput, code]);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [showScriptLoader, setShowScriptLoader] = useState(false);
  const [showMiniCharEditor, setShowMiniCharEditor] = useState(false);
  const [showQuickRename, setShowQuickRename] = useState(false);
  const [miniCharEditorRoleId, setMiniCharEditorRoleId] = useState<string | null>(null);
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
  const [whisperTrailDisplayMode, setWhisperTrailDisplayMode] = useState<WhisperTrailDisplayMode>(() =>
    getWhisperTrailDisplayMode()
  );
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
  const [mythsCollapsed, setMythsCollapsed] = useState(false);
  const [followedPlayerId, setFollowedPlayerId] = useState<string | null>(null);
  const lastFollowSyncRef = useRef<{ playerId: string; roomId: string } | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showEndGameModal, setShowEndGameModal] = useState(false);
  const [showVisibilityModal, setShowVisibilityModal] = useState(false);
  const [showNominationModal, setShowNominationModal] = useState(false);
  const [nominationNominatorId, setNominationNominatorId] = useState('');
  const [nominationNomineeId, setNominationNomineeId] = useState('');
  const [nominationPick, setNominationPick] = useState<NominationPickState | null>(null);
  const [revealOnEnd, setRevealOnEnd] = useState(false);
  const [revealClickMode, setRevealClickMode] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmConfig | null>(null);
  const [leftPanelPinned, setLeftPanelPinned] = useState(false);
  const [leftPanelTempOpen, setLeftPanelTempOpen] = useState(false);
  const [leftPanelHovered, setLeftPanelHovered] = useState(false);
  const [leftPanelFocused, setLeftPanelFocused] = useState(false);
  const [rightPanelPinned, setRightPanelPinned] = useState(false);
  const [rightPanelTempOpen, setRightPanelTempOpen] = useState(false);
  const [rightPanelHovered, setRightPanelHovered] = useState(false);
  const [rightPanelFocused, setRightPanelFocused] = useState(false);
  // Use native DOM mouseenter/mouseleave on the drawer <aside> elements so React
  // synthetic hover events from portaled FloatingPanelWindow children never pop out the drawer.
  const leftAsideElRef = useRef<HTMLElement | null>(null);
  const leftAsideCleanupRef = useRef<(() => void) | null>(null);
  const leftAsideRef = useCallback((el: HTMLElement | null) => {
    leftAsideElRef.current = el;
    leftAsideCleanupRef.current?.();
    leftAsideCleanupRef.current = null;
    if (!el) return;
    const onEnter = () => setLeftPanelHovered(true);
    const onLeave = () => {
      setLeftPanelHovered(false);
      const active = document.activeElement as HTMLElement | null;
      const isTextField =
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);
      if (!isTextField) {
        setLeftPanelFocused(false);
        if (active && el.contains(active)) {
          active.blur();
        }
      }
    };
    el.addEventListener('mouseenter', onEnter);
    el.addEventListener('mouseleave', onLeave);
    leftAsideCleanupRef.current = () => {
      el.removeEventListener('mouseenter', onEnter);
      el.removeEventListener('mouseleave', onLeave);
    };
  }, []);
  const rightAsideElRef = useRef<HTMLElement | null>(null);
  const rightAsideCleanupRef = useRef<(() => void) | null>(null);
  const rightAsideRef = useCallback((el: HTMLElement | null) => {
    rightAsideElRef.current = el;
    rightAsideCleanupRef.current?.();
    rightAsideCleanupRef.current = null;
    if (!el) return;
    const onEnter = () => setRightPanelHovered(true);
    const onLeave = () => {
      setRightPanelHovered(false);
      const active = document.activeElement as HTMLElement | null;
      const isTextField =
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);
      if (!isTextField) {
        setRightPanelFocused(false);
        if (active && el.contains(active)) {
          active.blur();
        }
      }
    };
    el.addEventListener('mouseenter', onEnter);
    el.addEventListener('mouseleave', onLeave);
    rightAsideCleanupRef.current = () => {
      el.removeEventListener('mouseenter', onEnter);
      el.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  // Dismiss temporarily opened (non-pinned) drawers when clicking outside them on the table or pressing Escape.
  useEffect(() => {
    if (!leftPanelTempOpen && !rightPanelTempOpen) return;
    const dismissOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-testid="neighbor-whisper-bubble"]')) {
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (leftPanelTempOpen && leftAsideElRef.current && !leftAsideElRef.current.contains(target)) {
        setLeftPanelTempOpen(false);
        setLeftPanelFocused(false);
        if (active && leftAsideElRef.current.contains(active)) {
          active.blur();
        }
      }
      if (rightPanelTempOpen && rightAsideElRef.current && !rightAsideElRef.current.contains(target)) {
        setRightPanelTempOpen(false);
        setRightPanelFocused(false);
        if (active && rightAsideElRef.current.contains(active)) {
          active.blur();
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const active = document.activeElement as HTMLElement | null;
      if (leftPanelTempOpen) {
        setLeftPanelTempOpen(false);
        setLeftPanelFocused(false);
        if (active && leftAsideElRef.current?.contains(active)) {
          active.blur();
        }
      }
      if (rightPanelTempOpen) {
        setRightPanelTempOpen(false);
        setRightPanelFocused(false);
        if (active && rightAsideElRef.current?.contains(active)) {
          active.blur();
        }
      }
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [leftPanelTempOpen, rightPanelTempOpen]);
  const FLOATING_Z_BASE = 41;
  const FLOATING_Z_MAX = 49;

  const normalizeFloatingZ = (
    panels: Record<string, FloatingPanelRect>,
    topId?: string
  ): Record<string, FloatingPanelRect> => {
    const entries = Object.entries(panels);
    if (entries.length === 0) return panels;
    const ordered = [...entries].sort(([idA, a], [idB, b]) => {
      if (topId && idA === topId) return 1;
      if (topId && idB === topId) return -1;
      return (a.z || FLOATING_Z_BASE) - (b.z || FLOATING_Z_BASE);
    });
    const next: Record<string, FloatingPanelRect> = {};
    ordered.forEach(([id, rect], idx) => {
      const z = Math.min(FLOATING_Z_MAX, FLOATING_Z_BASE + idx);
      next[id] = rect.z === z ? rect : { ...rect, z };
    });
    return next;
  };

  const [undockedPanels, setUndockedPanels] = useState<Record<string, FloatingPanelRect>>(() => {
    try {
      const raw = localStorage.getItem('wt_undocked_panels_v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object'
        ? normalizeFloatingZ(parsed as Record<string, FloatingPanelRect>)
        : {};
    } catch {
      return {};
    }
  });
  const [globalAltPeek, setGlobalAltPeek] = useState(false);

  const hasVisibleFloatingPanel = useMemo(
    () => Object.values(undockedPanels).some((r) => !r.minimized && !r.collapsed),
    [undockedPanels]
  );

  useEffect(() => {
    try {
      localStorage.setItem('wt_undocked_panels_v1', JSON.stringify(undockedPanels));
    } catch {
      // ignore storage errors
    }
  }, [undockedPanels]);

  useEffect(() => {
    if (!hasVisibleFloatingPanel) {
      setGlobalAltPeek(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setGlobalAltPeek(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setGlobalAltPeek(false);
    };
    const onBlur = () => setGlobalAltPeek(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [hasVisibleFloatingPanel]);

  const isPanelUndocked = (panelId: string): boolean => Boolean(undockedPanels[panelId]);

  const focusOrRestorePanel = (panelId: string, expandIfCollapsed = false) => {
    setUndockedPanels((prev) => {
      const cur = prev[panelId];
      if (!cur) return prev;
      const maxVisibleZ = Object.values(prev).reduce(
        (m, r) => (!r.minimized ? Math.max(m, r.z || FLOATING_Z_BASE) : m),
        FLOATING_Z_BASE
      );
      const nextCollapsed = expandIfCollapsed ? false : Boolean(cur.collapsed);
      if (
        !cur.minimized &&
        Boolean(cur.collapsed) === nextCollapsed &&
        cur.z >= maxVisibleZ &&
        cur.z <= FLOATING_Z_MAX
      ) {
        return prev;
      }
      return normalizeFloatingZ(
        { ...prev, [panelId]: { ...cur, minimized: false, collapsed: nextCollapsed } },
        panelId
      );
    });
  };

  const undockPanel = (panelId: string) => {
    setUndockedPanels((prev) => {
      if (prev[panelId]) {
        return normalizeFloatingZ(
          { ...prev, [panelId]: { ...prev[panelId], minimized: false } },
          panelId
        );
      }
      const existingCount = Object.keys(prev).length;
      const isRight = panelId.startsWith('right:');
      const defaultW = panelId === 'right:sheet' ? 350 : 320;
      const defaultH = panelId === 'right:notes' ? 400 : 440;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const baseX = isRight ? Math.max(80, vw - defaultW - 84) : 84;
      const offset = (existingCount % 5) * 28;
      const x = Math.max(16, Math.min(vw - defaultW - 16, baseX + (isRight ? -offset : offset)));
      const y = Math.max(66, Math.min(vh - defaultH - 24, 78 + offset));
      return normalizeFloatingZ(
        {
          ...prev,
          [panelId]: { x, y, w: defaultW, h: defaultH, z: FLOATING_Z_MAX, minimized: false },
        },
        panelId
      );
    });
    // Switch the drawer to another docked tab on the same side if available
    if (panelId.startsWith('left:')) {
      setLeftPanelTempOpen(false);
      const leftOrder: ('role' | 'voice' | 'modifiers')[] = ['role', 'voice', 'modifiers'];
      const nextDocked = leftOrder.find((t) => `left:${t}` !== panelId && !undockedPanels[`left:${t}`]);
      if (nextDocked) setLeftTab(nextDocked);
    } else if (panelId.startsWith('right:')) {
      setRightPanelTempOpen(false);
      const rightOrder: ('sheet' | 'whispers' | 'spectators' | 'history' | 'notes' | 'bluffs')[] = [
        'sheet',
        'whispers',
        'history',
        'notes',
        'spectators',
        'bluffs',
      ];
      const nextDocked = rightOrder.find((t) => `right:${t}` !== panelId && !undockedPanels[`right:${t}`]);
      if (nextDocked) setSideTab(nextDocked);
    }
  };

  const dockPanel = (panelId: string) => {
    setUndockedPanels((prev) => {
      if (!prev[panelId]) return prev;
      const next = { ...prev };
      delete next[panelId];
      return next;
    });
    if (panelId.startsWith('left:')) {
      const tab = panelId.slice(5) as 'role' | 'voice' | 'modifiers';
      setLeftTab(tab);
    } else if (panelId.startsWith('right:')) {
      const tab = panelId.slice(6) as 'sheet' | 'whispers' | 'spectators' | 'history' | 'notes' | 'bluffs';
      setSideTab(tab);
    }
  };

  const toggleCollapsePanel = (panelId: string) => {
    setUndockedPanels((prev) => {
      const cur = prev[panelId];
      if (!cur) return prev;
      const nextCollapsed = !cur.collapsed;
      return normalizeFloatingZ(
        { ...prev, [panelId]: { ...cur, minimized: false, collapsed: nextCollapsed } },
        nextCollapsed ? undefined : panelId
      );
    });
  };

  const updateFloatingRect = (panelId: string, patch: Partial<FloatingPanelRect>) => {
    setUndockedPanels((prev) => {
      const cur = prev[panelId];
      if (!cur) return prev;
      return { ...prev, [panelId]: { ...cur, ...patch } };
    });
  };
  const [leftTab, setLeftTab] = useState<'role' | 'voice' | 'modifiers'>('role');
  const [sideTab, setSideTab] = useState<'sheet' | 'whispers' | 'spectators' | 'history' | 'notes' | 'bluffs'>(
    !asHost && asSpectator ? 'spectators' : 'sheet'
  );
  const [showBaseCounts, setShowBaseCounts] = useState(false);
  const [notebookText, setNotebookText] = useState<string>(() => {
    try {
      return localStorage.getItem(`wt_notebook_${code.toUpperCase()}`) || '';
    } catch {
      return '';
    }
  });
  const [playerBluffIds, setPlayerBluffIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`wt_player_bluffs_${code.toUpperCase()}`);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [scriptInPlayMarks, setScriptInPlayMarks] = useState<Record<string, 'in' | 'out'>>(() => {
    try {
      const raw = localStorage.getItem(`wt_script_inplay_${code.toUpperCase()}`);
      return raw ? (JSON.parse(raw) as Record<string, 'in' | 'out'>) : {};
    } catch {
      return {};
    }
  });
  const [hiddenPortraitIds, setHiddenPortraitIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(`wt_hidden_portraits_${code.toUpperCase()}`);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? new Set(parsed.filter((x): x is string => typeof x === 'string'))
        : new Set();
    } catch {
      return new Set();
    }
  });
  const toggleHidePortrait = useCallback(
    (targetId: string) => {
      setHiddenPortraitIds((prev) => {
        const next = new Set(prev);
        if (next.has(targetId)) next.delete(targetId);
        else next.add(targetId);
        try {
          localStorage.setItem(
            `wt_hidden_portraits_${code.toUpperCase()}`,
            JSON.stringify(Array.from(next))
          );
        } catch {
          // ignore storage errors
        }
        return next;
      });
    },
    [code]
  );
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [unreadSpecCount, setUnreadSpecCount] = useState(0);
  const seenWhisperIdsRef = useRef<Set<string> | null>(null);
  const seenSpecIdsRef = useRef<Set<string> | null>(null);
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
  const [coStSentToasts, setCoStSentToasts] = useState<
    Array<{
      id: string;
      senderName: string;
      targetName: string;
      title: string;
      summary: string;
      notice: PlayerNotice;
      fading: boolean;
    }>
  >([]);
  const coStSentTimersRef = useRef<Map<string, number[]>>(new Map());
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
  const [timerPickerKind, setTimerPickerKind] = useState<'dusk' | 'recess' | 'debate' | 'private' | null>(null);
  const [phaseToggleCooldown, setPhaseToggleCooldown] = useState(false);
  const [showOpenGraveOverlay, setShowOpenGraveOverlay] = useState(false);
  const ambience = useTableAmbience(Boolean(user?.hasPro));
  const [requestedWhisperKey, setRequestedWhisperKey] = useState<string | null>(null);
  const [requestedWhisperNonce, setRequestedWhisperNonce] = useState(0);
  const [whisperPanelState, setWhisperPanelState] = useState<WhisperPanelPersistedState>({
    section: 'public',
    activeKey: 'public',
    lastPrivateKey: '',
  });
  const [activeWhisperPeerIds, setActiveWhisperPeerIds] = useState<string[]>([]);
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
  const [quickCustomReminders, setQuickCustomReminders] = useState<QuickReminderTemplate[]>(() => {
    try {
      const raw = localStorage.getItem(`wt_custom_rem_tpls_${code.toUpperCase()}`);
      return raw ? (JSON.parse(raw) as QuickReminderTemplate[]) : [];
    } catch {
      return [];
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
      setScriptInPlayMarks({});
      setGuessTarget(null);
      try {
        localStorage.removeItem(`wt_guesses_${upper}`);
        localStorage.removeItem(`wt_reminders_${upper}`);
        localStorage.removeItem(`wt_script_inplay_${upper}`);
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

  // Clear local speculation tokens, private reminders, and script in-play marks when the Grimoire is revealed
  // (or clear a seat's speculation state as soon as that individual seat is revealed).
  const hearthGrimRevealed = Boolean(state?.grimRevealed);
  const hearthRevealedSeatKey = state
    ? state.players
        .filter((p) => p.roleRevealed)
        .map((p) => p.id)
        .join(',')
    : '';
  useEffect(() => {
    if (!code) return;
    const upper = code.toUpperCase();
    if (hearthGrimRevealed) {
      setPlayerGuesses((prev) => {
        if (Object.keys(prev).length === 0) return prev;
        try {
          localStorage.removeItem(`wt_guesses_${upper}`);
        } catch {
          // ignore storage errors
        }
        return {};
      });
      setPlayerReminders((prev) => {
        if (Object.keys(prev).length === 0) return prev;
        try {
          localStorage.removeItem(`wt_reminders_${upper}`);
        } catch {
          // ignore storage errors
        }
        return {};
      });
      setScriptInPlayMarks((prev) => {
        if (Object.keys(prev).length === 0) return prev;
        try {
          localStorage.removeItem(`wt_script_inplay_${upper}`);
        } catch {
          // ignore storage errors
        }
        return {};
      });
      setGuessTarget(null);
      return;
    }
    if (!hearthRevealedSeatKey) return;
    const revealedIds = new Set(hearthRevealedSeatKey.split(','));
    setPlayerGuesses((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of revealedIds) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        localStorage.setItem(`wt_guesses_${upper}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setPlayerReminders((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of revealedIds) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        localStorage.setItem(`wt_reminders_${upper}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [code, hearthGrimRevealed, hearthRevealedSeatKey]);

  const shadowGrimRevealed = Boolean(state?.shadow?.grimRevealed);
  const shadowRevealedSeatKey = state?.shadow?.players
    ? Object.entries(state.shadow.players)
        .filter(([, ps]) => ps.roleRevealed)
        .map(([id]) => id)
        .join(',')
    : '';
  useEffect(() => {
    if (!code) return;
    const upper = code.toUpperCase();
    if (shadowGrimRevealed) {
      setShadowGuesses((prev) => {
        if (Object.keys(prev).length === 0) return prev;
        try {
          localStorage.removeItem(`wt_guesses_${upper}_shadow`);
        } catch {
          // ignore storage errors
        }
        return {};
      });
      setShadowReminders((prev) => {
        if (Object.keys(prev).length === 0) return prev;
        try {
          localStorage.removeItem(`wt_reminders_${upper}_shadow`);
        } catch {
          // ignore storage errors
        }
        return {};
      });
      setGuessTarget(null);
      return;
    }
    if (!shadowRevealedSeatKey) return;
    const revealedIds = new Set(shadowRevealedSeatKey.split(','));
    setShadowGuesses((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of revealedIds) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        localStorage.setItem(`wt_guesses_${upper}_shadow`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    setShadowReminders((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of revealedIds) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      if (!changed) return prev;
      try {
        localStorage.setItem(`wt_reminders_${upper}_shadow`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [code, shadowGrimRevealed, shadowRevealedSeatKey]);

  // Clear a player's self-assigned speculation token when their real role arrives or changes,
  // while preserving intentional self-overrides made after receiving their real role.
  const prevSelfHearthRoleRef = useRef<{ code: string; roleId: string } | null>(null);
  const selfHearthSeat = state?.players.find((p) => p.id === youId);
  const selfHearthRoleId = selfHearthSeat ? (selfHearthSeat.roleId || '') : undefined;
  useEffect(() => {
    if (!code || !youId || selfHearthRoleId === undefined) return;
    const upper = code.toUpperCase();
    const prevEntry = prevSelfHearthRoleRef.current;
    const roleChanged =
      prevEntry !== null && prevEntry.code === upper && prevEntry.roleId !== selfHearthRoleId;
    prevSelfHearthRoleRef.current = { code: upper, roleId: selfHearthRoleId };
    setPlayerGuesses((prev) => {
      const selfGuess = prev[youId];
      if (!selfGuess) return prev;
      const staleBase =
        selfGuess.baseRoleId !== undefined && selfGuess.baseRoleId !== selfHearthRoleId;
      if (!roleChanged && !staleBase) return prev;
      const next = { ...prev };
      delete next[youId];
      try {
        localStorage.setItem(`wt_guesses_${upper}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [code, youId, selfHearthRoleId]);

  const prevSelfShadowRoleRef = useRef<{ code: string; roleId: string } | null>(null);
  const selfShadowRoleId =
    state?.hearthShadowMode && state?.shadow && selfHearthSeat
      ? (state.shadow.players?.[youId]?.roleId || '')
      : undefined;
  useEffect(() => {
    if (!code || !youId || selfShadowRoleId === undefined) return;
    const upper = code.toUpperCase();
    const prevEntry = prevSelfShadowRoleRef.current;
    const roleChanged =
      prevEntry !== null && prevEntry.code === upper && prevEntry.roleId !== selfShadowRoleId;
    prevSelfShadowRoleRef.current = { code: upper, roleId: selfShadowRoleId };
    setShadowGuesses((prev) => {
      const selfGuess = prev[youId];
      if (!selfGuess) return prev;
      const staleBase =
        selfGuess.baseRoleId !== undefined && selfGuess.baseRoleId !== selfShadowRoleId;
      if (!roleChanged && !staleBase) return prev;
      const next = { ...prev };
      delete next[youId];
      try {
        localStorage.setItem(`wt_guesses_${upper}_shadow`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [code, youId, selfShadowRoleId]);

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

  const effectiveVoiceProvider =
    state?.voiceProvider === 'cloudflare' && voiceProviders?.cloudflare !== false
      ? 'cloudflare'
      : voiceProviders?.livekit === false && voiceProviders?.cloudflare
      ? 'cloudflare'
      : 'livekit';

  const media = useMediaRoom({
    gameCode: code,
    identity: youId,
    name: playerName || 'Traveler',
    isSpectator,
    voiceConfigured: voiceConfigured !== false,
    isNightPhase: state?.phase === 'night',
    voiceProvider: effectiveVoiceProvider,
    cfUpdateSignal,
  });
  mediaLeaveRef.current = media.leave;
  mediaJoinRef.current = media.join;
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

  const canFollowAnyTarget = Boolean(isStoryteller || (isSpectator && spectatorCanSeeGrim));

  const followedPlayer = useMemo(() => {
    if (!canFollowAnyTarget || !followedPlayerId || !state) return null;
    const seatMatch = state.players.find((p) => p.id === followedPlayerId && !p.isEmpty);
    if (seatMatch) return { id: seatMatch.id, name: seatMatch.name };
    if (state.hostUserId && state.hostUserId === followedPlayerId && state.hostUserId !== youId) {
      return { id: state.hostUserId, name: state.hostName || 'Storyteller' };
    }
    const coList = state.coHosts && state.coHosts.length > 0 ? state.coHosts : state.coHost ? [state.coHost] : [];
    const coMatch = coList.find((ch) => ch.id === followedPlayerId && ch.id !== youId);
    if (coMatch) return { id: coMatch.id, name: coMatch.name || 'Co-Storyteller' };
    return null;
  }, [canFollowAnyTarget, followedPlayerId, state, youId]);

  const followedPlayerRoom =
    followedPlayer && state?.voicePresence?.[followedPlayer.id]
      ? (state.voicePresence[followedPlayer.id] as VoiceRoomId)
      : '';

  // Clear follow target if the viewer loses follow privileges or the target leaves.
  useEffect(() => {
    if (!followedPlayerId) {
      lastFollowSyncRef.current = null;
      return;
    }
    if (!canFollowAnyTarget) {
      setFollowedPlayerId(null);
      return;
    }
    if (state && !followedPlayer) {
      setFollowedPlayerId(null);
    }
  }, [canFollowAnyTarget, followedPlayerId, followedPlayer, state]);

  // If a spectator loses Grimoire access while in a private voice room, return them to Town Square.
  useEffect(() => {
    if (!isSpectator || spectatorCanSeeGrim) return;
    if (media.joined && media.activeRoom !== 'town-square' && !media.connecting) {
      void media.switchRoom('town-square');
    }
  }, [isSpectator, spectatorCanSeeGrim, media.joined, media.activeRoom, media.connecting, media.switchRoom]);

  // Auto-return spectators to Town Square when Storytellers leave Sanctum or after ~2.5s in any empty breakout room.
  useEffect(() => {
    if (!isSpectator || !media.joined || media.connecting || media.activeRoom === 'town-square' || !state) {
      return;
    }
    const room = media.activeRoom;
    const stIds = new Set<string>();
    if (state.hostUserId) stIds.add(state.hostUserId);
    for (const ch of state.coHosts && state.coHosts.length > 0 ? state.coHosts : state.coHost ? [state.coHost] : []) {
      if (ch.id) stIds.add(ch.id);
    }
    const playerIds = new Set<string>();
    for (const p of state.players) {
      if (!p.isEmpty && p.id) playerIds.add(p.id);
    }
    const presence = state.voicePresence || {};
    const hasParticipantMatching = (matcher: (id: string) => boolean) => {
      for (const [id, r] of Object.entries(presence)) {
        if (id !== youId && r === room && matcher(id)) return true;
      }
      for (const p of media.participants) {
        if (!p.isLocal && p.identity !== youId && matcher(p.identity)) return true;
      }
      return false;
    };

    const hasRelevantOccupant =
      room === 'sanctum'
        ? hasParticipantMatching((id) => stIds.has(id))
        : hasParticipantMatching((id) => stIds.has(id) || playerIds.has(id));

    if (hasRelevantOccupant) return;

    const timer = window.setTimeout(() => {
      void media.switchRoom('town-square');
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [
    isSpectator,
    media.joined,
    media.connecting,
    media.activeRoom,
    media.participants,
    media.switchRoom,
    state,
    youId,
  ]);

  // Automatically follow the selected player or Storyteller into whichever voice/chat room they occupy.
  useEffect(() => {
    if (!canFollowAnyTarget || !followedPlayerId || !followedPlayerRoom) return;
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
    void (media.joined ? media.switchRoom(followedPlayerRoom) : media.join(followedPlayerRoom));
  }, [
    canFollowAnyTarget,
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

  const dismissCoStSentToast = (id: string) => {
    const timers = coStSentTimersRef.current.get(id);
    if (timers) {
      for (const t of timers) window.clearTimeout(t);
      coStSentTimersRef.current.delete(id);
    }
    setCoStSentToasts((prev) => prev.filter((item) => item.id !== id));
  };

  // Auto-open incoming private Storyteller night cards / Grimoire reveals for seated players,
  // and broadcast a sync toast to Co-Storytellers when another Storyteller sends info or cards.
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
    const roleNameById = new Map((state?.script?.roles || []).map((r) => [r.id, r.name]));
    const playerNameById = new Map((state?.players || []).map((p) => [p.id, p.name]));
    let addedCoStToast = false;
    for (const n of list) {
      if (!seenNoticeIdsRef.current.has(n.id)) {
        seenNoticeIdsRef.current.add(n.id);
        if (!isStoryteller && !isSpectator && n.targetId === youId) {
          setActiveNotice(n);
        } else if (isStoryteller && n.sentById && n.sentById !== youId) {
          const roleNames = (n.roleIds || [])
            .map((id) => roleNameById.get(id))
            .filter((name): name is string => Boolean(name));
          const playerNames = (n.playerIds || [])
            .map((id) => playerNameById.get(id))
            .filter((name): name is string => Boolean(name));
          const parts = [
            n.message?.trim() || '',
            roleNames.length > 0 ? `Roles: ${roleNames.join(', ')}` : '',
            playerNames.length > 0 ? `Players: ${playerNames.join(', ')}` : '',
          ].filter(Boolean);
          const summary = parts.join(' · ');
          addedCoStToast = true;
          setCoStSentToasts((prev) => [
            ...prev.filter((item) => item.id !== n.id).slice(-4),
            {
              id: n.id,
              senderName: n.sentByName || 'Co-Storyteller',
              targetName: n.targetName || 'Player',
              title: n.title || 'Night Information',
              summary,
              notice: n,
              fading: false,
            },
          ]);
          const existingTimers = coStSentTimersRef.current.get(n.id);
          if (existingTimers) {
            for (const t of existingTimers) window.clearTimeout(t);
          }
          const fadeTimer = window.setTimeout(() => {
            setCoStSentToasts((prev) =>
              prev.map((item) => (item.id === n.id ? { ...item, fading: true } : item))
            );
          }, 8500);
          const removeTimer = window.setTimeout(() => {
            coStSentTimersRef.current.delete(n.id);
            setCoStSentToasts((prev) => prev.filter((item) => item.id !== n.id));
          }, 10000);
          coStSentTimersRef.current.set(n.id, [fadeTimer, removeTimer]);
        }
      }
    }
    if (addedCoStToast) {
      playStorytellerPingChime();
    }
  }, [state?.notices, state?.script?.roles, state?.players, youId, isStoryteller, isSpectator]);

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
      for (const timers of coStSentTimersRef.current.values()) {
        for (const t of timers) window.clearTimeout(t);
      }
      coStSentTimersRef.current.clear();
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
        if (isSpectator || !youId) return;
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
      if (code === 'KeyT') {
        e.preventDefault();
        setShowBaseCounts((v) => !v);
        return;
      }
      if (activeKeybinds.focusChat && code === activeKeybinds.focusChat) {
        e.preventDefault();
        if (neighborWhisperBubblesOpen) {
          setNeighborWhisperBubblesOpen(false);
          return;
        }
        if (isPanelUndocked('right:whispers')) {
          focusOrRestorePanel('right:whispers', true);
        } else {
          setSideTab('whispers');
          setRightPanelTempOpen(true);
        }
        const canQuickChatNow =
          canFollowAnyTarget ||
          (!isSpectator &&
            !(state?.phase === 'night' && state?.visibility && !state.visibility.allowNightWhispers));
        if (canQuickChatNow) {
          setNeighborWhisperBubblesOpen(true);
        }
        window.setTimeout(() => {
          const input = document.querySelector<HTMLInputElement>(
            '[data-testid="floating-panel-right:whispers"] input[placeholder*="Message"], [data-testid="floating-panel-right:whispers"] input[placeholder*="Whisper"], [data-testid="floating-panel-right:whispers"] input[placeholder*="Typing"], aside input[placeholder*="Message"], aside input[placeholder*="Whisper"], aside input[placeholder*="Typing"]'
          );
          input?.focus();
        }, 60);
        return;
      }
      if (activeKeybinds.toggleScript && code === activeKeybinds.toggleScript) {
        e.preventDefault();
        if (isPanelUndocked('right:sheet')) {
          toggleCollapsePanel('right:sheet');
        } else if ((rightPanelPinned || rightPanelTempOpen) && sideTab === 'sheet') {
          setRightPanelPinned(false);
          setRightPanelTempOpen(false);
        } else {
          setSideTab('sheet');
          setRightPanelTempOpen(true);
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
        if (isPanelUndocked('right:history')) {
          toggleCollapsePanel('right:history');
        } else if ((rightPanelPinned || rightPanelTempOpen) && sideTab === 'history') {
          setRightPanelPinned(false);
          setRightPanelTempOpen(false);
        } else {
          setSideTab('history');
          setRightPanelTempOpen(true);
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
    rightPanelTempOpen,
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
    const timer = window.setTimeout(() => setTownRecallBanner(false), 5000);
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
    const activeKnock = (state?.secretKnock || secretKnock || '').trim();
    const encoded = activeKnock ? encodeSecretKnock(activeKnock) : '';
    const inviteUrl = encoded
      ? `${window.location.origin}/game/${encodeURIComponent(code)}?k=${encodeURIComponent(encoded)}`
      : `${window.location.origin}/game/${encodeURIComponent(code)}`;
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
    const rightDrawerVisible = rightPanelPinned || rightPanelTempOpen || rightPanelHovered || rightPanelFocused;
    if ((!canFollowAnyTarget && isSpectator) || nightBlocked || sideTab !== 'whispers' || !rightDrawerVisible) {
      setNeighborWhisperBubblesOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        setNeighborWhisperBubblesOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    neighborWhisperBubblesOpen,
    isStoryteller,
    isSpectator,
    state?.phase,
    state?.visibility,
    sideTab,
    rightPanelPinned,
    rightPanelTempOpen,
    rightPanelHovered,
    rightPanelFocused,
  ]);

  // Auto-enable one-click reveal mode for the ST once a winner is declared (unless all roles are already revealed),
  // and automatically exit reveal mode when the winner banner is cleared or a new game begins.
  const activeWinnerForEffect =
    state && state.hearthShadowMode && activeGameSlot === 'shadow' && state.shadow
      ? state.shadow.winner || ''
      : state?.winner || '';
  const activeGrimRevealedForEffect = Boolean(
    state && state.hearthShadowMode && activeGameSlot === 'shadow' && state.shadow
      ? state.shadow.grimRevealed
      : state?.grimRevealed
  );
  useEffect(() => {
    if (!isStoryteller || !activeWinnerForEffect) {
      setRevealClickMode(false);
      return;
    }
    if (!activeGrimRevealedForEffect) {
      setRevealClickMode(true);
    }
  }, [isStoryteller, activeWinnerForEffect, activeGrimRevealedForEffect]);

  const activeChatPeerIds = useMemo(() => {
    const ids = new Set<string>();
    if (!state || !youId) return ids;
    // 1. Peers in the currently open private whisper thread
    if ((rightPanelPinned || rightPanelTempOpen || rightPanelHovered || rightPanelFocused) && sideTab === 'whispers') {
      for (const pid of activeWhisperPeerIds) {
        if (pid && pid !== youId && pid !== 'storytellers') ids.add(pid);
      }
    }
    // 2. Peers currently in the same private voice/breakout room as you
    if (media.joined && media.activeRoom && media.activeRoom !== 'town-square' && state.voicePresence) {
      for (const [pid, roomId] of Object.entries(state.voicePresence)) {
        if (pid !== youId && roomId === media.activeRoom) {
          ids.add(pid);
        }
      }
    }
    return ids;
  }, [
    state,
    youId,
    rightPanelPinned,
    rightPanelTempOpen,
    rightPanelHovered,
    rightPanelFocused,
    sideTab,
    activeWhisperPeerIds,
    media.joined,
    media.activeRoom,
  ]);

  const eligibleWhisperIds = useMemo(() => {
    const ids = new Set<string>();
    if (isSpectator || !state || !youId) {
      return ids;
    }
    const players = state.players;
    if (isStoryteller) {
      for (const pl of players) {
        if (!pl.isEmpty && pl.id !== youId) ids.add(pl.id);
      }
      return ids;
    }
    if (state.whisperCurfewActive) return ids;
    if (state.phase === 'night' && state.visibility && !state.visibility.allowNightWhispers) {
      return ids;
    }
    const n = players.length;
    if (n < 2) return ids;
    const idx = players.findIndex((p) => p.id === youId);
    if (idx === -1) return ids;
    const left = players[(idx + 1) % n];
    const right = players[(idx - 1 + n) % n];
    if (left && !left.isEmpty && left.id !== youId) ids.add(left.id);
    if (right && !right.isEmpty && right.id !== youId) ids.add(right.id);
    return ids;
  }, [isStoryteller, isSpectator, state, youId]);

  const whisperNeighborIds = useMemo(() => {
    return neighborWhisperBubblesOpen ? eligibleWhisperIds : new Set<string>();
  }, [neighborWhisperBubblesOpen, eligibleWhisperIds]);

  const handleUpdateNotebook = (nextText: string) => {
    setNotebookText(nextText);
    try {
      localStorage.setItem(`wt_notebook_${code.toUpperCase()}`, nextText);
    } catch {
      // ignore storage quota errors
    }
  };

  const handleToggleScriptInPlay = (roleId: string) => {
    setScriptInPlayMarks((prev) => {
      const curr = prev[roleId];
      const next = { ...prev };
      if (!curr) next[roleId] = 'in';
      else if (curr === 'in') next[roleId] = 'out';
      else delete next[roleId];
      try {
        localStorage.setItem(`wt_script_inplay_${code.toUpperCase()}`, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const handleTogglePlayerBluff = (roleId: string) => {
    setPlayerBluffIds((prev) => {
      const exists = prev.includes(roleId);
      const next = exists
        ? prev.filter((id) => id !== roleId)
        : prev.length >= 3
          ? [...prev.slice(1), roleId]
          : [...prev, roleId];
      try {
        localStorage.setItem(`wt_player_bluffs_${code.toUpperCase()}`, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const openWhisperThread = (threadKey: string) => {
    setRequestedWhisperKey(threadKey);
    setRequestedWhisperNonce((n) => n + 1);
    setWhisperPanelState((prev) => ({
      section: threadKey === 'public' ? 'public' : 'private',
      activeKey: threadKey,
      lastPrivateKey: threadKey && threadKey !== 'public' ? threadKey : prev.lastPrivateKey,
    }));
    if (isPanelUndocked('right:whispers')) {
      focusOrRestorePanel('right:whispers', true);
    } else {
      setSideTab('whispers');
      setRightPanelTempOpen(true);
    }
  };

  const handleWhisperNeighbor = (neighbor: Player) => {
    if (!youId || neighbor.isEmpty || neighbor.id === youId) return;
    openWhisperThread(makeThreadKey(youId, neighbor.id));
    setNeighborWhisperBubblesOpen(false);
  };

  const handleWhisperPlayer = (target: Player) => {
    if (!youId || target.isEmpty || target.id === youId) return;
    openWhisperThread(makeThreadKey(youId, target.id));
    setSelectedPlayerId(null);
  };

  useEffect(() => {
    const whispers = state?.whispers ?? [];
    const floatingWhispersVisible = Boolean(
      undockedPanels['right:whispers'] &&
        !undockedPanels['right:whispers'].minimized &&
        !undockedPanels['right:whispers'].collapsed
    );
    const viewingChat =
      floatingWhispersVisible ||
      ((rightPanelPinned || rightPanelTempOpen || rightPanelHovered || rightPanelFocused) && sideTab === 'whispers');
    if (seenWhisperIdsRef.current === null) {
      if (state) {
        seenWhisperIdsRef.current = new Set(whispers.map((w) => w.id));
      }
      return;
    }
    const seen = seenWhisperIdsRef.current;
    if (viewingChat) {
      for (const w of whispers) seen.add(w.id);
      if (unreadChatCount !== 0) setUnreadChatCount(0);
      return;
    }
    let fromOthers = 0;
    for (const w of whispers) {
      if (!seen.has(w.id)) {
        seen.add(w.id);
        if (w.senderId !== youId) {
          fromOthers++;
        }
      }
    }
    if (fromOthers > 0) {
      setUnreadChatCount((prev) => prev + fromOthers);
    }
  }, [state, youId, rightPanelPinned, rightPanelTempOpen, rightPanelHovered, rightPanelFocused, sideTab, unreadChatCount]);

  useEffect(() => {
    const specMsgs = state?.spectatorChat ?? [];
    const floatingSpecVisible = Boolean(
      undockedPanels['right:spectators'] &&
        !undockedPanels['right:spectators'].minimized &&
        !undockedPanels['right:spectators'].collapsed
    );
    const viewingSpec =
      floatingSpecVisible ||
      ((rightPanelPinned || rightPanelTempOpen || rightPanelHovered || rightPanelFocused) && sideTab === 'spectators');
    if (seenSpecIdsRef.current === null) {
      if (state) {
        seenSpecIdsRef.current = new Set(specMsgs.map((m) => m.id));
      }
      return;
    }
    const seen = seenSpecIdsRef.current;
    if (viewingSpec) {
      for (const m of specMsgs) seen.add(m.id);
      if (unreadSpecCount !== 0) setUnreadSpecCount(0);
      return;
    }
    let fromOthers = 0;
    for (const m of specMsgs) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        if (m.senderId !== youId) {
          fromOthers++;
        }
      }
    }
    if (fromOthers > 0) {
      setUnreadSpecCount((prev) => prev + fromOthers);
    }
  }, [state, youId, rightPanelPinned, rightPanelTempOpen, rightPanelHovered, rightPanelFocused, sideTab, unreadSpecCount]);

  const notebookAllowed = isStoryteller || (state?.visibility?.allowPlayerNotebook ?? true);
  useEffect(() => {
    if (!notebookAllowed && sideTab === 'notes') {
      setSideTab('sheet');
    }
  }, [notebookAllowed, sideTab]);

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
          padding: '1rem',
          color: 'var(--text-secondary)',
        }}
      >
        {secretKnockRequired ? (
          <form
            data-testid="secret-knock-gate"
            className="card"
            style={{
              width: '100%',
              maxWidth: '400px',
              padding: '1.35rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = knockDraft.trim();
              if (!trimmed) {
                setKnockAttemptError('Enter the Secret Knock provided by the Storyteller.');
                return;
              }
              setKnockAttemptError('');
              saveStoredSecretKnock(code, trimmed);
              setSecretKnock(trimmed);
              retryConnect();
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Lock size={18} color="#c49852" />
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.15rem' }}>
                Secret Knock Required
              </h2>
            </div>
            <p className="serif-body" style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              This table is protected for streaming. Enter the Secret Knock from your Storyteller, or ask them for the direct invite link.
            </p>
            <input
              className="input"
              data-testid="secret-knock-gate-input"
              type="password"
              autoFocus
              maxLength={40}
              placeholder="Enter Secret Knock..."
              value={knockDraft}
              onChange={(e) => {
                setKnockDraft(e.target.value);
                if (knockAttemptError) setKnockAttemptError('');
              }}
            />
            {(knockAttemptError || (secretKnock && secretKnockRequired)) && (
              <div style={{ fontSize: '0.76rem', color: '#f08a80' }}>
                {knockAttemptError || 'That Secret Knock did not match. Please try again.'}
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                Knock &amp; Enter
              </button>
              {secretKnockScope === 'players' && !asSpectator && !joinAsSpectatorOverride && (
                <button
                  type="button"
                  className="btn"
                  data-testid="secret-knock-spectate-btn"
                  onClick={() => {
                    setJoinAsSpectatorOverride(true);
                    retryConnect();
                  }}
                >
                  Join as Spectator
                </button>
              )}
            </div>
            <button type="button" className="btn btn-sm" onClick={onExit}>
              <ArrowLeft size={14} /> Return to Lobby
            </button>
          </form>
        ) : (
          <>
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
          </>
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
    if (!availableWanderersById.has(r.id)) availableWanderersById.set(r.id, applyRoleAlias(r, state.roleAliases));
  }
  const availableWanderers = Array.from(availableWanderersById.values());
  const rawTableRoles = getRawRolesForSlot(state, effectiveSlot, PLATFORM_WANDERERS);
  const defaultRoleNames = new Map<string, string>(rawTableRoles.map((r) => [r.id, r.name]));
  const allTableRoles = getAllRolesForSlot(state, effectiveSlot, PLATFORM_WANDERERS);

  const handleSaveRoleAliases = async (nextAliases: Record<string, string>, saveToAccount: boolean) => {
    send({
      type: 'set_role_aliases',
      roleAliases: nextAliases,
    });
    if (saveToAccount && user && !user.isGuest) {
      const merged: Record<string, string> = { ...(user.roleAliases || {}) };
      for (const r of rawTableRoles) {
        const custom = nextAliases[r.id]?.trim();
        if (custom && custom !== r.name) {
          merged[r.id] = custom;
        } else {
          delete merged[r.id];
        }
      }
      try {
        const res = await api.updateProfile({ roleAliases: merged });
        onUserChange(res.user);
      } catch {
        // Table update already applied; ignore transient profile sync error.
      }
    }
  };

  const handleQuickRenameRole = async (roleId: string, customName: string, saveToAccount: boolean) => {
    const trimmed = customName.trim().slice(0, 48);
    const defaultName = defaultRoleNames.get(roleId);
    const nextTable: Record<string, string> = { ...(state.roleAliases || {}) };
    if (trimmed && trimmed !== defaultName) {
      nextTable[roleId] = trimmed;
    } else {
      delete nextTable[roleId];
    }
    send({
      type: 'set_role_aliases',
      roleAliases: nextTable,
    });
    if (saveToAccount && user && !user.isGuest) {
      const nextAccount: Record<string, string> = { ...(user.roleAliases || {}) };
      if (trimmed && trimmed !== defaultName) {
        nextAccount[roleId] = trimmed;
      } else {
        delete nextAccount[roleId];
      }
      try {
        const res = await api.updateProfile({ roleAliases: nextAccount });
        onUserChange(res.user);
      } catch {
        // Table update already applied; ignore transient profile sync error.
      }
    }
  };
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
    allowPlayerBluffs: state.visibility?.allowPlayerBluffs ?? true,
    allowPlayerNotebook: state.visibility?.allowPlayerNotebook ?? true,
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

  const leftPanelOpen = leftPanelPinned || leftPanelTempOpen || leftPanelHovered || leftPanelFocused;
  const rightPanelOpen = rightPanelPinned || rightPanelTempOpen || rightPanelHovered || rightPanelFocused;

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
    if (isStoryteller && revealClickMode && activeState.winner && !p.isEmpty) {
      send({ type: 'toggle_reveal_seat', targetId: p.id, gameSlot: effectiveSlot });
      return;
    }
    if (isStoryteller) {
      setSelectedPlayerId(p.id);
      return;
    } else if (p.isEmpty) {
      setSelectedPlayerId(p.id);
      const spoiledSeatBlocked =
        isSpectator &&
        spectatorHasSeenGrim &&
        tableVisibility.blockSpoiledSeatClaim &&
        !activeState.grimRevealed &&
        !activeState.winner;
      if (spoiledSeatBlocked) {
        setConfirmDialog({
          title: 'Grimoire Already Viewed',
          message:
            'You have already seen the Grimoire for this game, so claiming a seat is blocked until the Storyteller reveals or clears the Grimoire.',
          confirmLabel: 'Got It',
          tone: 'primary',
          onConfirm: () => {
            setSelectedPlayerId(null);
          },
        });
        return;
      }
      if (isSpectator && state.needsSecretKnockForSeat) {
        setSeatKnockInput('');
        setSeatKnockError('');
        setSeatKnockModal({ mode: 'claim_seat', targetId: p.id, seatNumber: p.seat + 1 });
        setSelectedPlayerId(null);
        return;
      }
      const needsSTApproval = Boolean(state.seatApprovalRequired);
      setConfirmDialog({
        title: isSpectator
          ? needsSTApproval
            ? `Request Seat ${p.seat + 1}?`
            : `Claim Seat ${p.seat + 1}?`
          : needsSTApproval
            ? `Request Move to Seat ${p.seat + 1}?`
            : `Move to Seat ${p.seat + 1}?`,
        message: isSpectator
          ? needsSTApproval
            ? `A game is in progress, so sitting in Seat ${p.seat + 1} requires Storyteller approval. Once approved, you will inherit any role, death state, or reminders currently on this seat.`
            : `Take Seat ${p.seat + 1} and join the circle as a seated player? You will inherit any role, death state, or reminders currently on this seat.`
          : needsSTApproval
            ? `A game is in progress, so moving to Seat ${p.seat + 1} requires Storyteller approval. Your current seat will stay open once approved.`
            : `Claim Seat ${p.seat + 1}? Your current seat will stay open in the circle for another player to claim.`,
        confirmLabel: needsSTApproval ? (isSpectator ? 'Request Seat' : 'Request Move') : 'Claim Seat',
        tone: 'primary',
        onConfirm: () => {
          send({ type: 'claim_seat', targetId: p.id });
          setSelectedPlayerId(null);
        },
      });
    } else if (isSpectator) {
      setSelectedPlayerId(p.id);
      if (spectatorCanSeeGrim) {
        setFollowedPlayerId((prev) => (prev === p.id ? null : p.id));
      }
    } else {
      const targetRole = p.roleId ? roleMap.get(p.roleId) : undefined;
      if (targetRole?.team === 'wanderer') {
        return;
      }
      setSelectedPlayerId(p.id);
      setGuessTarget(p);
    }
  };

  const handleSaveGuess = (targetId: string, guess: PlayerGuess | null) => {
    const isShadow = effectiveSlot === 'shadow';
    const setter = isShadow ? setShadowGuesses : setPlayerGuesses;
    const key = isShadow ? `wt_guesses_${code.toUpperCase()}_shadow` : `wt_guesses_${code.toUpperCase()}`;
    const nextGuess =
      guess && targetId === youId
        ? { ...guess, baseRoleId: you?.roleId || '' }
        : guess;
    setter((prev) => {
      const next = { ...prev };
      if (nextGuess) next[targetId] = nextGuess;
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

  const handleEditPlayerReminder = (targetId: string, reminderId: string, nextLabel: string) => {
    const clean = nextLabel.trim();
    if (!clean) return;
    const isShadow = effectiveSlot === 'shadow';
    const setter = isShadow ? setShadowReminders : setPlayerReminders;
    const key = isShadow ? `wt_reminders_${code.toUpperCase()}_shadow` : `wt_reminders_${code.toUpperCase()}`;
    setter((prev) => {
      const existing = prev[targetId] || [];
      const next = {
        ...prev,
        [targetId]: existing.map((r) => (r.id === reminderId ? { ...r, label: clean } : r)),
      };
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  };

  const handleSaveQuickCustomReminder = (tpl: QuickReminderTemplate) => {
    const clean = tpl.label.trim();
    if (!clean) return;
    setQuickCustomReminders((prev) => {
      if (prev.some((x) => x.label.trim().toLowerCase() === clean.toLowerCase())) return prev;
      const next = [...prev, { ...tpl, label: clean, isCustom: true }];
      try {
        localStorage.setItem(`wt_custom_rem_tpls_${code.toUpperCase()}`, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const handleRemoveQuickCustomReminder = (label: string) => {
    const target = label.trim().toLowerCase();
    if (!target) return;
    setQuickCustomReminders((prev) => {
      const next = prev.filter((x) => x.label.trim().toLowerCase() !== target);
      try {
        localStorage.setItem(`wt_custom_rem_tpls_${code.toUpperCase()}`, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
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
      if (values.whisperTrailDisplayMode) {
        saveWhisperTrailDisplayMode(values.whisperTrailDisplayMode);
        setWhisperTrailDisplayMode(values.whisperTrailDisplayMode);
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
      if (!isSpectator) {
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
    const useCurrent = media.joined && media.activeRoom !== 'town-square';
    const roomId: VoiceRoomId = useCurrent ? media.activeRoom : createPrivateRoomId();
    const label = formatVoiceRoomLabel(roomId);
    // Send invite only; the sender stays in Town Square until the recipient accepts
    // (if multiple people are pinged, only the first person to accept pulls both into the room).
    send({
      type: 'invite_voice_room',
      targetId,
      roomId,
      label,
    });
  };

  const incomingVoiceInvites = (state.voiceInvites || []).filter(
    (inv) => inv.targetId === youId
  );

  const outgoingVoiceInvites = (state.voiceInvites || []).filter(
    (inv) => inv.senderId === youId && !(media.joined && media.activeRoom === inv.roomId)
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

  const hideNightTableVideo = state.phase === 'night' && !inBreakoutRoom;
  const hideNightTablePresence = hideNightTableVideo && !canSeeGrim;

  const storytellerCardBaseProps = {
    hostUserId: state.hostUserId,
    hostName: state.hostName,
    hostPronouns: state.hostPronouns,
    hostAvatarUrl: state.hostAvatarUrl,
    hostSpeakingColor: state.hostSpeakingColor,
    hostNameplateTheme: state.hostNameplateTheme,
    hostNameplateStyle: state.hostNameplateStyle,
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
    inVoice: hideNightTablePresence ? false : state.hostUserId ? media.connectedIds.has(state.hostUserId) : false,
    connectionQuality: hideNightTablePresence
      ? undefined
      : state.hostUserId
      ? media.connectionQualities[state.hostUserId]
      : undefined,
    hostVoiceRoom: state.hostUserId ? state.voicePresence?.[state.hostUserId] : undefined,
    hostHandRaised: Boolean(state.hostHandRaised),
    hostIsBrb: Boolean(state.hostIsBrb),
    coHost: state.coHost,
    coHosts: allCoHosts,
    coSpeakingIds: media.speakingIds,
    coConnectedIds: hideNightTablePresence ? undefined : media.connectedIds,
    coConnectionQualities: hideNightTablePresence ? undefined : media.connectionQualities,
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
    onInviteToPrivateChat: !isSpectator ? handleInviteToRoom : undefined,
    followedTargetId: followedPlayerId,
    onToggleFollow: canFollowAnyTarget
      ? (targetId: string) => handleFollowPlayer(followedPlayerId === targetId ? null : targetId)
      : undefined,
    hiddenPortraitIds,
    onToggleHidePortrait: toggleHidePortrait,
    quickChatBubblesOpen: neighborWhisperBubblesOpen,
    canManageCoHost: isPrimaryHost,
    pings: state.storytellerPings || [],
    youId,
    dmCount: state.hostUserId ? dmCountsByStId[state.hostUserId] || 0 : 0,
    broadcastDmCount,
    dmCountsByStId,
    onPing: () => send({ type: 'ping_storyteller' }),
    onDmStoryteller: () => {
      if (!youId || !state.hostUserId) return;
      openWhisperThread(makeThreadKey(youId, state.hostUserId));
    },
    onDmAllStorytellers: () => {
      if (!youId) return;
      openWhisperThread(makeStorytellerBroadcastKey(youId));
    },
    onDmSpecificStoryteller: (stId: string) => {
      if (!youId || !stId) return;
      openWhisperThread(makeThreadKey(youId, stId));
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
      openWhisperThread(makeThreadKey(youId, ping.senderId));
      send({ type: 'dismiss_ping', targetId: ping.id });
    },
    onDismissPing: (pingId: string) => send({ type: 'dismiss_ping', targetId: pingId }),
  };

  const hostVideoTrack =
    !inBreakoutRoom && !hideNightTableVideo && state.hostUserId
      ? media.videoTracks[state.hostUserId]
      : undefined;
  const coHostVideoTracks: Record<string, (typeof media.videoTracks)[string]> = {};
  if (!inBreakoutRoom && !hideNightTableVideo) {
    for (const ch of allCoHosts) {
      if (ch.id && media.videoTracks[ch.id]) {
        coHostVideoTracks[ch.id] = media.videoTracks[ch.id];
      }
    }
  }

  const dockablePanelTitles: Record<string, string> = {
    'left:role': isStoryteller
      ? 'Fiend Bluffs'
      : isSpectator
      ? spectatorCanSeeGrim
        ? 'Fiend Bluffs'
        : 'Spectator View'
      : 'Your Secret Role',
    'left:voice': media.configured ? 'Voice & Rooms' : 'Chat Rooms',
    'left:modifiers': 'Table Modifiers',
    'right:sheet': 'Script Reference',
    'right:whispers': 'Whispers & Table Chat',
    'right:spectators': 'Spectator Box',
    'right:history': 'Vote History',
    'right:notes': 'Private Notebook',
    'right:bluffs': 'Bluffs & In-Play Tracker',
  };

  const wrapDockablePanel = (
    panelId: string,
    node: React.ReactNode,
    headerExtra?: React.ReactNode
  ): React.ReactNode => {
    const rect = undockedPanels[panelId];
    if (!rect) return node;
    if (typeof document === 'undefined') return null;
    return createPortal(
      <FloatingPanelWindow
        id={panelId}
        title={dockablePanelTitles[panelId] || 'Panel'}
        rect={rect}
        globalAltPeek={globalAltPeek}
        headerExtra={headerExtra}
        onFocus={() => focusOrRestorePanel(panelId)}
        onRectChange={(patch) => updateFloatingRect(panelId, patch)}
        onToggleCollapse={() => toggleCollapsePanel(panelId)}
        onDock={() => dockPanel(panelId)}
      >
        {node}
      </FloatingPanelWindow>,
      document.body
    );
  };

  const minimizedFloatingItems = Object.entries(undockedPanels)
    .filter(([, rect]) => rect.minimized)
    .map(([id]) => ({ id, title: dockablePanelTitles[id] || id }));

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
          <button className="btn btn-ghost btn-sm" onClick={() => setShowLeaveConfirm(true)}>
            <ArrowLeft size={14} /> Lobby
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <span className="display-title" style={{ fontWeight: 700, fontSize: '1.05rem', color: '#f2e6cf' }}>
                {state.name}
              </span>
              {wsStatus === 'connected' ? (
                <span
                  title="Connected"
                  aria-label="Connected"
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '999px',
                    background: '#7ea874',
                    boxShadow: '0 0 6px rgba(126, 168, 116, 0.55)',
                    display: 'inline-block',
                    flexShrink: 0,
                  }}
                />
              ) : (
                <span className="badge" style={{ color: '#f2b4ab' }}>
                  {wsStatus}
                </span>
              )}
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
              {activeState.script.name} •{' '}
              {state.phase === 'night'
                ? `Night ${activeState.dayNumber}`
                : activeState.dayNumber === 0
                  ? 'Pregame'
                  : `Day ${activeState.dayNumber}`}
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
                disabled={phaseToggleCooldown}
                onClick={() => {
                  if (phaseToggleCooldown) return;
                  setPhaseToggleCooldown(true);
                  window.setTimeout(() => setPhaseToggleCooldown(false), 1500);
                  send({ type: 'set_phase', phase: state.phase === 'day' ? 'night' : 'day' });
                }}
                title={
                  phaseToggleCooldown
                    ? 'Brief cooldown to prevent accidental double-clicks'
                    : 'Switch between Day and Night'
                }
              >
                {state.phase === 'day' ? <Moon size={13} /> : <Sun size={13} />}
                {state.phase === 'day' ? 'Go to Night' : 'Dawn'}
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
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
                  className={`btn btn-sm ${openNavMenu === 'table' ? 'btn-brass' : 'btn-ghost'}`}
                  aria-expanded={openNavMenu === 'table'}
                  onClick={() => {
                    setShowAmbience(false);
                    setOpenNavMenu((v) => (v === 'table' ? null : 'table'));
                  }}
                >
                  Table <ChevronDown size={12} />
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
                        setShowQuickRename(true);
                      }}
                      title="Quickly rename characters on this table and optionally save aliases to your account"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Tag size={13} /> Quick Rename...
                      </span>
                      {Object.keys(state.roleAliases || {}).length > 0 && (
                        <span className="badge" style={{ fontSize: '0.65rem', color: '#e6c580' }}>
                          {Object.keys(state.roleAliases || {}).length} renamed
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setMiniCharEditorRoleId(null);
                        setShowMiniCharEditor(true);
                      }}
                      title="Edit any role for this game, create a custom character, or load from your Custom Library"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Pencil size={13} /> Edit Characters...
                      </span>
                      {((Object.keys(activeState.editedBaseRoles || {}).length + (activeState.customRoleIds?.length || 0)) > 0) && (
                        <span className="badge" style={{ fontSize: '0.65rem', color: '#e6c580' }}>
                          {Object.keys(activeState.editedBaseRoles || {}).length + (activeState.customRoleIds?.length || 0)} modified
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setShowVisibilityModal(true);
                      }}
                      title="Configure Hearth & Shadow mode, player visibility, and night info preferences"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', whiteSpace: 'nowrap' }}>
                        <SlidersHorizontal size={13} /> ST Preferences...
                      </span>
                      {hearthShadowMode && (
                        <span className="badge" style={{ fontSize: '0.65rem', color: '#dce8ff', whiteSpace: 'nowrap', flexShrink: 0 }}>
                          Hearth &amp; Shadow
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
                    <div
                      className="nav-menu-item"
                      style={{ cursor: 'default', justifyContent: 'space-between' }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        {state.phase === 'night' ? <Moon size={13} /> : <Sun size={13} />}
                        <span>
                          {state.phase === 'night'
                            ? `Night ${activeState.dayNumber}`
                            : activeState.dayNumber === 0
                              ? 'Pregame'
                              : `Day ${activeState.dayNumber}`}
                        </span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                        <button
                          type="button"
                          aria-label="Decrease day number"
                          disabled={activeState.dayNumber <= 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            send({
                              type: 'set_day_number',
                              gameSlot: effectiveSlot,
                              dayNumber: Math.max(0, activeState.dayNumber - 1),
                            });
                          }}
                          title="Decrease Day/Night number"
                          style={{
                            width: 24,
                            height: 24,
                            padding: 0,
                            borderRadius: '6px',
                            border: '1px solid var(--border-subtle)',
                            background: 'rgba(18, 13, 10, 0.72)',
                            color: activeState.dayNumber <= 0 ? 'var(--text-muted)' : '#f2e6cf',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: activeState.dayNumber <= 0 ? 'not-allowed' : 'pointer',
                            opacity: activeState.dayNumber <= 0 ? 0.45 : 1,
                          }}
                        >
                          <Minus size={12} />
                        </button>
                        <button
                          type="button"
                          aria-label="Increase day number"
                          disabled={activeState.dayNumber >= 99}
                          onClick={(e) => {
                            e.stopPropagation();
                            send({
                              type: 'set_day_number',
                              gameSlot: effectiveSlot,
                              dayNumber: Math.min(99, activeState.dayNumber + 1),
                            });
                          }}
                          title="Increase Day/Night number"
                          style={{
                            width: 24,
                            height: 24,
                            padding: 0,
                            borderRadius: '6px',
                            border: '1px solid var(--border-subtle)',
                            background: 'rgba(18, 13, 10, 0.72)',
                            color: activeState.dayNumber >= 99 ? 'var(--text-muted)' : '#f2e6cf',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: activeState.dayNumber >= 99 ? 'not-allowed' : 'pointer',
                            opacity: activeState.dayNumber >= 99 ? 0.45 : 1,
                          }}
                        >
                          <Plus size={12} />
                        </button>
                      </span>
                    </div>
                    <button
                      type="button"
                      className="nav-menu-item"
                      disabled={state.players.length < 2 || Boolean(state.nomination?.active)}
                      onClick={() => {
                        setOpenNavMenu(null);
                        send({ type: 'shuffle_seats' });
                      }}
                      title={
                        state.nomination?.active
                          ? 'Finish or cancel the active nomination before shuffling seats'
                          : 'Randomly shuffle seat order around the Town Circle'
                      }
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Shuffle size={13} />
                        Shuffle Seats
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setTimerPickerKind('private');
                      }}
                      title="Start an optional Private Timer (ST-only by default, with a toggle to make it public)"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Timer size={13} />
                        Private Timer...
                      </span>
                    </button>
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
                      className="nav-menu-item"
                      onClick={() => {
                        setOpenNavMenu(null);
                        setStKnockDraft(state.secretKnock || '');
                        setStKnockScopeDraft(state.secretKnockScope === 'players' ? 'players' : 'all');
                        setShowSecretKnockModal(true);
                      }}
                      title="Set or update the streaming Secret Knock passcode"
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Lock size={13} /> Secret Knock{state.hasSecretKnock ? ' (On)' : '...'}
                      </span>
                    </button>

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

              {!isSpectator && you && (
                <button
                  type="button"
                  data-testid="toggle-brb-btn"
                  className={`btn btn-sm ${you.isBrb ? 'btn-brass' : ''}`}
                  onClick={() => send({ type: 'toggle_brb' })}
                  title={you.isBrb ? 'Clear your BRB status' : 'Mark yourself as Be Right Back'}
                >
                  <Coffee size={13} /> {you.isBrb ? 'Back' : 'BRB'}
                </button>
              )}
            </>
          )}

          {isStoryteller && (() => {
            const stSelfCo = allCoHosts.find((ch) => ch.id === youId);
            const stIsBrb = stSelfCo ? Boolean(stSelfCo.isBrb) : Boolean(state.hostIsBrb);
            return (
              <button
                type="button"
                data-testid="toggle-brb-btn"
                className={`btn btn-sm ${stIsBrb ? 'btn-brass' : ''}`}
                onClick={() => send({ type: 'toggle_brb' })}
                title={stIsBrb ? 'Clear your BRB status' : 'Mark yourself as Be Right Back'}
              >
                <Coffee size={13} /> {stIsBrb ? 'Back' : 'BRB'}
              </button>
            );
          })()}

          <div className="nav-divider" />

          {/* Compact Utility Cluster */}
          <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              data-testid="copy-invite-btn"
              onClick={() => void copyInviteLink()}
              title={
                state.hasSecretKnock
                  ? 'Copy direct invite link (includes Secret Knock silently, never displayed on screen)'
                  : 'Copy direct invite link with room code'
              }
            >
              {state.hasSecretKnock ? <Lock size={12} /> : <Copy size={13} />}
              <span>{copied ? 'Link Copied!' : code}</span>
            </button>
            {isStoryteller && state.secretKnock && (
              <button
                type="button"
                className={`btn btn-sm btn-icon ${showSecretKnockPopover ? 'btn-brass' : 'btn-ghost'}`}
                data-testid="toggle-secret-knock-popover-btn"
                onClick={() => {
                  setOpenNavMenu(null);
                  setShowSecretKnockPopover((open) => {
                    if (open) setSecretKnockRevealed(false);
                    return !open;
                  });
                }}
                aria-label="Reveal Secret Knock"
                title="Reveal Secret Knock (confirms streaming is paused first)"
              >
                {secretKnockRevealed ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            )}
            {showSecretKnockPopover && isStoryteller && state.secretKnock && (
              <div
                className="nav-popover"
                data-testid="secret-knock-reveal-popover"
                style={{
                  right: 0,
                  left: 'auto',
                  width: '275px',
                  padding: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 700, color: '#f2e6cf' }}>
                    <Lock size={13} color="#c49852" />
                    Secret Knock
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-icon"
                    style={{ width: 22, height: 22, padding: 0 }}
                    onClick={() => {
                      setShowSecretKnockPopover(false);
                      setSecretKnockRevealed(false);
                    }}
                    aria-label="Close Secret Knock popover"
                  >
                    <X size={12} />
                  </button>
                </div>

                {!secretKnockRevealed ? (
                  <>
                    <div
                      style={{
                        fontSize: '0.74rem',
                        color: '#f5d28c',
                        background: 'rgba(217, 145, 38, 0.16)',
                        border: '1px solid rgba(245, 180, 65, 0.45)',
                        borderRadius: '6px',
                        padding: '0.45rem 0.55rem',
                        lineHeight: 1.38,
                      }}
                    >
                      Make sure you have paused your stream or screen share before revealing the Secret Knock.
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-brass"
                        data-testid="copy-secret-knock-hidden-btn"
                        onClick={async () => {
                          await navigator.clipboard.writeText(state.secretKnock || '');
                          setCopiedKnockOnly(true);
                          window.setTimeout(() => setCopiedKnockOnly(false), 1500);
                        }}
                        title="Copy the Secret Knock code to your clipboard without showing it on screen"
                      >
                        <Copy size={12} /> {copiedKnockOnly ? 'Copied!' : 'Copy Knock'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        data-testid="confirm-reveal-secret-knock-btn"
                        onClick={() => setSecretKnockRevealed(true)}
                      >
                        <Eye size={12} /> Reveal
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div
                      data-testid="revealed-secret-knock-value"
                      style={{
                        padding: '0.48rem 0.6rem',
                        borderRadius: '6px',
                        background: 'rgba(12, 9, 7, 0.85)',
                        border: '1px solid var(--border-brass)',
                        fontFamily: 'monospace',
                        fontSize: '0.92rem',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        color: '#ffe8b8',
                        textAlign: 'center',
                        wordBreak: 'break-all',
                      }}
                    >
                      {state.secretKnock}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                      Required for:{' '}
                      {state.secretKnockScope === 'players' ? 'Players Only' : 'Players & Spectators'}
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'space-between' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          await navigator.clipboard.writeText(state.secretKnock || '');
                          setCopiedKnockOnly(true);
                          window.setTimeout(() => setCopiedKnockOnly(false), 1500);
                        }}
                      >
                        <Copy size={12} /> {copiedKnockOnly ? 'Copied!' : 'Copy Knock'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setSecretKnockRevealed(false);
                          setShowSecretKnockPopover(false);
                        }}
                      >
                        <EyeOff size={12} /> Hide
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className={`btn btn-sm btn-icon ${ambience.anyLoopActive ? 'btn-brass' : 'btn-ghost'}`}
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
            className="btn btn-ghost btn-sm btn-icon"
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
          ref={leftAsideRef}
          data-testid="left-drawer"
          data-open={leftPanelOpen ? 'true' : 'false'}
          data-pinned={leftPanelPinned ? 'true' : 'false'}
          onFocusCapture={(e) => {
            if (e.currentTarget.contains(e.target as Node | null)) {
              setLeftPanelFocused(true);
            }
          }}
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
                flexShrink: 0,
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
                flexShrink: 0,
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
                {dockablePanelTitles[`left:${leftTab}`]}
              </span>
              {!isPanelUndocked(`left:${leftTab}`) ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  data-testid={`undock-left-${leftTab}`}
                  onClick={() => undockPanel(`left:${leftTab}`)}
                  title="Undock into a draggable floating window with GrimPeek"
                  style={{ padding: '0.16rem 0.42rem', fontSize: '0.68rem', gap: '0.22rem' }}
                >
                  <ArrowUpRight size={12} /> Undock
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => dockPanel(`left:${leftTab}`)}
                  style={{ padding: '0.16rem 0.42rem', fontSize: '0.68rem' }}
                >
                  Dock
                </button>
              )}
            </div>

          {isPanelUndocked(`left:${leftTab}`) && (
            <div
              style={{
                padding: '0.75rem 0.65rem',
                borderRadius: '8px',
                border: '1px dashed rgba(196, 152, 82, 0.35)',
                background: 'rgba(18, 13, 10, 0.5)',
                fontSize: '0.76rem',
                color: 'var(--text-secondary)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
                alignItems: 'center',
                textAlign: 'center',
              }}
            >
              <span>{dockablePanelTitles[`left:${leftTab}`]} is floating.</span>
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <button type="button" className="btn btn-sm" onClick={() => focusOrRestorePanel(`left:${leftTab}`)}>
                  Focus
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => dockPanel(`left:${leftTab}`)}>
                  Dock Here
                </button>
              </div>
            </div>
          )}

          {(leftTab === 'role' || isPanelUndocked('left:role')) && wrapDockablePanel('left:role', (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {!isStoryteller && !isSpectator && (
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

          {(isStoryteller || (spectatorCanSeeGrim && activeState.bluffs && activeState.bluffs.length > 0)) && (
            <div
              className="card"
              style={{
                padding: '0.9rem',
                borderColor: hearthShadowMode ? activeSlotTheme.border : undefined,
                background: hearthShadowMode ? activeSlotTheme.bgTint : undefined,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.55rem' }}>
                <div style={{ fontSize: '0.72rem', color: hearthShadowMode ? activeSlotTheme.bright : '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {hearthShadowMode ? `${activeSlotTheme.label} Fiend Bluffs` : 'Fiend Bluffs'}
                </div>
                {isStoryteller && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.4rem' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.72rem', padding: '0.26rem 0.5rem', whiteSpace: 'nowrap', width: '100%' }}
                      onClick={() => setShowNightOrder(true)}
                      title="Open First Night to send auto-generated Fiend & Accomplice intro cards"
                    >
                      <Users size={11} /> Evil Intro
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.72rem', padding: '0.26rem 0.5rem', whiteSpace: 'nowrap', width: '100%' }}
                      onClick={() => setShowBluffPicker(true)}
                    >
                      <Send size={11} /> {activeState.bluffs && activeState.bluffs.length > 0 ? 'Edit / Send' : 'Choose'}
                    </button>
                  </div>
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

          {!isStoryteller &&
            (!isSpectator || spectatorCanSeeGrim) &&
            state.notices &&
            state.notices.length > 0 && (
            <div className="card" style={{ padding: '0.85rem' }}>
              <div style={{ fontSize: '0.72rem', color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.45rem' }}>
                {isSpectator ? `Night Info Sent (${state.notices.length})` : `Night Info Cards (${state.notices.length})`}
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
                      {isSpectator && n.targetName ? `${n.targetName}: ${n.title}` : n.title}
                    </span>
                    <span style={{ fontSize: '0.68rem', color: '#c49852', flexShrink: 0 }}>
                      {n.kind === 'grimoire' ? 'Grim' : 'View'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isSpectator && !spectatorCanSeeGrim && (
            <div className="card" style={{ padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.72rem', color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Spectator View
              </div>
              <div className="serif-body" style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                The Grimoire, private whispers, and room role tokens are hidden by default so you can still sit down to play or join as a Wanderer.
              </div>
              {!(
                spectatorHasSeenGrim &&
                tableVisibility.blockSpoiledSeatClaim &&
                !activeState.grimRevealed &&
                !activeState.winner
              ) &&
                state.players.some((p) => p.isEmpty) &&
                ((state.seatMoveRequests || []).some((r) => r.requesterId === youId) ? (
                  <div className="badge" style={{ justifyContent: 'center', color: '#f3d89c', borderColor: 'var(--border-brass)' }}>
                    <UserPlus size={12} /> Seat Request Pending
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ width: '100%', justifyContent: 'center' }}
                    onClick={() => {
                      if (state.needsSecretKnockForSeat) {
                        setSeatKnockInput('');
                        setSeatKnockError('');
                        setSeatKnockModal({ mode: 'take_seat' });
                      } else {
                        send({ type: 'take_seat' });
                      }
                    }}
                  >
                    <UserPlus size={13} /> {state.seatApprovalRequired ? 'Request a Seat' : 'Take a Seat'}
                  </button>
                ))}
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
            </div>
          ))}

          {(leftTab === 'modifiers' || isPanelUndocked('left:modifiers')) && wrapDockablePanel('left:modifiers', (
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
          ))}

          {(leftTab === 'voice' || isPanelUndocked('left:voice')) && wrapDockablePanel('left:voice', (
            <VoicePanel
              media={media}
              youId={youId}
              isStoryteller={isStoryteller}
              isSpectator={isSpectator}
              canSeeGrim={canSeeGrim}
              hideNightPresence={hideNightTablePresence}
              phase={state.phase}
              whisperCurfewActive={Boolean(state.whisperCurfewActive)}
              voicePresence={state.voicePresence}
              participantNames={voiceParticipantNames}
              pendingJoinRequests={pendingVoiceJoinRequests}
              outgoingInvites={outgoingVoiceInvites}
              onCancelInvite={(inviteId) => send({ type: 'dismiss_voice_invite', targetId: inviteId })}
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
                canFollowAnyTarget
                  ? [
                      ...(state.hostUserId && state.hostUserId !== youId
                        ? [{ id: state.hostUserId, name: `${state.hostName || stTitle} (${stTitle})` }]
                        : []),
                      ...allCoHosts
                        .filter((ch) => ch.id && ch.id !== youId)
                        .map((ch) => ({ id: ch.id, name: `${ch.name || `Co-${stTitle}`} (${stTitle})` })),
                      ...state.players
                        .filter((p) => !p.isEmpty && p.id !== youId)
                        .map((p) => ({ id: p.id, name: p.name })),
                    ]
                  : []
              }
              followedPlayerId={followedPlayer?.id ?? null}
              onFollowPlayer={canFollowAnyTarget ? handleFollowPlayer : undefined}
              roomChat={state.roomChat}
              onSendRoomChat={(roomId, body) => send({ type: 'send_room_chat', roomId, body })}
              voiceProvider={effectiveVoiceProvider}
              voiceProviders={voiceProviders}
              onSetVoiceProvider={
                isStoryteller
                  ? (provider) => send({ type: 'set_voice_provider', voiceProvider: provider })
                  : undefined
              }
            />
          ))}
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
              className={`wt-binder-tab wt-binder-tab-left ${leftPanelOpen && leftTab === 'role' && !isPanelUndocked('left:role') ? 'is-active' : ''}`}
              style={isPanelUndocked('left:role') ? { borderStyle: 'dashed', borderColor: 'var(--border-brass)' } : undefined}
              onClick={() => (isPanelUndocked('left:role') ? focusOrRestorePanel('left:role') : setLeftTab('role'))}
              title={isPanelUndocked('left:role') ? 'Floating (click to focus)' : isStoryteller ? 'Fiend Bluffs' : isSpectator ? 'Spectator View' : 'Your Secret Role'}
            >
              <span className="wt-binder-tab-inner">
                {isStoryteller ? <Sparkles size={13} /> : <Shield size={13} />}
                <span>{isStoryteller ? 'Bluffs' : isSpectator ? (spectatorCanSeeGrim ? 'Bluffs' : 'View') : 'Role'}</span>
              </span>
            </button>

            <button
              type="button"
              className={`wt-binder-tab wt-binder-tab-left ${leftPanelOpen && leftTab === 'voice' && !isPanelUndocked('left:voice') ? 'is-active' : ''} ${
                pendingVoiceJoinRequests.length > 0 && !(leftPanelOpen && leftTab === 'voice') ? 'is-glowing' : ''
              }`}
              style={isPanelUndocked('left:voice') ? { borderStyle: 'dashed', borderColor: 'var(--border-brass)' } : undefined}
              onClick={() => (isPanelUndocked('left:voice') ? focusOrRestorePanel('left:voice') : setLeftTab('voice'))}
              title={isPanelUndocked('left:voice') ? 'Floating (click to focus)' : media.configured ? 'Voice & Rooms' : 'Chat Rooms'}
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
              className={`wt-binder-tab wt-binder-tab-left ${leftPanelOpen && leftTab === 'modifiers' && !isPanelUndocked('left:modifiers') ? 'is-active' : ''}`}
              style={isPanelUndocked('left:modifiers') ? { borderStyle: 'dashed', borderColor: 'var(--border-brass)' } : undefined}
              onClick={() => (isPanelUndocked('left:modifiers') ? focusOrRestorePanel('left:modifiers') : setLeftTab('modifiers'))}
              title={isPanelUndocked('left:modifiers') ? 'Floating (click to focus)' : 'Table Modifiers'}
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
                  setLeftPanelTempOpen(false);
                  setLeftPanelFocused(false);
                  e.currentTarget.blur();
                } else {
                  setLeftPanelPinned(true);
                  setLeftPanelTempOpen(false);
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
                    onTheBlock={nomState.onTheBlock}
                    seatCount={nomState.players.length}
                    eligibleVoterCount={
                      state.nomination.isExile
                        ? nomState.players.filter((p) => !p.isEmpty && !p.isDeparted).length
                        : nomState.players.filter((p) => !p.isEmpty && !p.isDeparted && (!p.isDead || p.hasGhostVote)).length
                    }
                    roomVoteStepMs={state.voteStepMs}
                    you={nomState.players.find((p) => p.id === youId)}
                    isStoryteller={isStoryteller}
                    canSeeGrim={canSeeGrim}
                    canSwap={Boolean(
                      state.nomination?.nominatorId !== state.nomination?.nomineeId &&
                        state.players.some((p) => !p.isEmpty && p.id === state.nomination?.nominatorId) &&
                        state.players.some((p) => !p.isEmpty && p.id === state.nomination?.nomineeId)
                    )}
                    onVote={() => send({ type: 'toggle_hand' })}
                    onSwap={() => send({ type: 'swap_nomination' })}
                    onToggleSecretVote={() => send({ type: 'toggle_secret_vote' })}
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

          {/* ST End-of-Game Reveal Prompt Bar (shown once a winner is declared) */}
          {isStoryteller && activeState.winner && (() => {
            const occupied = activeState.players.filter((pl) => !pl.isEmpty);
            const revealedCount = occupied.filter((pl) => pl.roleRevealed || activeState.grimRevealed).length;
            const allRevealed = occupied.length > 0 && revealedCount === occupied.length;
            return (
              <div
                data-testid="st-reveal-mode-bar"
                className="card wt-banner-enter"
                style={{
                  position: 'absolute',
                  top: '0.75rem',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 31,
                  padding: '0.45rem 0.78rem',
                  borderRadius: '14px',
                  borderColor: 'var(--border-brass)',
                  background: 'linear-gradient(180deg, rgba(46, 33, 21, 0.96), rgba(24, 17, 12, 0.98))',
                  boxShadow: '0 10px 28px rgba(0, 0, 0, 0.75), 0 0 18px rgba(212, 170, 90, 0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.55rem',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  maxWidth: 'min(620px, calc(100% - 1.5rem))',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 700, color: '#f5dfa4' }}>
                  <Trophy size={13} color="#e6c278" />
                  <span>{activeState.winner === 'good' ? 'Good Wins' : 'Evil Wins'}</span>
                </span>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  {allRevealed
                    ? `All ${occupied.length} roles revealed`
                    : revealClickMode
                      ? `Click any token to reveal (${revealedCount}/${occupied.length})`
                      : `${revealedCount}/${occupied.length} revealed`}
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  {!allRevealed && (
                    <button
                      type="button"
                      data-testid="reveal-all-btn"
                      className="btn btn-primary btn-sm"
                      style={{ fontSize: '0.68rem', padding: '0.18rem 0.5rem' }}
                      onClick={() => send({ type: 'set_grim_revealed', reveal: true, gameSlot: effectiveSlot })}
                    >
                      <Eye size={11} /> Reveal All
                    </button>
                  )}
                  {revealedCount > 0 && (
                    <button
                      type="button"
                      data-testid="blank-canvas-btn"
                      className="btn btn-sm"
                      style={{ fontSize: '0.68rem', padding: '0.18rem 0.5rem' }}
                      onClick={() => {
                        setRevealClickMode(true);
                        send({ type: 'set_grim_revealed', reveal: false, gameSlot: effectiveSlot });
                      }}
                      title="Grey out all roles so you can reveal them one at a time"
                    >
                      <EyeOff size={11} /> Blank Canvas
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="toggle-reveal-click-mode-btn"
                    className={`btn btn-sm ${revealClickMode ? 'btn-brass' : ''}`}
                    style={{ fontSize: '0.68rem', padding: '0.18rem 0.5rem' }}
                    onClick={() => setRevealClickMode((v) => !v)}
                    title={
                      revealClickMode
                        ? 'Switch back to clicking tokens to open Seat Inspector'
                        : 'Click tokens directly to reveal/hide roles without confirmation'
                    }
                  >
                    {revealClickMode ? 'Inspect Seats' : 'Click-to-Reveal'}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* On the Block status pill (upper-right corner, clear of all seats) */}
          {activeState.onTheBlock && !activeState.winner && (
            <div
              data-testid="table-on-the-block-banner"
              className="card wt-banner-enter"
              style={{
                position: 'absolute',
                top: '0.85rem',
                right: rightPanelPinned ? 'calc(400px - 4rem + 0.85rem)' : '0.85rem',
                transition: 'right 0.28s var(--ease-spring)',
                zIndex: 27,
                padding: '0.45rem 0.8rem',
                borderRadius: '12px',
                borderColor: activeState.onTheBlock.tied
                  ? 'rgba(212, 170, 90, 0.72)'
                  : 'rgba(224, 92, 82, 0.78)',
                background: activeState.onTheBlock.tied
                  ? 'linear-gradient(180deg, rgba(58, 42, 20, 0.94), rgba(34, 24, 12, 0.96))'
                  : 'linear-gradient(180deg, rgba(84, 24, 24, 0.94), rgba(48, 14, 14, 0.96))',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.2rem',
                maxWidth: '240px',
                fontSize: '0.78rem',
                color: '#fff2dd',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span
                  style={{
                    fontSize: '0.62rem',
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                    color: activeState.onTheBlock.tied ? '#f5d284' : '#f2b8ad',
                  }}
                >
                  {activeState.onTheBlock.tied ? 'Vote Tied' : 'On the Block'}
                </span>
                {isStoryteller && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.04rem 0.36rem', fontSize: '0.64rem' }}
                    title="Clear current on-the-block status"
                    onClick={() => send({ type: 'clear_on_the_block', gameSlot: effectiveSlot })}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#fff6e6' }}>
                {activeState.onTheBlock.tied || !activeState.onTheBlock.playerName
                  ? 'Nobody on the block'
                  : activeState.onTheBlock.playerName}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#e6cfa3' }}>
                {activeState.onTheBlock.votes} {activeState.onTheBlock.votes === 1 ? 'vote' : 'votes'} ·{' '}
                {activeState.onTheBlock.votes + 1} to beat
              </div>
            </div>
          )}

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

          {/* Synced Table Timer (Swift Dusk / Hearth Keeper Recess & Debate) - bottom-right corner */}
          {state.tableTimer && (
            <TableTimerBanner
              timer={state.tableTimer}
              isStoryteller={isStoryteller}
              rightOffset={rightPanelPinned ? 'calc(400px - 4rem + 0.85rem)' : '0.85rem'}
              onPause={() => send({ type: 'pause_table_timer' })}
              onResume={() => send({ type: 'resume_table_timer' })}
              onAddSeconds={(sec) => send({ type: 'add_table_timer', durationSec: sec })}
              onTogglePublic={() => send({ type: 'toggle_table_timer_public' })}
              onClear={() => send({ type: 'clear_table_timer' })}
              onExpired={() => ambience.playClocktowerChime(0.75)}
            />
          )}

          {/* Active Myths / Fables (Global Table Rules - collapsible for small screens) */}
          {activeMythRoles.length > 0 && (
            <div
              data-testid="myths-corner-overlay"
              className="card wt-corner-overlay wt-banner-enter"
              style={{
                position: 'absolute',
                top: activeState.onTheBlock && !activeState.winner ? '6.5rem' : '0.35rem',
                right: rightPanelPinned ? 'calc(400px - 4rem + 0.35rem)' : '0.35rem',
                transition: 'top 0.22s ease, right 0.28s var(--ease-spring), opacity 0.22s ease',
                maxWidth: mythsCollapsed ? '180px' : '270px',
                padding: mythsCollapsed ? '0.36rem 0.6rem' : '0.6rem 0.72rem',
                borderColor: 'var(--border-brass)',
                background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
                display: 'flex',
                flexDirection: 'column',
                gap: mythsCollapsed ? 0 : '0.45rem',
              }}
            >
              <button
                type="button"
                data-testid="myths-collapse-toggle"
                onClick={() => setMythsCollapsed((v) => !v)}
                aria-expanded={!mythsCollapsed}
                title={mythsCollapsed ? 'Expand active Myths' : 'Collapse active Myths'}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.45rem',
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span
                  className="display-title"
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                    color: '#e6cfa3',
                  }}
                >
                  {mythsCollapsed
                    ? `Myths (${activeMythRoles.length})`
                    : 'Active Myths · Table Rules'}
                </span>
                <ChevronDown
                  size={13}
                  style={{
                    color: '#c49852',
                    flexShrink: 0,
                    transform: mythsCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                    transition: 'transform 0.16s ease',
                  }}
                />
              </button>
              {!mythsCollapsed && activeMythRoles.map((myth) => (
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
                            Last: {state.lastLot.kind === 'coin' || state.lastLot.kind === 'rps'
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
            quickCustomReminders={quickCustomReminders}
            onSaveQuickCustomReminder={handleSaveQuickCustomReminder}
            onRemoveQuickCustomReminder={handleRemoveQuickCustomReminder}
            onQuickAddReminder={
              isStoryteller
                ? (targetId, token) =>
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
                : !isSpectator
                ? (targetId, token) => handleAddPlayerReminder(targetId, token)
                : undefined
            }
            onQuickRemoveReminder={
              isStoryteller
                ? (targetId, reminderId) =>
                    send({ type: 'remove_reminder', gameSlot: effectiveSlot, targetId, reminderId })
                : !isSpectator
                ? (targetId, reminderId) => handleRemovePlayerReminder(targetId, reminderId)
                : undefined
            }
            onQuickEditReminder={
              isStoryteller
                ? (targetId, reminderId, nextLabel) =>
                    send({
                      type: 'edit_reminder',
                      gameSlot: effectiveSlot,
                      targetId,
                      reminderId,
                      label: nextLabel,
                    })
                : !isSpectator
                ? (targetId, reminderId, nextLabel) =>
                    handleEditPlayerReminder(targetId, reminderId, nextLabel)
                : undefined
            }
            onQuickSetAlignment={
              isStoryteller
                ? (targetId, alignment) =>
                    send({ type: 'set_alignment', gameSlot: effectiveSlot, targetId, alignment })
                : !isSpectator
                ? (targetId, alignment) => {
                    const existing = activePlayerGuesses[targetId];
                    if (alignment === '') {
                      handleSaveGuess(targetId, existing?.roleId ? { roleId: existing.roleId } : null);
                    } else {
                      handleSaveGuess(targetId, {
                        ...(existing?.roleId ? { roleId: existing.roleId } : {}),
                        alignment,
                      });
                    }
                  }
                : undefined
            }
            onQuickGrimoirePeek={
              isStoryteller
                ? (targetId) =>
                    send({
                      type: 'send_grimoire_reveal',
                      gameSlot: effectiveSlot,
                      targetId,
                      title: `${hearthShadowMode ? `${activeSlotTheme.label} ` : ''}Grimoire Peek · Night ${activeState.dayNumber}`,
                    })
                : undefined
            }
            videoTracks={inBreakoutRoom || hideNightTableVideo ? {} : media.videoTracks}
            speakingIds={media.speakingIds}
            connectedVoiceIds={hideNightTablePresence ? undefined : media.connectedIds}
            connectionQualities={hideNightTablePresence ? undefined : media.connectionQualities}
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
            whisperTrailDisplayMode={whisperTrailDisplayMode}
            whisperNeighborIds={whisperNeighborIds}
            eligibleWhisperIds={eligibleWhisperIds}
            quickChatBubblesOpen={neighborWhisperBubblesOpen}
            onInviteToPrivateChat={!isSpectator ? handleInviteToRoom : undefined}
            onToggleFollow={
              canFollowAnyTarget
                ? (targetId) => handleFollowPlayer(followedPlayerId === targetId ? null : targetId)
                : undefined
            }
            hiddenPortraitIds={hiddenPortraitIds}
            onToggleHidePortrait={toggleHidePortrait}
            showBaseCounts={showBaseCounts}
            onToggleBaseCounts={() => setShowBaseCounts((v) => !v)}
            activeChatPeerIds={activeChatPeerIds}
            revealClickMode={isStoryteller && revealClickMode && Boolean(activeState.winner)}
            onToggleDead={
              isStoryteller
                ? (targetId) => send({ type: 'toggle_dead', targetId, gameSlot: effectiveSlot })
                : undefined
            }
            onToggleGhostVote={
              isStoryteller
                ? (targetId) => send({ type: 'toggle_ghost_vote', targetId, gameSlot: effectiveSlot })
                : undefined
            }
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
                {!(
                  spectatorHasSeenGrim &&
                  tableVisibility.blockSpoiledSeatClaim &&
                  !activeState.grimRevealed &&
                  !activeState.winner
                ) &&
                  (state.players.some((p) => p.isEmpty) ? (
                    (state.seatMoveRequests || []).some((r) => r.requesterId === youId) ? (
                      <span
                        data-testid="seat-request-pending-badge"
                        className="badge"
                        title="Waiting for the Storyteller to approve your seat request"
                        style={{
                          borderRadius: '999px',
                          padding: '0.35rem 0.72rem',
                          color: '#f3d89c',
                          borderColor: 'var(--border-brass)',
                          fontSize: '0.74rem',
                        }}
                      >
                        Seat Request Pending
                      </span>
                    ) : (
                      <button
                        type="button"
                        data-testid="take-seat-btn"
                        className="btn btn-primary btn-sm"
                        disabled={!youId}
                        onClick={() => {
                          if (state.needsSecretKnockForSeat) {
                            setSeatKnockInput('');
                            setSeatKnockError('');
                            setSeatKnockModal({ mode: 'take_seat' });
                          } else {
                            send({ type: 'take_seat' });
                          }
                        }}
                        title={
                          state.seatApprovalRequired
                            ? 'Request an open seat from the Storyteller'
                            : 'Sit down in an open seat in the Town Circle'
                        }
                        style={{ borderRadius: '999px', padding: '0.42rem 0.9rem' }}
                      >
                        <UserPlus size={15} />
                        <span>{state.seatApprovalRequired ? 'Request a Seat' : 'Take a Seat'}</span>
                      </button>
                    )
                  ) : (
                    <span
                      className="badge"
                      title="Only the Storyteller can add seats. Ask the Storyteller to open a seat."
                      style={{
                        borderRadius: '999px',
                        padding: '0.35rem 0.72rem',
                        color: '#e6cfa3',
                        borderColor: 'var(--border-brass)',
                        fontSize: '0.74rem',
                      }}
                    >
                      No Open Seats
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
                    if (isPanelUndocked('left:voice')) {
                      focusOrRestorePanel('left:voice');
                    } else {
                      setLeftTab('voice');
                      setLeftPanelTempOpen(true);
                    }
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
                  if (isPanelUndocked('left:voice')) {
                    focusOrRestorePanel('left:voice');
                  } else {
                    setLeftTab('voice');
                    setLeftPanelTempOpen(true);
                  }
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
                  className={`btn btn-sm ${media.camEnabled || media.camPausedForNight ? 'btn-primary' : ''}`}
                  disabled={media.connecting || !youId}
                  onClick={() => void media.toggleCam()}
                  title={
                    hideNightTableVideo
                      ? media.camPausedForNight
                        ? 'Camera paused for Night (will resume at dawn). Click to keep off at dawn.'
                        : 'Camera is paused during Night in Town Square. Click to enable at dawn.'
                      : media.camEnabled
                      ? 'Turn off camera'
                      : 'Turn on camera (joins A/V if needed)'
                  }
                  style={{ borderRadius: '999px', padding: '0.42rem 0.85rem' }}
                >
                  {media.camEnabled ? <Video size={15} /> : <VideoOff size={15} />}
                  <span>
                    {media.camEnabled
                      ? 'Cam On'
                      : hideNightTableVideo && media.camPausedForNight
                      ? 'Cam Paused'
                      : 'Cam Off'}
                  </span>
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

            {isStoryteller && (() => {
              const stSelfCo = allCoHosts.find((ch) => ch.id === youId);
              const stHandActive = stSelfCo ? Boolean(stSelfCo.handRaised) : Boolean(state.hostHandRaised);
              return (
                <>
                  <span style={{ width: 1, height: 22, background: 'var(--border-subtle)' }} />
                  <button
                    type="button"
                    data-testid="st-toggle-hand-btn"
                    className={`btn btn-sm ${stHandActive ? 'btn-primary' : ''}`}
                    onClick={() => send({ type: 'toggle_hand' })}
                    title="Raise or lower your hand (Spacebar)"
                    style={{ borderRadius: '999px', padding: '0.42rem 0.9rem' }}
                  >
                    <Hand size={15} />
                    <span>{stHandActive ? 'Lower Hand' : 'Raise Hand'}</span>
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
                  </button>
                </>
              );
            })()}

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

            {media.joined && !(isSpectator && media.configured) && (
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
          ref={rightAsideRef}
          data-testid="right-drawer"
          data-open={rightPanelOpen ? 'true' : 'false'}
          data-pinned={rightPanelPinned ? 'true' : 'false'}
          onFocusCapture={(e) => {
            if (e.currentTarget.contains(e.target as Node | null)) {
              setRightPanelFocused(true);
            }
          }}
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
              className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'sheet' && !isPanelUndocked('right:sheet') ? 'is-active' : ''}`}
              style={isPanelUndocked('right:sheet') ? { borderStyle: 'dashed', borderColor: 'var(--border-brass)' } : undefined}
              onClick={() => (isPanelUndocked('right:sheet') ? focusOrRestorePanel('right:sheet') : setSideTab('sheet'))}
              title={isPanelUndocked('right:sheet') ? 'Floating (click to focus)' : 'Script Reference'}
            >
              <span className="wt-binder-tab-inner">
                <ScrollText size={13} />
                <span>Script</span>
              </span>
            </button>

            <button
              type="button"
              className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'whispers' && !isPanelUndocked('right:whispers') ? 'is-active' : ''} ${
                unreadChatCount > 0 && !(rightPanelOpen && sideTab === 'whispers') ? 'is-glowing' : ''
              }`}
              style={isPanelUndocked('right:whispers') ? { borderStyle: 'dashed', borderColor: 'var(--border-brass)' } : undefined}
              onClick={() => {
                if (isPanelUndocked('right:whispers')) {
                  focusOrRestorePanel('right:whispers');
                } else {
                  setSideTab('whispers');
                }
                setUnreadChatCount(0);
              }}
              title={isPanelUndocked('right:whispers') ? 'Floating (click to focus)' : 'Whispers & Table Chat'}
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
                className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'spectators' && !isPanelUndocked('right:spectators') ? 'is-active' : ''} ${
                  unreadSpecCount > 0 && !(rightPanelOpen && sideTab === 'spectators') ? 'is-glowing' : ''
                }`}
                style={isPanelUndocked('right:spectators') ? { borderStyle: 'dashed', borderColor: 'var(--border-brass)' } : undefined}
                onClick={() => {
                  if (isPanelUndocked('right:spectators')) {
                    focusOrRestorePanel('right:spectators');
                  } else {
                    setSideTab('spectators');
                  }
                  setUnreadSpecCount(0);
                }}
                title={isPanelUndocked('right:spectators') ? 'Floating (click to focus)' : 'Spectator Box'}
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
              className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'history' && !isPanelUndocked('right:history') ? 'is-active' : ''}`}
              style={isPanelUndocked('right:history') ? { borderStyle: 'dashed', borderColor: 'var(--border-brass)' } : undefined}
              onClick={() => (isPanelUndocked('right:history') ? focusOrRestorePanel('right:history') : setSideTab('history'))}
              title={isPanelUndocked('right:history') ? 'Floating (click to focus)' : 'Vote History'}
            >
              <span className="wt-binder-tab-inner">
                <Gavel size={13} />
                <span>Votes</span>
              </span>
            </button>

            {notebookAllowed && (
              <button
                type="button"
                data-testid="right-tab-notes"
                className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'notes' && !isPanelUndocked('right:notes') ? 'is-active' : ''}`}
                style={isPanelUndocked('right:notes') ? { borderStyle: 'dashed', borderColor: 'var(--border-brass)' } : undefined}
                onClick={() => (isPanelUndocked('right:notes') ? focusOrRestorePanel('right:notes') : setSideTab('notes'))}
                title={isPanelUndocked('right:notes') ? 'Floating (click to focus)' : 'Private Notebook'}
              >
                <span className="wt-binder-tab-inner">
                  <Feather size={13} />
                  <span>Notes</span>
                </span>
              </button>
            )}

            {!isStoryteller && (tableVisibility.allowPlayerBluffs ?? true) && (
              <button
                type="button"
                data-testid="right-tab-bluffs"
                className={`wt-binder-tab wt-binder-tab-right ${rightPanelOpen && sideTab === 'bluffs' && !isPanelUndocked('right:bluffs') ? 'is-active' : ''}`}
                style={isPanelUndocked('right:bluffs') ? { borderStyle: 'dashed', borderColor: 'var(--border-brass)' } : undefined}
                onClick={() => (isPanelUndocked('right:bluffs') ? focusOrRestorePanel('right:bluffs') : setSideTab('bluffs'))}
                title={isPanelUndocked('right:bluffs') ? 'Floating (click to focus)' : 'Personal Bluffs & In-Play Tracker'}
              >
                <span className="wt-binder-tab-inner">
                  <Sparkles size={13} />
                  <span>Bluffs</span>
                </span>
              </button>
            )}

            <button
              type="button"
              className={`wt-binder-pin-btn ${rightPanelPinned ? 'is-pinned' : ''}`}
              onClick={(e) => {
                if (rightPanelPinned) {
                  setRightPanelPinned(false);
                  setRightPanelTempOpen(false);
                  setRightPanelFocused(false);
                  e.currentTarget.blur();
                } else {
                  setRightPanelPinned(true);
                  setRightPanelTempOpen(false);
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
                {dockablePanelTitles[`right:${sideTab}`]}
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                {sideTab === 'sheet' && !isPanelUndocked('right:sheet') && (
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
                {!isPanelUndocked(`right:${sideTab}`) ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    data-testid={`undock-right-${sideTab}`}
                    onClick={() => undockPanel(`right:${sideTab}`)}
                    title="Undock into a draggable floating window with GrimPeek"
                    style={{ padding: '0.16rem 0.42rem', fontSize: '0.68rem', gap: '0.22rem' }}
                  >
                    <ArrowUpRight size={12} /> Undock
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => dockPanel(`right:${sideTab}`)}
                    style={{ padding: '0.16rem 0.42rem', fontSize: '0.68rem' }}
                  >
                    Dock
                  </button>
                )}
              </div>
            </div>

            {isPanelUndocked(`right:${sideTab}`) && (
              <div
                style={{
                  padding: '0.75rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px dashed rgba(196, 152, 82, 0.35)',
                  background: 'rgba(18, 13, 10, 0.5)',
                  fontSize: '0.76rem',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  alignItems: 'center',
                  textAlign: 'center',
                }}
              >
                <span>{dockablePanelTitles[`right:${sideTab}`]} is floating.</span>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button type="button" className="btn btn-sm" onClick={() => focusOrRestorePanel(`right:${sideTab}`)}>
                    Focus
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => dockPanel(`right:${sideTab}`)}>
                    Dock Here
                  </button>
                </div>
              </div>
            )}

            {notebookAllowed && (sideTab === 'notes' || isPanelUndocked('right:notes')) && wrapDockablePanel('right:notes', (
              <div key="notes" className="wt-tab-content" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                    Private to your browser. Saved automatically for this table.
                  </span>
                  {notebookText.trim().length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.66rem', padding: '0.14rem 0.42rem' }}
                      onClick={() => handleUpdateNotebook('')}
                    >
                      Clear
                    </button>
                  )}
                </div>
                <textarea
                  data-testid="player-notebook-textarea"
                  className="input serif-body"
                  value={notebookText}
                  onChange={(e) => handleUpdateNotebook(e.target.value)}
                  placeholder="Jot down claims, night info, double-claims, or world-building notes..."
                  style={{
                    width: '100%',
                    minHeight: '360px',
                    resize: 'vertical',
                    fontSize: '0.86rem',
                    lineHeight: 1.5,
                    padding: '0.65rem',
                  }}
                />
              </div>
            ))}

            {(sideTab === 'bluffs' || isPanelUndocked('right:bluffs')) && !isStoryteller && (tableVisibility.allowPlayerBluffs ?? true) && wrapDockablePanel('right:bluffs', (
              <div key="bluffs" className="wt-tab-content" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  Private tracker: pin up to 3 bluff candidates below, or click any role to mark whether you think it is <strong>In Play</strong> or <strong>Not In Play</strong>.
                </div>

                {/* 3 Personal Bluff Slots */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.45rem' }}>
                  {[0, 1, 2].map((slotIdx) => {
                    const rid = playerBluffIds[slotIdx];
                    const r = rid ? roleMap.get(rid) : undefined;
                    return (
                      <button
                        key={slotIdx}
                        type="button"
                        onClick={() => {
                          if (rid) handleTogglePlayerBluff(rid);
                        }}
                        title={r ? `Click to remove ${r.name} from Bluffs` : `Bluff slot ${slotIdx + 1} (click a Good role below to pin)`}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.25rem',
                          padding: '0.48rem 0.3rem',
                          borderRadius: '8px',
                          border: `1px ${r ? 'solid var(--border-brass)' : 'dashed var(--border-subtle)'}`,
                          background: r ? 'rgba(196, 152, 82, 0.14)' : 'rgba(18, 13, 10, 0.55)',
                          color: r ? '#f5ebd8' : 'var(--text-muted)',
                          cursor: r ? 'pointer' : 'default',
                          minHeight: '76px',
                        }}
                      >
                        {r ? (
                          <>
                            <RoleIcon role={r} diameter={38} />
                            <span style={{ fontSize: '0.68rem', fontWeight: 700, textAlign: 'center', lineHeight: 1.15 }}>
                              {r.name}
                            </span>
                          </>
                        ) : (
                          <span style={{ fontSize: '0.68rem' }}>Bluff {slotIdx + 1}</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Clickable Script Roles for Bluffs & In-Play Marking */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {groupedRoles
                    .filter((g) => g.team !== 'myth')
                    .map(({ team, roles }) => (
                      <div key={team}>
                        <div
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            letterSpacing: '0.07em',
                            textTransform: 'uppercase',
                            color: TEAM_COLORS[team],
                            marginBottom: '0.32rem',
                          }}
                        >
                          {TEAM_LABELS[team]}s
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                          {roles.map((r) => {
                            const mark = scriptInPlayMarks[r.id];
                            const isPinnedBluff = playerBluffIds.includes(r.id);
                            const isGoodRole = r.team === 'citizen' || r.team === 'stranger';
                            return (
                              <div
                                key={r.id}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '0.4rem',
                                  padding: '0.32rem 0.45rem',
                                  borderRadius: '7px',
                                  border: `1px solid ${
                                    mark === 'in'
                                      ? 'rgba(126, 184, 134, 0.55)'
                                      : mark === 'out'
                                        ? 'rgba(212, 195, 160, 0.08)'
                                        : 'rgba(212, 195, 160, 0.14)'
                                  }`,
                                  background:
                                    mark === 'in'
                                      ? 'rgba(54, 108, 68, 0.22)'
                                      : 'rgba(212, 195, 160, 0.04)',
                                  opacity: mark === 'out' ? 0.48 : 1,
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleToggleScriptInPlay(r.id)}
                                  title="Click to cycle: In Play -> Not In Play -> Clear"
                                  style={{
                                    flex: 1,
                                    minWidth: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.42rem',
                                    background: 'transparent',
                                    border: 'none',
                                    padding: 0,
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    color: 'inherit',
                                  }}
                                >
                                  <RoleIcon role={r} diameter={24} />
                                  <span
                                    style={{
                                      fontSize: '0.78rem',
                                      fontWeight: 600,
                                      textDecoration: mark === 'out' ? 'line-through' : undefined,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {r.name}
                                  </span>
                                  {mark === 'in' && (
                                    <span className="badge" style={{ fontSize: '0.58rem', padding: '0.02rem 0.32rem', color: '#b4e6bc', borderColor: 'rgba(126, 184, 134, 0.55)' }}>
                                      In Play
                                    </span>
                                  )}
                                  {mark === 'out' && (
                                    <span className="badge" style={{ fontSize: '0.58rem', padding: '0.02rem 0.32rem', color: 'var(--text-muted)' }}>
                                      Out
                                    </span>
                                  )}
                                </button>
                                {isGoodRole && (
                                  <button
                                    type="button"
                                    className={`btn btn-sm ${isPinnedBluff ? 'btn-primary' : ''}`}
                                    style={{ fontSize: '0.62rem', padding: '0.12rem 0.38rem', flexShrink: 0 }}
                                    onClick={() => handleTogglePlayerBluff(r.id)}
                                    title={isPinnedBluff ? 'Remove from your Bluff slots' : 'Pin to your Bluff slots'}
                                  >
                                    {isPinnedBluff ? 'Bluff ✓' : '+ Bluff'}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ))}

            {(sideTab === 'whispers' || isPanelUndocked('right:whispers')) && wrapDockablePanel('right:whispers', (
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
                  persistedState={whisperPanelState}
                  onPersistedStateChange={setWhisperPanelState}
                  selectedThreadKey={requestedWhisperKey}
                  selectedThreadNonce={requestedWhisperNonce}
                  onSendWhisper={(recipientIds, body) => {
                    setNeighborWhisperBubblesOpen(false);
                    send({
                      type: 'send_whisper',
                      targetIds: recipientIds,
                      body,
                      whisperTrailStyle,
                    });
                  }}
                  onSendPublicChat={(body) => {
                    setNeighborWhisperBubblesOpen(false);
                    send({ type: 'send_whisper', public: true, body });
                  }}
                  onDeleteWhisper={
                    isStoryteller
                      ? (messageId) => send({ type: 'delete_whisper', targetId: messageId })
                      : undefined
                  }
                  onRelayToTable={(senderId, senderName, body) =>
                    send({ type: 'relay_silent_witness', targetId: senderId, name: senderName, body })
                  }
                  onActivePeerIdsChange={setActiveWhisperPeerIds}
                />
              </div>
            ))}

            {(sideTab === 'spectators' || isPanelUndocked('right:spectators')) && (isStoryteller || isSpectator) && wrapDockablePanel('right:spectators', (
              <div key="spectators" className="wt-tab-content">
                <SpectatorChatPanel
                  youId={youId}
                  isStoryteller={isStoryteller}
                  spectators={state.spectators || []}
                  messages={state.spectatorChat || []}
                  canSeeGrim={canSeeGrim}
                  grimRequested={spectatorGrimRequested}
                  onRequestGrim={isSpectator ? () => send({ type: 'request_grim' }) : undefined}
                  onSend={(body) => send({ type: 'send_spectator_chat', body })}
                />
              </div>
            ))}

          {(sideTab === 'sheet' || isPanelUndocked('right:sheet')) && wrapDockablePanel('right:sheet', (
            <div key="sheet" className="wt-tab-content" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {isStoryteller && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flex: 1, justifyContent: 'center', fontSize: '0.73rem' }}
                    onClick={() => {
                      setMiniCharEditorRoleId(null);
                      setShowMiniCharEditor(true);
                    }}
                    title="Edit roles for this game or load from your Custom Library"
                  >
                    <Pencil size={12} /> Edit Roles
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ fontSize: '0.73rem', borderColor: 'var(--border-brass)', color: '#e6c580' }}
                    onClick={() => {
                      setMiniCharEditorRoleId('__new__');
                      setShowMiniCharEditor(true);
                    }}
                    title="Create a new custom character for this game"
                  >
                    <Plus size={12} /> Custom
                  </button>
                </div>
              )}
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
                      {roles.map((r) => {
                        const canMarkInPlay = !isStoryteller && r.team !== 'myth' && (tableVisibility.allowPlayerBluffs ?? true);
                        const inPlayMark = canMarkInPlay ? scriptInPlayMarks[r.id] : undefined;
                        return (
                        <div
                          key={r.id}
                          onClick={canMarkInPlay ? () => handleToggleScriptInPlay(r.id) : undefined}
                          title={canMarkInPlay ? 'Click to mark In Play / Not In Play (private note)' : undefined}
                          style={{
                            display: 'flex',
                            gap: '0.55rem',
                            alignItems: 'flex-start',
                            padding: '0.45rem 0.5rem',
                            borderRadius: '7px',
                            cursor: canMarkInPlay ? 'pointer' : undefined,
                            background:
                              inPlayMark === 'in'
                                ? 'rgba(54, 108, 68, 0.22)'
                                : 'rgba(212, 195, 160, 0.04)',
                            border: `1px solid ${
                              inPlayMark === 'in'
                                ? 'rgba(126, 184, 134, 0.52)'
                                : 'rgba(212, 195, 160, 0.06)'
                            }`,
                            opacity: inPlayMark === 'out' ? 0.48 : 1,
                          }}
                        >
                          <RoleIcon role={r} size={18} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0, flexWrap: 'wrap' }}>
                                <span
                                  style={{
                                    fontWeight: 600,
                                    fontSize: '0.84rem',
                                    textDecoration: inPlayMark === 'out' ? 'line-through' : undefined,
                                  }}
                                >
                                  {r.name}
                                </span>
                                {activeState.customRoleIds?.includes(r.id) && (
                                  <span
                                    className="badge"
                                    style={{ fontSize: '0.58rem', color: '#e6c580', borderColor: 'rgba(196, 152, 82, 0.5)' }}
                                    title="Custom character added for this game"
                                  >
                                    Custom
                                  </span>
                                )}
                                {activeState.editedBaseRoles?.[r.id] && (
                                  <span
                                    className="badge"
                                    style={{ fontSize: '0.58rem', color: '#f09d67', borderColor: 'rgba(224, 122, 66, 0.5)' }}
                                    title="Edited for this game"
                                  >
                                    Edited
                                  </span>
                                )}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                                {inPlayMark === 'in' && (
                                  <span className="badge" style={{ fontSize: '0.6rem', color: '#b4e6bc', borderColor: 'rgba(126, 184, 134, 0.55)' }}>
                                    In Play
                                  </span>
                                )}
                                {inPlayMark === 'out' && (
                                  <span className="badge" style={{ fontSize: '0.6rem', color: 'var(--text-muted)' }}>
                                    Out
                                  </span>
                                )}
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
                                {isStoryteller && (
                                  <button
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      setMiniCharEditorRoleId(r.id);
                                      setShowMiniCharEditor(true);
                                    }}
                                    title={`Edit ${r.name} for this game`}
                                    aria-label={`Edit ${r.name} for this game`}
                                    style={{
                                      background: 'transparent',
                                      border: 'none',
                                      color: 'var(--text-muted)',
                                      cursor: 'pointer',
                                      padding: '0.15rem',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      opacity: 0.72,
                                    }}
                                  >
                                    <Pencil size={12} />
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="serif-body" style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.32 }}>
                              {r.ability}
                            </div>
                          </div>
                        </div>
                        );
                      })}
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
          ), (
            <button
              type="button"
              className={`btn btn-sm ${compactScriptDrawer ? 'btn-brass' : ''}`}
              aria-pressed={compactScriptDrawer}
              title={compactScriptDrawer ? 'Show full script abilities' : 'Show role tokens only'}
              onClick={() => handleToggleCompactScriptDrawer(!compactScriptDrawer)}
              style={{ padding: '0.14rem 0.42rem', fontSize: '0.66rem', gap: '0.24rem' }}
            >
              <LayoutGrid size={11} />
              <span>Tokens</span>
            </button>
          ))}

          {(sideTab === 'history' || isPanelUndocked('right:history')) && wrapDockablePanel('right:history', (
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
                      Day {v.day}: {v.nominator} → {v.nominee} ({v.isSecret && !canSeeGrim ? 'Secret' : v.votes})
                      {v.isSecret && canSeeGrim && (
                        <span style={{ marginLeft: '0.35rem', fontSize: '0.68rem', color: '#dfc7f5' }}>
                          [Secret]
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                      {v.isSecret && !canSeeGrim
                        ? 'Secret vote (tally hidden from town)'
                        : !canSeeGrim && !tableVisibility.showVoterNames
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
          ))}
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
        coStSentToasts={coStSentToasts}
        onDismissCoStSentToast={dismissCoStSentToast}
        onViewCoStSentNotice={(notice) => setActiveNotice(notice)}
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
          send({ type: 'accept_voice_invite', targetId: inv.id });
        }}
        send={send}
      />

      <ScriptLoaderModal
        open={showScriptLoader}
        currentScriptId={scriptLoaderSlot === 'shadow' ? (state.shadow?.script?.id || '') : state.script.id}
        onClose={() => setShowScriptLoader(false)}
        onSelectScript={handleScriptChange}
      />
      <QuickRenameModal
        open={showQuickRename}
        onClose={() => setShowQuickRename(false)}
        rawRoles={rawTableRoles}
        tableAliases={state.roleAliases}
        user={user}
        onSave={handleSaveRoleAliases}
      />
      <MiniCharacterEditorModal
        open={showMiniCharEditor}
        onClose={() => setShowMiniCharEditor(false)}
        roles={activeState.script.roles}
        editedBaseRoles={activeState.editedBaseRoles}
        customRoleIds={activeState.customRoleIds}
        initialRoleId={miniCharEditorRoleId}
        user={user}
        onUpsertRole={(role) =>
          send({
            type: 'upsert_game_role',
            gameSlot: effectiveSlot,
            role,
          })
        }
        onRevertRole={(roleId) =>
          send({
            type: 'revert_game_role',
            gameSlot: effectiveSlot,
            roleId,
          })
        }
        onDeleteRole={(roleId) =>
          send({
            type: 'delete_game_role',
            gameSlot: effectiveSlot,
            roleId,
          })
        }
      />
      <NightOrderModal
        open={showNightOrder}
        roles={getAllRolesForSlot(state, effectiveSlot, PLATFORM_WANDERERS)}
        jinxes={activeState.script.jinxes}
        players={activeState.players}
        bluffs={activeState.bluffs || []}
        notices={(state.notices || []).filter((n) => (n.gameSlot === 'shadow' ? 'shadow' : 'hearth') === effectiveSlot)}
        nightCompletedSteps={activeState.nightCompletedSteps}
        customNightSteps={activeState.customNightSteps}
        dayNumber={activeState.dayNumber}
        isStoryteller={isStoryteller}
        canSeeGrim={canSeeGrim}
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
        onUpsertCustomNightStep={(customNightStep) =>
          send({
            type: 'upsert_custom_night_step',
            gameSlot: effectiveSlot,
            customNightStep,
          })
        }
        onRemoveCustomNightStep={(stepId) =>
          send({
            type: 'remove_custom_night_step',
            gameSlot: effectiveSlot,
            stepId,
          })
        }
        onReorderCustomNightStep={(stepId, stepOrder) =>
          send({
            type: 'reorder_custom_night_step',
            gameSlot: effectiveSlot,
            stepId,
            stepOrder,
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
        onRespond={
          !isSpectator && !isStoryteller && activeNotice?.targetId === youId
            ? (payload) =>
                send({
                  type: 'respond_player_notice',
                  noticeId: payload.noticeId,
                  playerIds: payload.playerIds,
                  roleIds: payload.roleIds,
                  choice: payload.choice,
                })
            : undefined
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
            (isPrimaryHost
              ? state.hostName
              : allCoHosts.find((ch) => ch.id === youId)?.name ||
                you?.name ||
                (state.spectators || []).find((sp) => sp.id === youId)?.name) ||
            user?.displayName ||
            playerName,
          pronouns:
            (isPrimaryHost
              ? state.hostPronouns
              : allCoHosts.find((ch) => ch.id === youId)?.pronouns) ??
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
          whisperTrailDisplayMode,
          avatarUrl:
            (user && !user.isGuest ? user.avatarUrl : undefined) || loadLocalBaseAvatarUrl(),
          waxSealColor: user?.waxSealColor || 'crimson',
          speakingColor:
            (isPrimaryHost
              ? state.hostSpeakingColor
              : allCoHosts.find((ch) => ch.id === youId)?.speakingColor) ||
            user?.speakingColor ||
            'amber',
          nameplateTheme:
            (isPrimaryHost
              ? state.hostNameplateTheme
              : allCoHosts.find((ch) => ch.id === youId)?.nameplateTheme) ||
            (user && !user.isGuest ? user.nameplateTheme : undefined) ||
            ((localStorage.getItem('wt_nameplate_theme') as typeof user extends { nameplateTheme?: infer T } ? T : never) || 'none'),
          nameplateStyle:
            (isPrimaryHost
              ? state.hostNameplateStyle
              : allCoHosts.find((ch) => ch.id === youId)?.nameplateStyle) ||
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
          roleAliases={state.roleAliases}
          defaultRoleNames={defaultRoleNames}
          canSaveAliasesToAccount={Boolean(user && !user.isGuest)}
          onQuickRenameRole={handleQuickRenameRole}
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
          onSetPerceivedRole={(targetId, perceivedRoleId) =>
            send({ type: 'set_perceived_role', gameSlot: effectiveSlot, targetId, perceivedRoleId })
          }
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
            setRightPanelTempOpen(false);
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
        onStartNomination={(nomineeId, nominatorId, isSecret) => {
          const payload: Record<string, unknown> = {
            type: 'start_nomination',
            gameSlot: effectiveSlot,
            nomineeId,
          };
          if (nominatorId) {
            payload.nominatorId = nominatorId;
          }
          if (isSecret) {
            payload.isSecret = true;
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

      {showSecretKnockModal && isStoryteller && (
        <div
          className="modal-backdrop"
          onClick={() => setShowSecretKnockModal(false)}
        >
          <div
            className="card"
            data-testid="secret-knock-modal"
            style={{
              width: '100%',
              maxWidth: '420px',
              padding: '1.35rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <Lock size={16} color="#c49852" />
                <h3 className="display-title" style={{ margin: 0, fontSize: '1.08rem' }}>
                  Secret Knock
                </h3>
              </span>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                onClick={() => setShowSecretKnockModal(false)}
                aria-label="Close Secret Knock settings"
              >
                <X size={14} />
              </button>
            </div>
            <p className="serif-body" style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              Protect your table on stream. Copy Invite embeds the Secret Knock in a one-click link and helps keep your stream from experiencing unwanted tavern drop-ins.
            </p>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input
                className="input"
                maxLength={40}
                placeholder="Leave blank to disable Secret Knock"
                value={stKnockDraft}
                onChange={(e) => setStKnockDraft(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setStKnockDraft(generateRandomSecretKnock())}
              >
                Generate
              </button>
            </div>
            {stKnockDraft.trim() && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem' }}>
                {(
                  [
                    { id: 'all', label: 'Players & Spectators', desc: 'Everyone needs the knock' },
                    { id: 'players', label: 'Players Only', desc: 'Spectators may watch freely' },
                  ] as const
                ).map((opt) => {
                  const active = stKnockScopeDraft === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStKnockScopeDraft(opt.id)}
                      style={{
                        padding: '0.42rem 0.5rem',
                        borderRadius: '6px',
                        textAlign: 'left',
                        cursor: 'pointer',
                        border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                        background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                        color: active ? '#f2e6cf' : 'var(--text-secondary)',
                      }}
                    >
                      <div style={{ fontSize: '0.74rem', fontWeight: 600 }}>{opt.label}</div>
                      <div style={{ fontSize: '0.63rem', color: 'var(--text-muted)' }}>{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              {state.hasSecretKnock ? (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => {
                    send({ type: 'set_secret_knock', secretKnock: '', secretKnockScope: '' });
                    saveStoredSecretKnock(code, '');
                    setSecretKnock('');
                    setShowSecretKnockModal(false);
                  }}
                >
                  Disable Knock
                </button>
              ) : (
                <span />
              )}
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button type="button" className="btn btn-sm" onClick={() => setShowSecretKnockModal(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    const cleaned = stKnockDraft.trim();
                    send({
                      type: 'set_secret_knock',
                      secretKnock: cleaned,
                      secretKnockScope: cleaned ? stKnockScopeDraft : '',
                    });
                    saveStoredSecretKnock(code, cleaned);
                    setSecretKnock(cleaned);
                    setShowSecretKnockModal(false);
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {seatKnockModal && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 92 }}
          onClick={() => {
            setSeatKnockModal(null);
            setSeatKnockError('');
          }}
        >
          <div
            className="card"
            data-testid="seat-secret-knock-modal"
            style={{
              width: 'min(430px, 94vw)',
              padding: '1.1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <Lock size={16} color="#c49852" />
                <h3 className="display-title" style={{ margin: 0, fontSize: '1.08rem' }}>
                  {seatKnockModal.mode === 'claim_seat'
                    ? `Secret Knock for Seat ${seatKnockModal.seatNumber}`
                    : 'Secret Knock Required to Sit'}
                </h3>
              </span>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                onClick={() => {
                  setSeatKnockModal(null);
                  setSeatKnockError('');
                }}
                aria-label="Close Secret Knock prompt"
              >
                <X size={14} />
              </button>
            </div>
            <p className="serif-body" style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              This table requires a Secret Knock to take a seat. Enter the Secret Knock passcode below to claim your seat, or ask the Storyteller to approve your seat request instead.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = seatKnockInput.trim();
                if (!cleaned) {
                  setSeatKnockError('Enter the Secret Knock passcode, or request Storyteller approval below.');
                  return;
                }
                setSeatKnockError('');
                if (seatKnockModal.mode === 'claim_seat') {
                  send({ type: 'claim_seat', targetId: seatKnockModal.targetId, secretKnock: cleaned });
                } else {
                  send({ type: 'take_seat', secretKnock: cleaned });
                }
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
            >
              <input
                className="input"
                data-testid="seat-secret-knock-input"
                aria-label="Secret Knock passcode"
                autoFocus
                maxLength={40}
                placeholder="Enter Secret Knock..."
                value={seatKnockInput}
                onChange={(e) => {
                  setSeatKnockInput(e.target.value);
                  if (seatKnockError) setSeatKnockError('');
                }}
              />
              {seatKnockError && (
                <div
                  data-testid="seat-secret-knock-error"
                  style={{
                    fontSize: '0.8rem',
                    color: '#f5b8b8',
                    background: 'rgba(139, 30, 38, 0.22)',
                    border: '1px solid var(--border-crimson)',
                    borderRadius: '6px',
                    padding: '0.45rem 0.65rem',
                  }}
                >
                  {seatKnockError}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-testid="seat-secret-knock-request-st"
                  className="btn btn-sm"
                  onClick={() => {
                    if (seatKnockModal.mode === 'claim_seat') {
                      send({ type: 'claim_seat', targetId: seatKnockModal.targetId });
                    } else {
                      send({ type: 'take_seat' });
                    }
                    setSeatKnockModal(null);
                    setSeatKnockInput('');
                    setSeatKnockError('');
                  }}
                >
                  Request ST Approval
                </button>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setSeatKnockModal(null);
                      setSeatKnockError('');
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-testid="seat-secret-knock-submit"
                    className="btn btn-sm btn-primary"
                  >
                    {state.seatApprovalRequired ? 'Submit & Request Seat' : 'Submit & Claim Seat'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <FloatingPanelMinimizedTray
        items={minimizedFloatingItems}
        onRestore={focusOrRestorePanel}
        onDock={dockPanel}
      />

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
