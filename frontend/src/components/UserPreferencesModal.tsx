import React, { useEffect, useRef, useState } from 'react';
import { Check, Hand, ImagePlus, Keyboard, Lock, Palette, RotateCcw, SlidersHorizontal, Sparkles, Trash2, User, X } from 'lucide-react';
import { RoleIcon } from './RoleIcon';
import { FossNotice } from './FossNotice';
import { SupporterBadge } from './SupporterBadge';
import { NominationPointerGraphic } from './TownCircle';
import { PTT_KEY_PRESETS, formatKeyCode } from './AuthModals';
import {
  DEFAULT_KEYBINDS,
  formatKeybindCode,
  KEYBIND_DEFINITIONS,
  resolveKeybinds,
  type KeybindAction,
  type KeybindsMap,
} from '../keybinds';
import {
  applyTableTheme,
  DEFAULT_NAMEPLATE_STYLE,
  DEFAULT_NAMEPLATE_THEME,
  DEFAULT_SPEAKING_COLOR,
  DEFAULT_TABLE_THEME,
  DEFAULT_WAX_SEAL_COLOR,
  getNameplateTheme,
  getSpeakingColorPalette,
  NAMEPLATE_STYLES,
  NAMEPLATE_THEMES,
  SPEAKING_COLORS,
  TABLE_THEMES,
  WAX_SEAL_COLORS,
} from '../themes';
import { DEFAULT_TOKEN_ART_STYLE, TOKEN_ART_STYLES } from '../tokenArt';
import {
  getWhisperTrailDisplayMode,
  getWhisperTrailStyle,
  saveWhisperTrailDisplayMode,
  saveWhisperTrailStyle,
  WHISPER_TRAIL_DISPLAY_OPTIONS,
  WHISPER_TRAIL_STYLES,
  type WhisperTrailDisplayMode,
  type WhisperTrailStyle,
} from '../whisperTrail';
import { api } from '../api/client';
import {
  getDisableNameplateAnimations,
  getRawDisableGifAnimations,
  getReduceUiAnimations,
  saveDisableGifAnimations,
  saveDisableNameplateAnimations,
  saveReduceUiAnimations,
} from '../avatarMotion';
import { BASE_AVATARS, isBaseAvatarUrl } from '../baseAvatars';
import { AvatarImage } from './AvatarImage';
import { getInitials } from '../utils/initials';
import type { NameplateStyleId, NameplateThemeId, PointerPreference, PointerStyle, Role, SpeakingColorId, TableThemeId, TokenArtStyle, WaxSealColorId } from '../types/game';

export interface UserPreferencesValues {
  displayName: string;
  pronouns: string;
  pttKey: string;
  nominationPointer: PointerStyle;
  pointerPreference: PointerPreference;
  tableTheme: TableThemeId;
  tokenArtStyle: TokenArtStyle;
  whisperTrailStyle?: WhisperTrailStyle;
  whisperTrailDisplayMode?: WhisperTrailDisplayMode;
  avatarUrl: string;
  waxSealColor: WaxSealColorId;
  speakingColor: SpeakingColorId;
  nameplateTheme: NameplateThemeId;
  nameplateStyle: NameplateStyleId;
  keybinds: KeybindsMap;
}

const MAX_AVATAR_RAW_BYTES = 10 * 1024 * 1024;
const MAX_AVATAR_DATA_URL_LEN = 115_000;

async function processPortraitFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error('Please choose a JPEG, PNG, WebP, or GIF image.');
  }
  if (file.size > MAX_AVATAR_RAW_BYTES) {
    throw new Error('Image is too large (max 10 MB).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image file.'));
      el.src = objectUrl;
    });
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable in this browser.');

    const srcSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = ((img.naturalWidth || img.width) - srcSide) / 2;
    const sy = ((img.naturalHeight || img.height) - srcSide) / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, srcSide, srcSide, 0, 0, size, size);

    // Prefer WebP for compact size; fall back to JPEG if unsupported or too large.
    let dataUrl = canvas.toDataURL('image/webp', 0.85);
    if (!dataUrl.startsWith('data:image/webp;base64,') || dataUrl.length > MAX_AVATAR_DATA_URL_LEN) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    }
    if (dataUrl.length > MAX_AVATAR_DATA_URL_LEN) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.68);
    }
    if (dataUrl.length > MAX_AVATAR_DATA_URL_LEN) {
      throw new Error('Portrait image could not be compressed small enough.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface Props {
  open: boolean;
  title?: string;
  subtitle?: string;
  initialValues: UserPreferencesValues;
  showPointerOption: boolean;
  hasPro?: boolean;
  isGuest?: boolean;
  allowEmptyDisplayName?: boolean;
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onSave: (values: UserPreferencesValues) => Promise<void> | void;
}

const PRONOUN_PRESETS = ['she/her', 'he/him', 'they/them', 'she/they', 'he/they'];

const POINTER_OPTIONS: { id: PointerStyle; label: string; desc: string }[] = [
  { id: 'clock_hand', label: 'Clock Hands', desc: 'Wrought iron' },
  { id: 'axe', label: 'Axe & Mace', desc: 'Forged iron' },
  { id: 'dagger', label: 'Twin Daggers', desc: 'Matte charcoal' },
];

const POINTER_PREFERENCE_OPTIONS: { id: PointerPreference; label: string; desc: string }[] = [
  { id: 'storyteller', label: "Storyteller's Choice", desc: 'Follow each table host' },
  { id: 'personal', label: 'My Personal Style', desc: 'Always show my pointer' },
];

const PREVIEW_CITIZEN_ROLE: Role = {
  id: 'preview_oracle',
  name: 'Teacup Oracle',
  team: 'citizen',
  ability: '',
  firstNight: 0,
  firstNightReminder: '',
  otherNight: 0,
  otherNightReminder: '',
  reminders: [],
  setup: false,
  iconKey: 'crystal_orb',
};

const PREVIEW_FIEND_ROLE: Role = {
  id: 'preview_wolf',
  name: 'Hollow Wolf',
  team: 'fiend',
  ability: '',
  firstNight: 0,
  firstNightReminder: '',
  otherNight: 0,
  otherNightReminder: '',
  reminders: [],
  setup: false,
  iconKey: 'wolf',
};

export const UserPreferencesModal: React.FC<Props> = ({
  open,
  title = 'User Preferences',
  subtitle,
  initialValues,
  showPointerOption,
  hasPro = false,
  isGuest = false,
  allowEmptyDisplayName = false,
  busy = false,
  error,
  onClose,
  onSave,
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'appearance' | 'shortcuts'>('profile');
  const [displayName, setDisplayName] = useState(initialValues.displayName);
  const [pronouns, setPronouns] = useState(initialValues.pronouns);
  const [pttKey, setPttKey] = useState(initialValues.pttKey || 'KeyV');
  const [pointer, setPointer] = useState<PointerStyle>(initialValues.nominationPointer || 'clock_hand');
  const [pointerPref, setPointerPref] = useState<PointerPreference>(
    initialValues.pointerPreference || 'storyteller'
  );
  const [tableTheme, setTableTheme] = useState<TableThemeId>(
    hasPro ? initialValues.tableTheme || DEFAULT_TABLE_THEME : DEFAULT_TABLE_THEME
  );
  const [tokenArtStyle, setTokenArtStyle] = useState<TokenArtStyle>(
    initialValues.tokenArtStyle || DEFAULT_TOKEN_ART_STYLE
  );
  const [whisperTrailStyle, setWhisperTrailStyle] = useState<WhisperTrailStyle>(() =>
    initialValues.whisperTrailStyle || getWhisperTrailStyle()
  );
  const [whisperTrailDisplayMode, setWhisperTrailDisplayMode] = useState<WhisperTrailDisplayMode>(() =>
    initialValues.whisperTrailDisplayMode || getWhisperTrailDisplayMode()
  );
  const [disableGifAnimations, setDisableGifAnimations] = useState<boolean>(() =>
    getRawDisableGifAnimations()
  );
  const [disableNameplateAnimations, setDisableNameplateAnimations] = useState<boolean>(() =>
    getDisableNameplateAnimations()
  );
  const [reduceUiAnimations, setReduceUiAnimations] = useState<boolean>(() =>
    getReduceUiAnimations()
  );
  const [avatarUrl, setAvatarUrl] = useState<string>(() => {
    const val = (initialValues.avatarUrl || '').trim();
    return val && (hasPro || isBaseAvatarUrl(val)) ? val : '';
  });
  const [waxSealColor, setWaxSealColor] = useState<WaxSealColorId>(
    hasPro ? initialValues.waxSealColor || DEFAULT_WAX_SEAL_COLOR : DEFAULT_WAX_SEAL_COLOR
  );
  const [speakingColor, setSpeakingColor] = useState<SpeakingColorId>(
    hasPro ? initialValues.speakingColor || DEFAULT_SPEAKING_COLOR : DEFAULT_SPEAKING_COLOR
  );
  const [nameplateTheme, setNameplateTheme] = useState<NameplateThemeId>(
    initialValues.nameplateTheme || DEFAULT_NAMEPLATE_THEME
  );
  const [nameplateStyle, setNameplateStyle] = useState<NameplateStyleId>(
    initialValues.nameplateStyle || DEFAULT_NAMEPLATE_STYLE
  );
  const [keybinds, setKeybinds] = useState<KeybindsMap>(() =>
    resolveKeybinds(initialValues.keybinds, initialValues.pttKey)
  );
  const [capturingAction, setCapturingAction] = useState<KeybindAction | null>(null);
  const [keybindNotice, setKeybindNotice] = useState<string | null>(null);
  const [lockedWaxNotice, setLockedWaxNotice] = useState<string | null>(null);
  const [lockedSpeakingNotice, setLockedSpeakingNotice] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [lockedPortraitNotice, setLockedPortraitNotice] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [lockedThemeNotice, setLockedThemeNotice] = useState<string | null>(null);
  const [capturingPtt, setCapturingPtt] = useState(false);
  const [hoveredWax, setHoveredWax] = useState<WaxSealColorId | null>(null);
  const [hoveredSpeaking, setHoveredSpeaking] = useState<SpeakingColorId | null>(null);
  const [hoveredNameplate, setHoveredNameplate] = useState<NameplateThemeId | null>(null);
  const [hoveredNameplateStyle, setHoveredNameplateStyle] = useState<NameplateStyleId | null>(null);
  const [hoveredTheme, setHoveredTheme] = useState<TableThemeId | null>(null);
  const [hoveredTokenArt, setHoveredTokenArt] = useState<TokenArtStyle | null>(null);
  const [hoveredPointer, setHoveredPointer] = useState<PointerStyle | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setActiveTab('profile');
    setDisplayName(initialValues.displayName);
    setPronouns(initialValues.pronouns);
    setPttKey(initialValues.pttKey || 'KeyV');
    setPointer(initialValues.nominationPointer || 'clock_hand');
    setPointerPref(initialValues.pointerPreference || 'storyteller');
    setTableTheme(hasPro ? initialValues.tableTheme || DEFAULT_TABLE_THEME : DEFAULT_TABLE_THEME);
    setTokenArtStyle(initialValues.tokenArtStyle || DEFAULT_TOKEN_ART_STYLE);
    setWhisperTrailStyle(initialValues.whisperTrailStyle || getWhisperTrailStyle());
    setWhisperTrailDisplayMode(
      initialValues.whisperTrailDisplayMode || getWhisperTrailDisplayMode()
    );
    setDisableGifAnimations(getRawDisableGifAnimations());
    setDisableNameplateAnimations(getDisableNameplateAnimations());
    setReduceUiAnimations(getReduceUiAnimations());
    setAvatarUrl(
      initialValues.avatarUrl && (hasPro || isBaseAvatarUrl(initialValues.avatarUrl))
        ? initialValues.avatarUrl
        : ''
    );
    setWaxSealColor(hasPro ? initialValues.waxSealColor || DEFAULT_WAX_SEAL_COLOR : DEFAULT_WAX_SEAL_COLOR);
    setSpeakingColor(hasPro ? initialValues.speakingColor || DEFAULT_SPEAKING_COLOR : DEFAULT_SPEAKING_COLOR);
    setNameplateTheme(initialValues.nameplateTheme || DEFAULT_NAMEPLATE_THEME);
    setNameplateStyle(initialValues.nameplateStyle || DEFAULT_NAMEPLATE_STYLE);
    setKeybinds(resolveKeybinds(initialValues.keybinds, initialValues.pttKey));
    setCapturingAction(null);
    setKeybindNotice(null);
    setLockedWaxNotice(null);
    setLockedSpeakingNotice(null);
    setAvatarError(null);
    setLockedPortraitNotice(false);
    setLockedThemeNotice(null);
    setCapturingPtt(false);
    setHoveredWax(null);
    setHoveredSpeaking(null);
    setHoveredNameplate(null);
    setHoveredNameplateStyle(null);
    setHoveredTheme(null);
    setHoveredPointer(null);
  }, [open, hasPro, initialValues]);

  useEffect(() => {
    if (!open || !capturingAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingAction(null);
        setKeybindNotice(null);
        return;
      }
      if (capturingAction === 'pushToTalk' && e.code === 'Space') {
        setKeybindNotice('Spacebar is reserved for Raise Hand / Cast Vote and cannot be used for Push-to-Talk.');
        setCapturingAction(null);
        return;
      }
      setKeybindNotice(null);
      setKeybinds((prev) => ({ ...prev, [capturingAction]: e.code }));
      if (capturingAction === 'pushToTalk') {
        setPttKey(e.code);
      }
      setCapturingAction(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, capturingAction]);

  if (!open) return null;

  const handleClose = () => {
    // Revert any unsaved live theme preview back to the saved theme.
    applyTableTheme(hasPro ? initialValues.tableTheme || DEFAULT_TABLE_THEME : DEFAULT_TABLE_THEME);
    onClose();
  };

const MAX_ANIMATED_AVATAR_BYTES = 3 * 1024 * 1024; // 3 MB

async function isAnimatedImageFile(file: File): Promise<boolean> {
  if (file.type === 'image/gif' || /\.gif$/i.test(file.name)) return true;
  if (file.type === 'image/webp' || /\.webp$/i.test(file.name)) {
    try {
      const header = new Uint8Array(await file.slice(0, 64).arrayBuffer());
      for (let i = 0; i + 4 <= header.length; i++) {
        if (
          header[i] === 0x41 && // 'A'
          header[i + 1] === 0x4e && // 'N'
          header[i + 2] === 0x49 && // 'I'
          header[i + 3] === 0x4d // 'M'
        ) {
          return true;
        }
      }
    } catch {
      return false;
    }
  }
  return false;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, b64] = dataUrl.split(',');
  const mimeMatch = /data:([^;]+);base64/.exec(meta || '');
  const mime = mimeMatch ? mimeMatch[1] : 'image/webp';
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

  const handlePortraitPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarError(null);
    setAvatarBusy(true);
    try {
      const animated = await isAnimatedImageFile(file);
      if (animated) {
        if (file.size > MAX_ANIMATED_AVATAR_BYTES) {
          throw new Error('Animated portraits must be 3 MB or smaller. Try a shorter or smaller GIF/WebP.');
        }
        const uploaded = await api.uploadAvatar(file, file.name || 'avatar.gif');
        setAvatarUrl(uploaded.avatarUrl);
      } else {
        const processed = await processPortraitFile(file);
        try {
          const blob = dataUrlToBlob(processed);
          const ext = blob.type === 'image/jpeg' ? 'jpg' : 'webp';
          const uploaded = await api.uploadAvatar(blob, `avatar.${ext}`);
          setAvatarUrl(uploaded.avatarUrl);
        } catch (uploadErr) {
          // Fallback to inline data URL only when running without a database in dev mode
          const msg = uploadErr instanceof Error ? uploadErr.message : '';
          if (/database unavailable/i.test(msg)) {
            setAvatarUrl(processed);
          } else {
            throw uploadErr;
          }
        }
      }
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Could not process image.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = displayName.trim();
    if (allowEmptyDisplayName) {
      if (trimmedName.length === 1) return;
    } else if (trimmedName.length < 2) {
      return;
    }
    const resolvedPtt = pttKey && pttKey !== 'Space' ? pttKey : 'KeyV';
    saveWhisperTrailStyle(whisperTrailStyle);
    saveWhisperTrailDisplayMode(whisperTrailDisplayMode);
    saveDisableGifAnimations(disableGifAnimations);
    saveDisableNameplateAnimations(disableNameplateAnimations);
    saveReduceUiAnimations(reduceUiAnimations);
    void onSave({
      displayName: trimmedName,
      pronouns: pronouns.trim(),
      pttKey: resolvedPtt,
      nominationPointer: pointer,
      pointerPreference: pointerPref,
      tableTheme: hasPro ? tableTheme : DEFAULT_TABLE_THEME,
      tokenArtStyle,
      whisperTrailStyle,
      whisperTrailDisplayMode,
      avatarUrl: hasPro || isBaseAvatarUrl(avatarUrl) ? avatarUrl : '',
      waxSealColor: hasPro ? waxSealColor : DEFAULT_WAX_SEAL_COLOR,
      speakingColor: hasPro ? speakingColor : DEFAULT_SPEAKING_COLOR,
      nameplateTheme,
      nameplateStyle,
      keybinds: { ...keybinds, pushToTalk: resolvedPtt },
    });
  };

  return (
    <div className="modal-backdrop" onClick={handleClose}>
      <form
        className="modal-panel"
        style={{
          maxWidth: activeTab === 'appearance' ? '860px' : activeTab === 'shortcuts' ? '620px' : '490px',
          maxHeight: '90vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div>
          <h2
            className="display-title"
            style={{ margin: 0, fontSize: '1.25rem', color: '#f2e6cf', display: 'flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <SlidersHorizontal size={17} style={{ color: '#c49852' }} />
            {title}
          </h2>
          {subtitle && (
            <p style={{ margin: '0.3rem 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              {subtitle}
            </p>
          )}
        </div>

        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label="Preferences sections"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '0.35rem',
            padding: '0.25rem',
            borderRadius: '8px',
            background: 'rgba(12, 10, 9, 0.55)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {(
            [
              { id: 'profile', label: 'Profile', icon: <User size={13} /> },
              { id: 'appearance', label: 'Appearance', icon: <Palette size={13} /> },
              { id: 'shortcuts', label: 'Shortcuts', icon: <Keyboard size={13} /> },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setCapturingAction(null);
                  setCapturingPtt(false);
                  setActiveTab(tab.id);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.38rem',
                  padding: '0.44rem 0.5rem',
                  borderRadius: '6px',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: active ? '1px solid var(--border-brass)' : '1px solid transparent',
                  background: active ? 'var(--accent-brass-dim)' : 'transparent',
                  color: active ? '#f2e6cf' : 'var(--text-secondary)',
                }}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>

        {error && (
          <div
            style={{
              padding: '0.55rem 0.7rem',
              borderRadius: '7px',
              background: 'rgba(138, 35, 35, 0.25)',
              border: '1px solid var(--border-wax)',
              color: '#f2b8ad',
              fontSize: '0.78rem',
            }}
          >
            {error}
          </div>
        )}

        {activeTab === 'profile' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
            Display Name / Handle
          </label>
          <input
            className="input"
            autoComplete="nickname"
            required={!allowEmptyDisplayName}
            minLength={2}
            maxLength={40}
            placeholder={allowEmptyDisplayName ? 'Optional guest name/handle (e.g. Clara)' : undefined}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <div style={{ marginTop: '0.3rem', fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
            Shown to other players at the table.
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
            Pronouns (optional)
          </label>
          <input
            className="input"
            maxLength={32}
            placeholder="e.g. she/her, he/him, they/them"
            value={pronouns}
            onChange={(e) => setPronouns(e.target.value)}
          />
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.38rem' }}>
            {PRONOUN_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className="badge"
                style={{
                  cursor: 'pointer',
                  textTransform: 'none',
                  letterSpacing: '0.02em',
                  borderColor: pronouns === preset ? 'var(--border-brass)' : undefined,
                  background: pronouns === preset ? 'var(--accent-brass-dim)' : undefined,
                  color: pronouns === preset ? '#efe5d1' : undefined,
                }}
                onClick={() => setPronouns(pronouns === preset ? '' : preset)}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
            Push-to-Talk Key <span style={{ color: 'var(--text-muted)' }}>(Space is reserved for Raise Hand)</span>
          </label>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {PTT_KEY_PRESETS.map((preset) => (
              <button
                key={preset.code}
                type="button"
                className="badge"
                style={{
                  cursor: 'pointer',
                  textTransform: 'none',
                  borderColor: pttKey === preset.code ? 'var(--border-brass)' : undefined,
                  background: pttKey === preset.code ? 'var(--accent-brass-dim)' : undefined,
                  color: pttKey === preset.code ? '#efe5d1' : undefined,
                }}
                onClick={() => {
                  setCapturingPtt(false);
                  setPttKey(preset.code);
                }}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              className={`btn btn-sm ${capturingPtt ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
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
                setPttKey(e.code);
                setCapturingPtt(false);
              }}
            >
              {capturingPtt ? 'Press any key…' : `Custom (${formatKeyCode(pttKey)})`}
            </button>
          </div>
        </div>

        {/* Player Portrait: 16 Free Illustrated Avatars + Supporter Custom Upload */}
        <div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              marginBottom: '0.38rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <ImagePlus size={13} style={{ color: 'var(--accent-brass)' }} />
              Player Portrait
            </span>
            <span style={{ fontSize: '0.68rem', color: 'var(--accent-brass)', fontWeight: 600 }}>
              16 Free Illustrated
            </span>
          </label>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
              padding: '0.6rem 0.68rem',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-elevated)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div
                className="display-title"
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: '999px',
                  overflow: 'hidden',
                  flexShrink: 0,
                  background: 'radial-gradient(circle at 35% 30%, var(--pod-avatar-top), var(--pod-avatar-bottom))',
                  border: '1.5px solid var(--border-brass)',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {avatarUrl && (hasPro || isBaseAvatarUrl(avatarUrl)) ? (
                  <AvatarImage
                    src={avatarUrl}
                    alt={displayName || 'Portrait preview'}
                    freezeOverride={disableGifAnimations}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  getInitials(displayName || '?')
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                  Shown on your seat pod when your camera is off. Pick any of the 16 illustrated portraits free, or upload a custom image or animated GIF (up to 3 MB) with a ($4/mo) Patreon membership.
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.42rem', flexWrap: 'wrap' }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    style={{ display: 'none' }}
                    onChange={(e) => void handlePortraitPick(e)}
                  />
                  {hasPro ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={avatarBusy || busy}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <ImagePlus size={12} />
                      {avatarBusy ? 'Processing…' : 'Upload Custom'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ cursor: 'not-allowed', opacity: 0.85 }}
                      onClick={() => setLockedPortraitNotice(true)}
                    >
                      <Lock size={11} /> Upload Custom (Supporter)
                    </button>
                  )}
                  {avatarUrl && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={avatarBusy || busy}
                      onClick={() => {
                        setAvatarUrl('');
                        setAvatarError(null);
                      }}
                    >
                      <Trash2 size={12} /> Use Initials
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label="Free illustrated portraits"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(8, minmax(0, 1fr))',
                gap: '0.38rem',
              }}
            >
              {BASE_AVATARS.map((av) => {
                const selected = avatarUrl === av.url;
                return (
                  <button
                    key={av.key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    title={av.label}
                    disabled={avatarBusy || busy}
                    onClick={() => {
                      setAvatarUrl(av.url);
                      setAvatarError(null);
                      setLockedPortraitNotice(false);
                    }}
                    style={{
                      padding: 0,
                      borderRadius: '999px',
                      aspectRatio: '1 / 1',
                      overflow: 'hidden',
                      border: selected
                        ? '2px solid var(--accent-brass)'
                        : '1.5px solid var(--border-subtle)',
                      boxShadow: selected ? '0 0 0 2px rgba(196, 152, 82, 0.35)' : 'none',
                      background: 'var(--bg-panel)',
                      cursor: 'pointer',
                      transition: 'border-color 0.14s ease, transform 0.12s ease',
                    }}
                  >
                    <img
                      src={av.url}
                      alt={av.label}
                      draggable={false}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
          {avatarError && (
            <div style={{ marginTop: '0.35rem', fontSize: '0.73rem', color: '#f2b8ad' }}>
              {avatarError}
            </div>
          )}
          {lockedPortraitNotice && !hasPro && (
            <div
              style={{
                marginTop: '0.42rem',
                padding: '0.48rem 0.65rem',
                borderRadius: '6px',
                background: 'var(--accent-brass-dim)',
                border: '1px solid var(--border-brass)',
                color: 'var(--text-primary)',
                fontSize: '0.73rem',
                lineHeight: 1.4,
              }}
            >
              Custom Player Portraits require a ($4/mo) Patreon membership. Connect your Patreon from the Lobby to upload a custom seat portrait.
            </div>
          )}
        </div>

        {/* GIF Portrait Animations (Table-wide for all portraits) */}
        <div style={{ marginTop: '0.15rem' }}>
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--text-muted)',
              marginBottom: '0.4rem',
            }}
          >
            GIF Portrait Animations (All Players)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.45rem' }}>
            {([
              {
                disabled: false,
                label: 'Animate GIFs',
                desc: 'Play animated player and Storyteller portraits',
              },
              {
                disabled: true,
                label: 'First Frame Only',
                desc: 'Freeze all GIF portraits across the table',
              },
            ] as const).map((opt) => {
              const active = disableGifAnimations === opt.disabled;
              return (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDisableGifAnimations(opt.disabled)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: '0.16rem',
                    padding: '0.48rem 0.6rem',
                    borderRadius: '8px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    color: active ? '#f2e6cf' : 'var(--text-secondary)',
                    transition: 'border-color 0.15s ease, background 0.15s ease, color 0.15s ease',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 600 }}>{opt.label}</div>
                  <div style={{ fontSize: '0.63rem', color: 'var(--text-muted)', lineHeight: 1.25 }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pride & Heritage Outline Animations */}
        <div style={{ marginTop: '0.2rem' }}>
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--text-muted)',
              marginBottom: '0.4rem',
            }}
          >
            Pride &amp; Heritage Outline Animations
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.45rem' }}>
            {([
              {
                disabled: false,
                label: 'Shimmering',
                desc: 'Gentle animated gradient on Pride & Heritage outlines',
              },
              {
                disabled: true,
                label: 'Static Colors',
                desc: 'Keep Pride & Heritage colors without shimmer motion',
              },
            ] as const).map((opt) => {
              const active = disableNameplateAnimations === opt.disabled;
              return (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={active}
                  data-testid={`nameplate-motion-${opt.disabled ? 'static' : 'shimmer'}`}
                  onClick={() => setDisableNameplateAnimations(opt.disabled)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: '0.16rem',
                    padding: '0.48rem 0.6rem',
                    borderRadius: '8px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    color: active ? '#f2e6cf' : 'var(--text-secondary)',
                    transition: 'border-color 0.15s ease, background 0.15s ease, color 0.15s ease',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 600 }}>{opt.label}</div>
                  <div style={{ fontSize: '0.63rem', color: 'var(--text-muted)', lineHeight: 1.25 }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Reduced Motion (All UI Animations) */}
        <div style={{ marginTop: '0.2rem' }}>
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: 'var(--text-muted)',
              marginBottom: '0.4rem',
            }}
          >
            Interface Motion &amp; Transitions
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.45rem' }}>
            {([
              {
                disabled: false,
                label: 'Standard Motion',
                desc: 'Smooth fades, pops, and hover transitions',
              },
              {
                disabled: true,
                label: 'Reduced Motion',
                desc: 'Turn off UI animations, outline shimmer, and GIF motion',
              },
            ] as const).map((opt) => {
              const active = reduceUiAnimations === opt.disabled;
              return (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={active}
                  data-testid={`ui-motion-${opt.disabled ? 'reduced' : 'standard'}`}
                  onClick={() => setReduceUiAnimations(opt.disabled)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: '0.16rem',
                    padding: '0.48rem 0.6rem',
                    borderRadius: '8px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    color: active ? '#f2e6cf' : 'var(--text-secondary)',
                    transition: 'border-color 0.15s ease, background 0.15s ease, color 0.15s ease',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 600 }}>{opt.label}</div>
                  <div style={{ fontSize: '0.63rem', color: 'var(--text-muted)', lineHeight: 1.25 }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
          </div>
        )}

        {activeTab === 'appearance' && (() => {
          const previewWaxId = hoveredWax ?? waxSealColor;
          const previewWax = WAX_SEAL_COLORS.find((c) => c.id === previewWaxId) ?? WAX_SEAL_COLORS[0];
          const previewSpeakingId = hoveredSpeaking ?? speakingColor;
          const previewSpeaking = getSpeakingColorPalette(previewSpeakingId);
          const previewNameplateId = hoveredNameplate ?? nameplateTheme;
          const previewNameplate = getNameplateTheme(previewNameplateId);
          const previewNameplateDef = NAMEPLATE_THEMES.find((t) => t.id === previewNameplateId) ?? NAMEPLATE_THEMES[0];
          const previewStyle = hoveredNameplateStyle ?? nameplateStyle;
          const previewStyleDef = NAMEPLATE_STYLES.find((s) => s.id === previewStyle) ?? NAMEPLATE_STYLES[1];
          const previewThemeId = hoveredTheme ?? tableTheme;
          const previewTheme = TABLE_THEMES.find((t) => t.id === previewThemeId) ?? TABLE_THEMES[0];
          const previewTokenArtId = hoveredTokenArt ?? tokenArtStyle;
          const previewTokenArtDef = TOKEN_ART_STYLES.find((s) => s.id === previewTokenArtId) ?? TOKEN_ART_STYLES[0];
          const previewPointerId = hoveredPointer ?? pointer;
          const previewPointerDef = POINTER_OPTIONS.find((p) => p.id === previewPointerId) ?? POINTER_OPTIONS[0];
          const previewDisplayName = displayName.trim() || 'Clara';
          const previewPronouns = pronouns.trim() || 'she/her';
          const usePodOutline = Boolean(previewNameplate && previewStyle === 'pod');
          const useHaloPill = Boolean(previewNameplate && previewStyle === 'halo');
          const useBarPill = Boolean(previewNameplate && previewStyle === 'bar');

          return (
          <div className="prefs-appearance-layout">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', minWidth: 0 }}>
        {/* Custom Speaking Glow Color (Inner Circle & Storyteller Supporter Perk) */}
        <div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              marginBottom: '0.38rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Sparkles size={13} style={{ color: 'var(--accent-brass)' }} />
              Speaking Glow Color
            </span>
            <SupporterBadge
              tier="inner_circle"
              locked={!hasPro}
              label={hasPro ? 'Supporter' : '5 colors: Supporter'}
            />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.38rem' }}>
            {SPEAKING_COLORS.map((opt) => {
              const locked = opt.requiresPro && !hasPro;
              const active = speakingColor === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onMouseEnter={() => setHoveredSpeaking(opt.id)}
                  onMouseLeave={() => setHoveredSpeaking((prev) => (prev === opt.id ? null : prev))}
                  onClick={() => {
                    if (locked) {
                      setLockedSpeakingNotice(
                        `${opt.name} requires a ($4/mo) Patreon membership. Connect your Patreon from the Lobby to customize your speaking glow color.`
                      );
                      return;
                    }
                    setLockedSpeakingNotice(null);
                    setSpeakingColor(opt.id);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.42rem',
                    padding: '0.42rem 0.48rem',
                    borderRadius: '7px',
                    cursor: locked ? 'not-allowed' : 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    opacity: locked ? 0.72 : 1,
                    textAlign: 'left',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: '999px',
                      flexShrink: 0,
                      background: opt.swatch,
                      border: `1.5px solid ${opt.bright}`,
                      boxShadow: `0 0 8px rgba(${opt.rgb}, 0.65)`,
                    }}
                  />
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: active ? 600 : 500,
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                    }}
                  >
                    {opt.name}
                  </span>
                  {locked ? (
                    <Lock size={10} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  ) : active ? (
                    <Check size={12} style={{ color: 'var(--accent-brass)', flexShrink: 0 }} />
                  ) : null}
                </button>
              );
            })}
          </div>
          {lockedSpeakingNotice && (
            <div
              style={{
                marginTop: '0.42rem',
                padding: '0.48rem 0.65rem',
                borderRadius: '6px',
                background: 'var(--accent-brass-dim)',
                border: '1px solid var(--border-brass)',
                color: 'var(--text-primary)',
                fontSize: '0.73rem',
                lineHeight: 1.4,
              }}
            >
              {lockedSpeakingNotice}
            </div>
          )}
        </div>

        {/* Nameplate Pride & Heritage Outlines (Free for all signed-in accounts) */}
        <div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              marginBottom: '0.38rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Sparkles size={13} style={{ color: 'var(--accent-brass)' }} />
              Nameplate Outline
            </span>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
              Free for all accounts
            </span>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.35rem' }}>
            {NAMEPLATE_THEMES.map((opt) => {
              const active = nameplateTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.name}
                  aria-pressed={active}
                  onMouseEnter={() => setHoveredNameplate(opt.id)}
                  onMouseLeave={() => setHoveredNameplate((prev) => (prev === opt.id ? null : prev))}
                  onClick={() => setNameplateTheme(opt.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.38rem 0.45rem',
                    borderRadius: '7px',
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    textAlign: 'left',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 18,
                      height: 12,
                      borderRadius: '4px',
                      flexShrink: 0,
                      background: opt.gradient,
                      border: '1px solid rgba(255,255,255,0.22)',
                    }}
                  />
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: active ? 600 : 500,
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                    }}
                  >
                    {opt.name}
                  </span>
                  {active && <Check size={11} style={{ color: 'var(--accent-brass)', flexShrink: 0 }} />}
                </button>
              );
            })}
          </div>
          {nameplateTheme !== 'none' && (
            <div style={{ marginTop: '0.48rem' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                Outline Style (with subtle shimmer)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.35rem' }}>
                {NAMEPLATE_STYLES.map((st) => {
                  const active = nameplateStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      aria-pressed={active}
                      onMouseEnter={() => setHoveredNameplateStyle(st.id)}
                      onMouseLeave={() => setHoveredNameplateStyle((prev) => (prev === st.id ? null : prev))}
                      onClick={() => setNameplateStyle(st.id)}
                      style={{
                        padding: '0.36rem 0.5rem',
                        borderRadius: '7px',
                        cursor: 'pointer',
                        fontSize: '0.72rem',
                        fontWeight: active ? 600 : 500,
                        border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                        background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Custom Vote Wax Seal Color (Inner Circle & Storyteller Supporter Perk) */}
        <div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              marginBottom: '0.38rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Sparkles size={13} style={{ color: 'var(--accent-brass)' }} />
              Vote Wax Seal Color
            </span>
            <SupporterBadge tier="inner_circle" locked={!hasPro} label={hasPro ? 'Supporter' : '5 colors: Supporter'} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.38rem' }}>
            {WAX_SEAL_COLORS.map((opt) => {
              const locked = opt.requiresPro && !hasPro;
              const active = waxSealColor === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onMouseEnter={() => setHoveredWax(opt.id)}
                  onMouseLeave={() => setHoveredWax((prev) => (prev === opt.id ? null : prev))}
                  onClick={() => {
                    if (locked) {
                      setLockedWaxNotice(
                        `${opt.name} requires a ($4/mo) Patreon membership. Connect your Patreon from the Lobby to customize your vote wax seal & supporter flair.`
                      );
                      return;
                    }
                    setLockedWaxNotice(null);
                    setWaxSealColor(opt.id);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.42rem',
                    padding: '0.42rem 0.48rem',
                    borderRadius: '7px',
                    cursor: locked ? 'not-allowed' : 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    opacity: locked ? 0.72 : 1,
                    textAlign: 'left',
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: '999px',
                      flexShrink: 0,
                      background: opt.background,
                      border: `1.5px solid ${opt.border}`,
                      boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.28), 0 1px 3px rgba(0,0,0,0.5)',
                    }}
                  />
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: active ? 600 : 500,
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                    }}
                  >
                    {opt.name.replace(' Wax', '')}
                  </span>
                  {locked ? (
                    <Lock size={10} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                  ) : active ? (
                    <Check size={12} style={{ color: 'var(--accent-brass)', flexShrink: 0 }} />
                  ) : null}
                </button>
              );
            })}
          </div>
          {lockedWaxNotice && (
            <div
              style={{
                marginTop: '0.42rem',
                padding: '0.48rem 0.65rem',
                borderRadius: '6px',
                background: 'var(--accent-brass-dim)',
                border: '1px solid var(--border-brass)',
                color: 'var(--text-primary)',
                fontSize: '0.73rem',
                lineHeight: 1.4,
              }}
            >
              {lockedWaxNotice}
            </div>
          )}
        </div>

        <div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              marginBottom: '0.38rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Palette size={13} style={{ color: 'var(--accent-brass)' }} />
              Table &amp; Token Theme
            </span>
            <SupporterBadge tier="inner_circle" locked={!hasPro} label={hasPro ? 'Supporter' : '3 themes: Supporter'} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.45rem' }}>
            {TABLE_THEMES.map((theme) => {
              const locked = theme.requiresPro && !hasPro;
              const active = tableTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  aria-pressed={active}
                  onMouseEnter={() => setHoveredTheme(theme.id)}
                  onMouseLeave={() => setHoveredTheme((prev) => (prev === theme.id ? null : prev))}
                  onClick={() => {
                    if (locked) {
                      setLockedThemeNotice(
                        `${theme.name} requires a ($4/mo) Patreon membership. Connect your Patreon from the Lobby to unlock all alternate table & token themes.`
                      );
                      return;
                    }
                    setLockedThemeNotice(null);
                    setTableTheme(theme.id);
                    applyTableTheme(theme.id);
                  }}
                  style={{
                    position: 'relative',
                    padding: '0.52rem 0.56rem',
                    borderRadius: '8px',
                    textAlign: 'left',
                    cursor: locked ? 'not-allowed' : 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    opacity: locked ? 0.72 : 1,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.34rem',
                    transition: 'border-color 0.16s ease, background 0.16s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem' }}>
                    {/* Mini tabletop + token + seal swatch */}
                    <div
                      aria-hidden="true"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '3px 6px',
                        borderRadius: '999px',
                        background: theme.swatches.table,
                        border: `1px solid ${theme.swatches.accent}`,
                      }}
                    >
                      <span
                        style={{
                          width: 13,
                          height: 13,
                          borderRadius: '999px',
                          background: theme.swatches.token,
                          border: `1.5px solid ${theme.swatches.accent}`,
                          display: 'inline-block',
                        }}
                      />
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '999px',
                          background: theme.swatches.seal,
                          display: 'inline-block',
                        }}
                      />
                    </div>
                    {locked ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.2rem',
                          fontSize: '0.62rem',
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                        }}
                      >
                        <Lock size={10} /> Supporter
                      </span>
                    ) : active ? (
                      <Check size={14} style={{ color: 'var(--accent-brass)' }} />
                    ) : null}
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: '0.77rem',
                        fontWeight: 600,
                        color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        lineHeight: 1.2,
                      }}
                    >
                      {theme.name}
                    </div>
                    <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', lineHeight: 1.25, marginTop: '0.1rem' }}>
                      {theme.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          {lockedThemeNotice && (
            <div
              style={{
                marginTop: '0.42rem',
                padding: '0.48rem 0.65rem',
                borderRadius: '6px',
                background: 'var(--accent-brass-dim)',
                border: '1px solid var(--border-brass)',
                color: 'var(--text-primary)',
                fontSize: '0.73rem',
                lineHeight: 1.4,
              }}
            >
              {lockedThemeNotice}
            </div>
          )}
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
            Token Art Style
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
            {TOKEN_ART_STYLES.map((opt) => {
              const active = tokenArtStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onMouseEnter={() => setHoveredTokenArt(opt.id)}
                  onMouseLeave={() => setHoveredTokenArt((prev) => (prev === opt.id ? null : prev))}
                  onClick={() => setTokenArtStyle(opt.id)}
                  style={{
                    padding: '0.5rem 0.45rem',
                    borderRadius: '7px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    color: active ? '#f2e6cf' : 'var(--text-secondary)',
                  }}
                >
                  <div style={{ fontSize: '0.76rem', fontWeight: 600 }}>{opt.label}</div>
                  <div style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', marginTop: '0.3rem', lineHeight: 1.35 }}>
            Switch between crisp Engraved Line SVGs, team-tinted Etched Woodcuts, and full-color Painted Emblems (falls back to Engraved Line for icons without raster art).
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
            Nomination Pointer
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.4rem', marginBottom: '0.45rem' }}>
            {POINTER_PREFERENCE_OPTIONS.map((opt) => {
              const active = pointerPref === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPointerPref(opt.id)}
                  style={{
                    padding: '0.45rem 0.5rem',
                    borderRadius: '7px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    color: active ? '#f2e6cf' : 'var(--text-secondary)',
                  }}
                >
                  <div style={{ fontSize: '0.76rem', fontWeight: 600 }}>{opt.label}</div>
                  <div style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
            {POINTER_OPTIONS.map((opt) => {
              const active = pointer === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onMouseEnter={() => setHoveredPointer(opt.id)}
                  onMouseLeave={() => setHoveredPointer((prev) => (prev === opt.id ? null : prev))}
                  onClick={() => setPointer(opt.id)}
                  style={{
                    padding: '0.5rem 0.45rem',
                    borderRadius: '7px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    color: active ? '#f2e6cf' : 'var(--text-secondary)',
                  }}
                >
                  <div style={{ fontSize: '0.78rem', fontWeight: 600 }}>{opt.label}</div>
                  <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', marginTop: '0.32rem', lineHeight: 1.35 }}>
            {pointerPref === 'personal'
              ? 'Always displays your chosen pointer style on your screen, even at other Storytellers\' tables.'
              : showPointerOption
              ? 'Used when you host tables. When playing at other tables, you will see that Storyteller\'s pointer.'
              : 'Follows each table Storyteller\'s pointer. Switch to My Personal Style to always see your own.'}
          </div>
        </div>

        {/* Neighbor Whisper Trail Style (Free for everyone) */}
        <div>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.4rem',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
              marginBottom: '0.38rem',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Sparkles size={13} style={{ color: 'var(--accent-brass)' }} />
              Neighbor Whisper Trail
            </span>
            <span style={{ fontSize: '0.68rem', color: 'var(--accent-brass)', fontWeight: 600 }}>
              Free
            </span>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.4rem', marginBottom: '0.45rem' }}>
            {WHISPER_TRAIL_DISPLAY_OPTIONS.map((opt) => {
              const active = whisperTrailDisplayMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  data-testid={`whisper-trail-display-${opt.id}`}
                  onClick={() => setWhisperTrailDisplayMode(opt.id)}
                  style={{
                    padding: '0.45rem 0.5rem',
                    borderRadius: '7px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    color: active ? '#f2e6cf' : 'var(--text-secondary)',
                  }}
                >
                  <div style={{ fontSize: '0.76rem', fontWeight: 600 }}>{opt.label}</div>
                  <div style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.38rem' }}>
            {WHISPER_TRAIL_STYLES.map((opt) => {
              const active = whisperTrailStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setWhisperTrailStyle(opt.id)}
                  style={{
                    padding: '0.46rem 0.48rem',
                    borderRadius: '7px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    color: active ? '#f2e6cf' : 'var(--text-secondary)',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 600 }}>{opt.label}</div>
                  <div style={{ fontSize: '0.63rem', color: 'var(--text-muted)', lineHeight: 1.25 }}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', marginTop: '0.32rem', lineHeight: 1.35 }}>
            {whisperTrailDisplayMode === 'smoke'
              ? 'Shows all neighbor whispers on your screen as subtle Whisper Smoke. Your chosen trail above is still used when others view your whispers.'
              : 'Displays each player\'s chosen whisper trail across the circle. Longer whispers travel larger (capped).'}
          </div>
        </div>
          </div>

          {/* Right-side Live Appearance Preview */}
          <aside className="prefs-appearance-preview" aria-label="Appearance live preview">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--text-muted)',
                }}
              >
                Live Preview
              </span>
            </div>

            {/* 1. Seat Pod, Speaking Glow & Nameplate Outline */}
            <div
              style={{
                padding: '0.7rem',
                borderRadius: '10px',
                border: `1px solid ${previewTheme.swatches.accent}44`,
                background: `radial-gradient(circle at 50% 25%, ${previewTheme.swatches.panel} 0%, ${previewTheme.swatches.table} 100%)`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.55rem',
              }}
            >
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.66rem',
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                <span>Seat &amp; Speaking Glow</span>
                <span style={{ color: previewSpeaking.bright, textTransform: 'none', letterSpacing: 0 }}>
                  {previewSpeaking.name}
                </span>
              </div>

              <div style={{ minHeight: 118, display: 'grid', placeItems: 'center', width: '100%' }}>
              <div
                className={[
                  usePodOutline ? 'wt-nameplate-shimmer-border' : '',
                  'wt-portrait-speaking',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={
                  {
                    '--speaking-rgb': previewSpeaking.rgb,
                    position: 'relative',
                    width: 106,
                    height: 106,
                    borderRadius: '999px',
                    background: usePodOutline && previewNameplate
                      ? `radial-gradient(circle at 35% 30%, ${previewTheme.swatches.panel}, ${previewTheme.swatches.table}) padding-box, ${previewNameplate.gradient} border-box`
                      : `radial-gradient(circle at 35% 30%, ${previewTheme.swatches.panel}, ${previewTheme.swatches.table})`,
                    border: usePodOutline
                      ? '3px solid transparent'
                      : `2.5px solid ${previewSpeaking.bright}`,
                    boxShadow: `0 0 16px rgba(${previewSpeaking.rgb}, 0.55), 0 6px 14px rgba(0, 0, 0, 0.68)`,
                  } as React.CSSProperties
                }
              >
                <div
                  className="display-title"
                  style={{
                    position: 'relative',
                    width: '100%',
                    height: '100%',
                    borderRadius: '999px',
                    overflow: 'hidden',
                    color: 'var(--text-primary)',
                    fontSize: '1.25rem',
                    fontWeight: 700,
                    display: 'grid',
                    placeItems: 'center',
                    paddingBottom: avatarUrl && (hasPro || isBaseAvatarUrl(avatarUrl)) ? 0 : '24%',
                  }}
                >
                  {avatarUrl && (hasPro || isBaseAvatarUrl(avatarUrl)) ? (
                    <AvatarImage
                      src={avatarUrl}
                      alt={previewDisplayName}
                      freezeOverride={disableGifAnimations}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    getInitials(previewDisplayName)
                  )}

                  {!(useHaloPill && previewNameplate) && (
                  <div
                    className="serif-body"
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 0,
                      padding: '10px 8px 7px',
                      background:
                        'linear-gradient(180deg, rgba(14, 10, 7, 0) 0%, rgba(14, 10, 7, 0.84) 36%, rgba(12, 8, 6, 0.96) 100%)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      lineHeight: 1.08,
                      textAlign: 'center',
                    }}
                  >
                    {useBarPill && previewNameplate && (
                      <span
                        className="wt-nameplate-shimmer-bar"
                        aria-hidden="true"
                        style={{
                          width: '62%',
                          height: 3,
                          borderRadius: '999px',
                          marginBottom: 3,
                          background: previewNameplate.gradient,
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
                      <span style={{ fontSize: '0.76rem', fontWeight: 600, color: '#f4e8d2', whiteSpace: 'nowrap' }}>
                        {previewDisplayName}
                      </span>
                      <span style={{ fontSize: '0.6rem', fontStyle: 'italic', color: '#cbb48a' }}>
                        {previewPronouns}
                      </span>
                    </div>
                  </div>
                  )}
                </div>
                {useHaloPill && previewNameplate && (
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
                      padding: '3px 9px',
                      borderRadius: '10px',
                      border: '2px solid transparent',
                      background: `linear-gradient(180deg, rgba(24, 17, 12, 0.96), rgba(14, 10, 8, 0.98)) padding-box, ${previewNameplate.gradient} border-box`,
                      boxShadow: `0 0 10px ${previewNameplate.glow}, 0 3px 8px rgba(0, 0, 0, 0.78)`,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span style={{ fontSize: '0.76rem', fontWeight: 600, color: '#f4e8d2' }}>
                      {previewDisplayName}
                    </span>
                    <span style={{ fontSize: '0.6rem', fontStyle: 'italic', color: '#cbb48a' }}>
                      {previewPronouns}
                    </span>
                  </div>
                )}
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: '10%',
                    right: '8%',
                    width: 10,
                    height: 10,
                    borderRadius: '999px',
                    background: previewSpeaking.hex,
                    border: '1.5px solid #18120e',
                  }}
                />
              </div>
              </div>

              <div
                style={{
                  fontSize: '0.67rem',
                  color: 'var(--text-secondary)',
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '100%',
                }}
              >
                Nameplate: <strong>{previewNameplateDef.name}</strong>
                {previewNameplateId !== 'none' ? ` (${previewStyleDef.label})` : ''}
              </div>
            </div>

            {/* 2. Table Theme & Vote Wax Seal */}
            <div
              style={{
                padding: '0.7rem',
                borderRadius: '10px',
                border: `1px solid ${previewTheme.swatches.accent}44`,
                background: `radial-gradient(circle at 50% 45%, ${previewTheme.swatches.panel} 0%, ${previewTheme.swatches.table} 100%)`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.55rem',
              }}
            >
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.66rem',
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                <span>Token &amp; Wax Seal</span>
                <span style={{ color: previewTheme.swatches.accent, textTransform: 'none', letterSpacing: 0 }}>
                  {previewWax.name}
                </span>
              </div>

              <div style={{ position: 'relative', margin: '0.2rem 0' }}>
                <div
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: '999px',
                    background: `radial-gradient(circle at 35% 30%, ${previewTheme.swatches.token}, ${previewTheme.swatches.panel})`,
                    border: `2.5px solid ${previewWax.ring}`,
                    boxShadow: `0 0 14px ${previewWax.glow}, inset 0 1px 2px rgba(255,255,255,0.28), 0 4px 10px rgba(0,0,0,0.65)`,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#1f1712',
                  }}
                >
                  <Sparkles size={18} color={previewTheme.swatches.table} strokeWidth={2.2} />
                  <span style={{ fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.03em', marginTop: '2px', color: previewTheme.swatches.table }}>
                    CITIZEN
                  </span>
                </div>

                {/* Stamped Wax Seal Badge */}
                <div
                  style={{
                    position: 'absolute',
                    top: -6,
                    right: -6,
                    width: 26,
                    height: 26,
                    borderRadius: '999px',
                    background: previewWax.background,
                    border: `1.5px solid ${previewWax.border}`,
                    boxShadow: `0 0 12px ${previewWax.glow}, 0 3px 8px rgba(0, 0, 0, 0.7)`,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Hand size={13} strokeWidth={2.5} color="#fff4df" />
                </div>
              </div>

              <div style={{ fontSize: '0.67rem', color: 'var(--text-secondary)', textAlign: 'center' }}>
                Theme: <strong>{previewTheme.name}</strong>
              </div>
            </div>

            {/* 3. Token Art Style Preview */}
            <div
              style={{
                padding: '0.7rem',
                borderRadius: '10px',
                border: `1px solid ${previewTheme.swatches.accent}44`,
                background: `radial-gradient(circle at 50% 50%, ${previewTheme.swatches.panel} 0%, ${previewTheme.swatches.table} 100%)`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.66rem',
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                <span>Token Art</span>
                <span style={{ color: 'var(--text-secondary)', textTransform: 'none', letterSpacing: 0 }}>
                  {previewTokenArtDef.label}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.7rem' }}>
                <RoleIcon role={PREVIEW_CITIZEN_ROLE} diameter={72} showName artStyleOverride={previewTokenArtId} />
                <RoleIcon role={PREVIEW_FIEND_ROLE} diameter={72} showName artStyleOverride={previewTokenArtId} />
              </div>
            </div>

            {/* 4. Nomination Pointer */}
            <div
              style={{
                padding: '0.7rem',
                borderRadius: '10px',
                border: `1px solid ${previewTheme.swatches.accent}44`,
                background: `radial-gradient(circle at 50% 50%, ${previewTheme.swatches.panel} 0%, ${previewTheme.swatches.table} 100%)`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.45rem',
              }}
            >
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.66rem',
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                <span>Nomination Pointer</span>
                <span style={{ color: 'var(--text-secondary)', textTransform: 'none', letterSpacing: 0 }}>
                  {previewPointerDef.label}
                </span>
              </div>

              <div
                style={{
                  position: 'relative',
                  width: 116,
                  height: 116,
                  borderRadius: '999px',
                  border: `1px dashed ${previewTheme.swatches.accent}55`,
                  background: 'rgba(10, 8, 7, 0.45)',
                }}
              >
                <NominationPointerGraphic
                  style={previewPointerId}
                  nomineeAngleDeg={52}
                  nominatorAngleDeg={232}
                />
              </div>

              <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                {pointerPref === 'personal' ? 'Always uses your personal pointer' : 'Follows table Storyteller'}
              </div>
            </div>
          </aside>
          </div>
          );
        })()}

        {activeTab === 'shortcuts' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              Click any shortcut keycap to rebind it (press Escape to cancel), or click the clear button to unbind. Shortcuts sync across your account.
            </div>
            {keybindNotice && (
              <div
                style={{
                  padding: '0.45rem 0.65rem',
                  borderRadius: '6px',
                  background: 'rgba(138, 35, 35, 0.24)',
                  border: '1px solid var(--border-wax)',
                  color: '#f2b8ad',
                  fontSize: '0.74rem',
                }}
              >
                {keybindNotice}
              </div>
            )}
            {(['general', 'storyteller'] as const).map((group) => {
              const items = KEYBIND_DEFINITIONS.filter((k) => k.group === group);
              return (
                <div key={group}>
                  <div
                    style={{
                      fontSize: '0.68rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      color: 'var(--accent-brass)',
                      marginBottom: '0.4rem',
                      fontWeight: 600,
                    }}
                  >
                    {group === 'general' ? 'Table, Voice & Panels' : 'Storyteller Controls'}
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(245px, 1fr))',
                      gap: '0.4rem 0.75rem',
                    }}
                  >
                    {items.map((item) => {
                      const listening = capturingAction === item.id;
                      const currentCode = keybinds[item.id] ?? '';
                      return (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.45rem',
                            padding: '0.32rem 0.45rem',
                            borderRadius: '6px',
                            background: listening ? 'var(--accent-brass-dim)' : 'rgba(20, 16, 14, 0.55)',
                            border: `1px solid ${listening ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                          }}
                        >
                          <span
                            style={{
                              fontSize: '0.75rem',
                              color: listening ? '#f5dfa4' : 'var(--text-primary)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {item.label}
                          </span>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
                            <button
                              type="button"
                              aria-label={`Rebind ${item.label}`}
                              onClick={() => {
                                setKeybindNotice(null);
                                setCapturingAction(listening ? null : item.id);
                              }}
                              style={{
                                minWidth: '54px',
                                padding: '0.22rem 0.45rem',
                                borderRadius: '5px',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                letterSpacing: '0.03em',
                                cursor: 'pointer',
                                border: `1px solid ${listening ? '#e5c37a' : 'var(--border-strong)'}`,
                                background: listening ? '#b88428' : currentCode ? 'var(--bg-elevated)' : 'transparent',
                                color: listening ? '#14100d' : currentCode ? '#f2e6cf' : 'var(--text-muted)',
                              }}
                            >
                              {listening ? 'Press…' : formatKeybindCode(currentCode)}
                            </button>
                            {currentCode && item.id !== 'pushToTalk' && (
                              <button
                                type="button"
                                title={`Unbind ${item.label}`}
                                aria-label={`Unbind ${item.label}`}
                                onClick={() => setKeybinds((prev) => ({ ...prev, [item.id]: '' }))}
                                style={{
                                  width: 22,
                                  height: 22,
                                  borderRadius: '999px',
                                  border: '1px solid var(--border-subtle)',
                                  background: 'transparent',
                                  color: 'var(--text-muted)',
                                  display: 'grid',
                                  placeItems: 'center',
                                  cursor: 'pointer',
                                  padding: 0,
                                }}
                              >
                                <X size={11} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.15rem' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setKeybinds({ ...DEFAULT_KEYBINDS });
                  setPttKey(DEFAULT_KEYBINDS.pushToTalk);
                  setKeybindNotice(null);
                  setCapturingAction(null);
                }}
              >
                <RotateCcw size={12} /> Reset All Shortcuts
              </button>
            </div>
          </div>
        )}

        {isGuest && (
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
            Guest preferences update your current table immediately and are saved in this browser. Sign in to sync across devices.
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-sm" onClick={handleClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save Changes'}
          </button>
        </div>

        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.65rem' }}>
          <FossNotice compact />
        </div>
      </form>
    </div>
  );
};
