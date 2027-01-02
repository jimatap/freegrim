import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  Copy,
  Download,
  Feather,
  FolderOpen,
  KeyRound,
  Link2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { MAX_SCRIPT_BYTES, api } from '../api/client';
import { parseScriptJson, toParlorSpec } from '../utils/parlorspec';
import {
  deleteCustomCharacterFromLibrary,
  findLibraryMatch,
  loadCustomCharacters,
  saveCustomCharacterToLibrary,
} from '../utils/customCharacters';
import { ConfirmModal, type ConfirmConfig } from '../components/ConfirmModal';
import { HelpTip } from '../components/HelpTip';
import {
  ICON_CATEGORIES,
  TOKEN_ICON_LIBRARY,
  TOKEN_ICON_MAP,
  type IconCategory,
} from '../components/iconLibrary';
import {
  RoleIcon,
  TEAM_COLORS,
  TEAM_LABELS,
  TEAM_RING_COLORS,
} from '../components/RoleIcon';
import type {
  NightAction,
  NightActionKind,
  NightActionReply,
  ReminderToken,
  Role,
  Script,
  ScriptSummary,
  StatusEffect,
  TeamType,
  UserSession,
} from '../types/game';
import {
  COMMON_REMINDER_PRESETS,
  REMINDER_COLOR_OPTIONS,
  REMINDER_ICON_OPTIONS,
  ReminderTokenBadge,
} from '../components/ReminderTokenBadge';
import { SupporterBadge } from '../components/SupporterBadge';
import { NumberStepper } from '../components/NumberStepper';
import { TOKEN_ART_STYLES, applyTokenArtStyle, useTokenArtStyle } from '../tokenArt';
import type { TokenArtStyle } from '../types/game';

interface Props {
  user: UserSession | null;
  initialScriptId?: string;
  onBack: () => void;
  onOpenSignIn?: (mode?: 'login' | 'register') => void;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  proposedScript?: Script;
  applied?: boolean;
}

const TEAMS: TeamType[] = ['citizen', 'stranger', 'accomplice', 'fiend', 'wanderer', 'myth'];
const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced', 'Custom'];
const ACCENT_SWATCHES = ['#8a2323', '#c49852', '#24629c', '#277870', '#6b4291', '#b3441c'];

const NIGHT_ACTION_OPTIONS: Array<{ value: '' | NightActionKind; label: string }> = [
  { value: '', label: 'Manual (reminder text only)' },
  { value: 'pick_players', label: 'Pick players' },
  { value: 'pick_roles', label: 'Pick roles' },
  { value: 'yes_no', label: 'Yes / No' },
  { value: 'show_number', label: 'Show a number' },
  { value: 'show_info', label: 'Show roles & players' },
  { value: 'grimoire_peek', label: 'Grimoire peek' },
];

function inferNightAction(ability: string, reminder: string): NightAction | undefined {
  const text = `${ability} ${reminder}`.toLowerCase();
  if (!text.trim()) return undefined;
  if (text.includes('grimoire')) {
    return { kind: 'grimoire_peek' };
  }
  const wordCounts: Record<string, number> = {
    one: 1,
    a: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
  };
  const pickMatch = text.match(/(?:pick|choose|point to|select)\s+(one|two|three|four|five|\d+)\s+(?:other\s+|living\s+|dead\s+)?player/);
  if (pickMatch) {
    const rawCount = pickMatch[1];
    const count = wordCounts[rawCount] || Math.min(10, Math.max(1, parseInt(rawCount, 10) || 1));
    const reply: NightActionReply | undefined =
      text.includes('nod') || text.includes('yes or no') || text.includes('whether')
        ? 'yes_no'
        : text.includes('how many') || text.includes('number')
        ? 'number'
        : undefined;
    return { kind: 'pick_players', count, ...(reply ? { reply } : {}) };
  }
  if (text.includes('show a ') && text.includes('token') && text.includes('two players')) {
    return { kind: 'show_info', count: 2 };
  }
  if (text.includes('how many') || text.includes('show fingers')) {
    return { kind: 'show_number' };
  }
  if (text.includes('nod') || text.includes('yes or no')) {
    return { kind: 'yes_no' };
  }
  if (/(?:pick|choose|select)\s+(?:a|another|1)\s+player/.test(text)) {
    return { kind: 'pick_players', count: 1 };
  }
  return undefined;
}
const AI_STARTER_PROMPTS = [
  'Create a 12-role beginner village mystery with balanced clues and a shapeshifting Fiend',
  'Design a moonlit pack-hunt script with Seer, Protector, Hunter, and nocturnal Fiends',
  'Add 3 eerie night-phase Citizens and 1 deceptive Accomplice to my current script',
  'Review my current script for balance, night order, and reminder tokens',
];

function slugify(value: string, fallback: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function createEmptyScript(): Script {
  return {
    id: '',
    name: '',
    author: '',
    difficulty: 'Custom',
    description: '',
    accentColor: '#8a2323',
    storytellerTitle: '',
    roles: [],
    jinxes: [],
    statuses: [],
  };
}

function createStarterScript(): Script {
  return {
    id: 'midnight_vigil',
    name: 'Midnight Vigil',
    author: 'GrimCircle',
    difficulty: 'Beginner',
    description: 'A custom GrimCircle tale forged by candlelight.',
    accentColor: '#8a2323',
    roles: [
      {
        id: 'lantern_keeper',
        name: 'Lantern Keeper',
        team: 'citizen',
        ability: 'On the first night, learn two players and one Citizen role: one of them holds it.',
        firstNight: 15,
        firstNightReminder: 'Show a Citizen token and point to two players.',
        otherNight: 0,
        otherNightReminder: '',
        reminders: ['Citizen', 'Decoy'],
        setup: false,
        iconKey: 'lantern',
      },
      {
        id: 'night_seer',
        name: 'Crystal Seer',
        team: 'citizen',
        ability: 'Each night, choose two players: learn if either is a Fiend.',
        firstNight: 25,
        firstNightReminder: 'Point to two players; nod if either is a Fiend.',
        otherNight: 25,
        otherNightReminder: 'Point to two players; nod if either is a Fiend.',
        reminders: ['Decoy'],
        setup: false,
        iconKey: 'crystal_orb',
      },
      {
        id: 'ward_monk',
        name: 'Bell Warden',
        team: 'citizen',
        ability: 'Each night*, choose another player: they are safe from the Fiend tonight.',
        firstNight: 0,
        firstNightReminder: '',
        otherNight: 18,
        otherNightReminder: 'Mark the chosen player as Protected.',
        reminders: ['Protected'],
        setup: false,
        iconKey: 'shield',
      },
      {
        id: 'wandering_drunk',
        name: 'Tavern Regular',
        team: 'stranger',
        ability: 'You think you are a Citizen, but your ability yields no true power.',
        firstNight: 0,
        firstNightReminder: '',
        otherNight: 0,
        otherNightReminder: '',
        reminders: ['Drunk'],
        setup: true,
        iconKey: 'mug',
      },
      {
        id: 'nightshade_brewer',
        name: 'Apothecary',
        team: 'accomplice',
        ability: 'Each night, choose a player: their ability malfunctions until dusk.',
        firstNight: 8,
        firstNightReminder: 'Place the Poisoned token on the chosen player.',
        otherNight: 8,
        otherNightReminder: 'Move the Poisoned token to the chosen player.',
        reminders: ['Poisoned'],
        setup: false,
        iconKey: 'vial',
      },
      {
        id: 'alpha_fiend',
        name: 'Night Wolf',
        team: 'fiend',
        ability: 'Each night*, choose a player: they die. If you slay yourself, an Accomplice becomes the Night Wolf.',
        firstNight: 0,
        firstNightReminder: '',
        otherNight: 30,
        otherNightReminder: 'Mark the chosen player as Slain.',
        reminders: ['Slain'],
        setup: false,
        iconKey: 'wolf',
      },
    ],
  };
}

function makeNewRole(team: TeamType, count: number): Role {
  const defaultIcons: Record<TeamType, string> = {
    citizen: 'lantern',
    stranger: 'cloak',
    accomplice: 'vial',
    fiend: 'wolf',
    wanderer: 'compass',
    myth: 'star',
  };
  return {
    id: `role_${team}_${Date.now().toString(36)}_${count}`,
    name: `New ${TEAM_LABELS[team]}`,
    team,
    ability: '',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
    iconKey: defaultIcons[team],
  };
}

const SCRIPT_EDITOR_DRAFT_STORAGE_KEY = 'freegrim_script_editor_draft_v1';

interface SavedEditorDraft {
  script: Script;
  selectedIdx: number;
  chatTurns: ChatTurn[];
}

function loadSavedEditorDraft(): SavedEditorDraft | null {
  try {
    const raw = window.localStorage.getItem(SCRIPT_EDITOR_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedEditorDraft>;
    if (!parsed || !parsed.script || !Array.isArray(parsed.script.roles)) {
      return null;
    }
    const maxIdx = Math.max(0, parsed.script.roles.length - 1);
    const idx =
      typeof parsed.selectedIdx === 'number' && Number.isFinite(parsed.selectedIdx)
        ? Math.max(0, Math.min(maxIdx, Math.floor(parsed.selectedIdx)))
        : 0;
    const turns = Array.isArray(parsed.chatTurns) ? parsed.chatTurns.slice(-25) : [];
    return {
      script: parsed.script,
      selectedIdx: idx,
      chatTurns: turns,
    };
  } catch {
    return null;
  }
}

export const ScriptEditorPage: React.FC<Props> = ({ user, initialScriptId, onBack, onOpenSignIn }) => {
  const tokenArtStyle = useTokenArtStyle();
  const [initialDraft] = useState<SavedEditorDraft | null>(() => loadSavedEditorDraft());
  const [script, setScript] = useState<Script>(() => initialDraft?.script ?? createStarterScript());
  const [selectedIdx, setSelectedIdx] = useState<number>(() => initialDraft?.selectedIdx ?? 0);
  const [savedScripts, setSavedScripts] = useState<ScriptSummary[]>([]);
  const [libraryScripts, setLibraryScripts] = useState<Script[]>([]);
  const [iconSuggestionOpen, setIconSuggestionOpen] = useState(false);
  const [roleUndoSnapshot, setRoleUndoSnapshot] = useState<{ idx: number; role: Role; label: string } | null>(null);
  const [showLoadMenu, setShowLoadMenu] = useState(false);
  const [showUrlBar, setShowUrlBar] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [iconQuery, setIconQuery] = useState('');
  const [iconCategory, setIconCategory] = useState<IconCategory | 'all'>('all');
  const [reminderPickerTab, setReminderPickerTab] = useState<'prebuilt' | 'custom'>('prebuilt');
  const [reminderDraft, setReminderDraft] = useState('');
  const [reminderIconDraft, setReminderIconDraft] = useState('flask');
  const [reminderColorDraft, setReminderColorDraft] = useState(REMINDER_COLOR_OPTIONS[0].hex);
  const [reminderUseRoleIcon, setReminderUseRoleIcon] = useState(false);
  const [jinxRole1, setJinxRole1] = useState('');
  const [jinxRole2, setJinxRole2] = useState('');
  const [jinxReason, setJinxReason] = useState('');
  const [showStatusesEditor, setShowStatusesEditor] = useState(false);
  const [statusLabelDraft, setStatusLabelDraft] = useState('');
  const [statusIconDraft, setStatusIconDraft] = useState('flask');
  const [statusColorDraft, setStatusColorDraft] = useState(REMINDER_COLOR_OPTIONS[2].hex);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmConfig | null>(null);

  // Reusable Custom Characters Library state
  const [rosterPaneTab, setRosterPaneTab] = useState<'script' | 'custom'>('script');
  const [customLibrary, setCustomLibrary] = useState<Role[]>([]);
  const [customLibSearch, setCustomLibSearch] = useState('');
  const [customLibTeamFilter, setCustomLibTeamFilter] = useState<'all' | TeamType>('all');
  const [pendingLibraryOverwrite, setPendingLibraryOverwrite] = useState<Role | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadCustomCharacters(user).then((list) => {
      if (!cancelled) setCustomLibrary(list);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const filteredCustomLibrary = useMemo(() => {
    const q = customLibSearch.trim().toLowerCase();
    return customLibrary.filter((c) => {
      if (customLibTeamFilter !== 'all' && c.team !== customLibTeamFilter) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.ability.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [customLibrary, customLibSearch, customLibTeamFilter]);

  const executeSaveRoleToCustomLibrary = async (overwrite: boolean, targetId?: string) => {
    if (!selectedRole || !selectedRole.name.trim()) {
      setError('Give the role a name before saving it to your Custom Characters library.');
      return;
    }
    try {
      const { saved, library: nextLib } = await saveCustomCharacterToLibrary(selectedRole, user, {
        overwrite,
        targetId,
      });
      setCustomLibrary(nextLib);
      setPendingLibraryOverwrite(null);
      setError('');
      setNotice(
        overwrite
          ? `Overwrote "${saved.name}" in your Custom Characters library.`
          : `Saved "${saved.name}" as a new character in your Custom Characters library.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save custom character.');
    }
  };

  const handleSaveRoleToCustomLibrary = () => {
    if (!selectedRole || !selectedRole.name.trim()) {
      setError('Give the role a name before saving it to your Custom Characters library.');
      return;
    }
    const existing = findLibraryMatch(customLibrary, selectedRole);
    if (existing) {
      setPendingLibraryOverwrite(existing);
      return;
    }
    void executeSaveRoleToCustomLibrary(false);
  };

  const handleAddCustomCharacterToScript = (char: Role) => {
    const existingIds = new Set(script.roles.map((r) => r.id));
    let nextId = char.id;
    if (existingIds.has(nextId)) {
      let n = 2;
      while (existingIds.has(`${char.id}_${n}`)) n++;
      nextId = `${char.id}_${n}`;
    }
    const copy: Role = {
      ...char,
      id: nextId,
      reminders: [...(char.reminders || [])],
    };
    setScript((prev) => ({
      ...prev,
      roles: [...prev.roles, copy],
    }));
    setSelectedIdx(script.roles.length);
    setPendingLibraryOverwrite(null);
    setNotice(`Added "${char.name}" from your Custom Characters library to this script.`);
  };

  const handleDeleteCustomCharacter = (char: Role) => {
    setConfirmDialog({
      title: 'Delete Custom Character',
      message: `Remove "${char.name}" from your saved Custom Characters library? Scripts that already include it will not be affected.`,
      confirmLabel: 'Delete',
      tone: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          const nextLib = await deleteCustomCharacterFromLibrary(char.id, user);
          setCustomLibrary(nextLib);
          setNotice(`Removed "${char.name}" from your Custom Characters library.`);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to delete custom character.');
        }
      },
    });
  };

function formatForgeModelLabel(slug: string): string {
  const trimmed = slug.trim();
  if (!trimmed) return '';
  const withoutProvider = trimmed.includes('/') ? trimmed.slice(trimmed.indexOf('/') + 1) : trimmed;
  const base = withoutProvider.split(':')[0];
  const parts = base.split(/[-_]+/).filter(Boolean);
  const formatted: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (
      formatted.length > 0 &&
      /^\d+$/.test(part) &&
      /^\d+$/.test(formatted[formatted.length - 1])
    ) {
      formatted[formatted.length - 1] = `${formatted[formatted.length - 1]}.${part}`;
      continue;
    }
    if (/^[a-zA-Z]/.test(part)) {
      formatted.push(part.charAt(0).toUpperCase() + part.slice(1));
    } else {
      formatted.push(part);
    }
  }
  return formatted.join(' ');
}

  // Script Forge state
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; model: string; allowed: boolean }>({
    configured: false,
    model: '',
    allowed: !!user?.hasPro,
  });
  const [chatTurns, setChatTurns] = useState<ChatTurn[]>(() => initialDraft?.chatTurns ?? []);
  const [chatInput, setChatInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<Script | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Script Forge import-from-another-platform modal state
  const [showForgeImportModal, setShowForgeImportModal] = useState(false);
  const [forgeImportSource, setForgeImportSource] = useState('');
  const [forgeImportFilename, setForgeImportFilename] = useState('');
  const [forgeImportNotes, setForgeImportNotes] = useState('');
  const [forgeImportBusy, setForgeImportBusy] = useState(false);
  const [forgeImportElapsedSec, setForgeImportElapsedSec] = useState(0);
  const [forgeImportError, setForgeImportError] = useState('');
  const [pendingUnparsedImport, setPendingUnparsedImport] = useState<{
    source: string;
    filename: string;
  } | null>(null);

  const isSubscriber = Boolean(user?.hasPro || aiStatus.allowed);

  useEffect(() => {
    try {
      const payload: SavedEditorDraft = {
        script,
        selectedIdx,
        chatTurns: chatTurns.slice(-25),
      };
      window.localStorage.setItem(SCRIPT_EDITOR_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, [script, selectedIdx, chatTurns]);

  useEffect(() => {
    api
      .scriptForgeStatus()
      .then((res) => setAiStatus(res))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!forgeImportBusy) {
      setForgeImportElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    setForgeImportElapsedSec(0);
    const timer = window.setInterval(() => {
      setForgeImportElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);
    return () => window.clearInterval(timer);
  }, [forgeImportBusy]);

  useEffect(() => {
    if (!user || user.isGuest) {
      setSavedScripts([]);
      return;
    }
    api
      .listScripts()
      .then((res) => setSavedScripts(res.scripts))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!initialScriptId || !user || user.isGuest) return;
    setBusy(true);
    api
      .getScript(initialScriptId)
      .then((res) => {
        setScript(res.script);
        setSelectedIdx(0);
        setNotice(`Loaded "${res.script.name}" into the editor.`);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load script');
      })
      .finally(() => setBusy(false));
  }, [initialScriptId, user]);

  useEffect(() => {
    if (!user || user.isGuest || savedScripts.length === 0) {
      setLibraryScripts([]);
      return;
    }
    let cancelled = false;
    const toFetch = savedScripts.slice(0, 30);
    Promise.all(
      toFetch.map((summary) =>
        api
          .getScript(summary.id)
          .then((res) => res.script)
          .catch(() => null)
      )
    ).then((loaded) => {
      if (cancelled) return;
      setLibraryScripts(loaded.filter((sc): sc is Script => sc !== null));
    });
    return () => {
      cancelled = true;
    };
  }, [savedScripts, user]);

  useEffect(() => {
    setIconSuggestionOpen(false);
  }, [selectedIdx]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatTurns.length, aiBusy]);

  const selectedRole = script.roles[selectedIdx] ?? null;

  const libraryRolesByIcon = useMemo(() => {
    const map: Record<string, Array<{ scriptId: string; scriptName: string; role: Role }>> = {};
    const seenByIcon: Record<string, Set<string>> = {};
    for (const sc of libraryScripts) {
      for (const r of sc.roles || []) {
        const key = r.iconKey;
        if (!key || !TOKEN_ICON_MAP[key]) continue;
        const sig = `${r.team}|${r.name.trim().toLowerCase()}|${r.ability.trim().toLowerCase()}`;
        if (!seenByIcon[key]) seenByIcon[key] = new Set();
        if (seenByIcon[key].has(sig)) continue;
        seenByIcon[key].add(sig);
        if (!map[key]) map[key] = [];
        map[key].push({ scriptId: sc.id, scriptName: sc.name, role: r });
      }
    }
    return map;
  }, [libraryScripts]);

  const selectedIconMatches = useMemo(() => {
    if (!selectedRole) return [];
    const list = libraryRolesByIcon[selectedRole.iconKey] || [];
    const curName = selectedRole.name.trim().toLowerCase();
    const curAbility = selectedRole.ability.trim().toLowerCase();
    return list.filter(
      (item) =>
        !(
          item.role.name.trim().toLowerCase() === curName &&
          item.role.ability.trim().toLowerCase() === curAbility
        )
    );
  }, [libraryRolesByIcon, selectedRole]);

  const isSelectedRoleCustomized = useMemo(() => {
    if (!selectedRole) return false;
    const defaultName = `New ${TEAM_LABELS[selectedRole.team]}`;
    return (
      (selectedRole.name.trim() !== '' && selectedRole.name.trim() !== defaultName) ||
      selectedRole.ability.trim() !== ''
    );
  }, [selectedRole]);

  const applyLibraryRole = (sourceRole: Role, sourceScriptName: string) => {
    if (!selectedRole) return;
    setRoleUndoSnapshot({
      idx: selectedIdx,
      role: {
        ...selectedRole,
        reminders: [...(selectedRole.reminders || [])],
      },
      label: `"${sourceRole.name}" from ${sourceScriptName}`,
    });
    updateRole(selectedIdx, {
      name: sourceRole.name,
      team: sourceRole.team,
      subtype: sourceRole.subtype,
      ability: sourceRole.ability,
      firstNight: sourceRole.firstNight,
      firstNightReminder: sourceRole.firstNightReminder,
      firstNightAction: sourceRole.firstNightAction ? { ...sourceRole.firstNightAction } : undefined,
      otherNight: sourceRole.otherNight,
      otherNightReminder: sourceRole.otherNightReminder,
      otherNightAction: sourceRole.otherNightAction ? { ...sourceRole.otherNightAction } : undefined,
      reminders: [...(sourceRole.reminders || [])],
      setup: !!sourceRole.setup,
    });
    setIconSuggestionOpen(false);
  };

  const handleUndoRoleReuse = () => {
    if (!roleUndoSnapshot) return;
    updateRole(roleUndoSnapshot.idx, roleUndoSnapshot.role);
    setRoleUndoSnapshot(null);
  };

  const handleSuggestRoleWithForge = () => {
    if (!selectedRole || !isSubscriber || !aiStatus.configured || aiBusy) return;
    const iconLabel = TOKEN_ICON_MAP[selectedRole.iconKey]?.label || selectedRole.iconKey;
    const teamLabel = TEAM_LABELS[selectedRole.team];
    const prompt = `Design an original ${teamLabel} role for the "${iconLabel}" (iconKey: "${selectedRole.iconKey}") token to replace "${selectedRole.name}" (id: "${selectedRole.id}") in my current script. Keep all other roles unchanged, and include balanced night order and reminder tokens.`;
    setIconSuggestionOpen(false);
    void sendChatMessage(prompt);
  };

  const teamCounts = useMemo(() => {
    const counts: Record<TeamType, number> = {
      citizen: 0,
      stranger: 0,
      accomplice: 0,
      fiend: 0,
      wanderer: 0,
      myth: 0,
    };
    for (const r of script.roles) {
      if (counts[r.team] !== undefined) counts[r.team]++;
    }
    return counts;
  }, [script.roles]);

  const filteredIcons = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    return TOKEN_ICON_LIBRARY.filter((icon) => {
      if (iconCategory !== 'all' && icon.category !== iconCategory) return false;
      if (!q) return true;
      return (
        icon.label.toLowerCase().includes(q) ||
        icon.key.toLowerCase().includes(q) ||
        icon.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [iconQuery, iconCategory]);

  const updateRole = (idx: number, patch: Partial<Role>) => {
    setScript((prev) => {
      const nextRoles = prev.roles.map((r, i) => (i === idx ? { ...r, ...patch } : r));
      return { ...prev, roles: nextRoles };
    });
  };

  const addRole = (team: TeamType) => {
    const role = makeNewRole(team, script.roles.length + 1);
    setScript((prev) => ({
      ...prev,
      roles: [...prev.roles, role],
    }));
    setSelectedIdx(script.roles.length);
  };

  const duplicateRole = (idx: number) => {
    const src = script.roles[idx];
    if (!src) return;
    const copy: Role = {
      ...src,
      id: `${src.id}_copy_${Date.now().toString(36)}`,
      name: `${src.name} II`,
      reminders: [...(src.reminders || [])],
    };
    setScript((prev) => {
      const next = [...prev.roles];
      next.splice(idx + 1, 0, copy);
      return { ...prev, roles: next };
    });
    setSelectedIdx(idx + 1);
  };

  const removeRole = (idx: number) => {
    setScript((prev) => {
      if (prev.roles.length <= 1) {
        setError('A script must keep at least one role.');
        return prev;
      }
      const next = prev.roles.filter((_, i) => i !== idx);
      return { ...prev, roles: next };
    });
    setSelectedIdx((prev) => Math.max(0, Math.min(prev, script.roles.length - 2)));
  };

  const moveRole = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= script.roles.length) return;
    setScript((prev) => {
      const next = [...prev.roles];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, roles: next };
    });
    setSelectedIdx(target);
  };

  const addReminderWithStyle = (
    labelRaw: string,
    style?: { iconKey?: string; color?: string },
    allowDuplicate = true
  ) => {
    if (!selectedRole) return;
    const label = labelRaw.trim();
    if (!label) return;
    const current = selectedRole.reminders || [];
    const existingCount = current.filter((r) => r === label).length;
    if (!allowDuplicate && existingCount > 0) return;
    if (existingCount >= 6) return;
    const nextReminders = [...current, label];
    const nextStyles = { ...(selectedRole.reminderStyles || {}) };
    if (style && (style.iconKey || style.color)) {
      nextStyles[label] = {
        iconKey: style.iconKey || undefined,
        color: style.color || undefined,
      };
    } else if (existingCount === 0) {
      delete nextStyles[label];
    }
    updateRole(selectedIdx, {
      reminders: nextReminders,
      reminderStyles: Object.keys(nextStyles).length > 0 ? nextStyles : undefined,
    });
  };

  const addReminder = () => {
    if (!selectedRole) return;
    const label = reminderDraft.trim();
    if (!label) return;
    addReminderWithStyle(
      label,
      reminderUseRoleIcon ? undefined : { iconKey: reminderIconDraft, color: reminderColorDraft },
      true
    );
    setReminderDraft('');
  };

  const removeReminder = (label: string, removeAll = false) => {
    if (!selectedRole) return;
    const current = selectedRole.reminders || [];
    let nextReminders: string[];
    if (removeAll) {
      nextReminders = current.filter((r) => r !== label);
    } else {
      const lastIdx = current.lastIndexOf(label);
      nextReminders = lastIdx >= 0 ? current.filter((_, i) => i !== lastIdx) : current;
    }
    const nextStyles = { ...(selectedRole.reminderStyles || {}) };
    if (!nextReminders.includes(label)) {
      delete nextStyles[label];
    }
    updateRole(selectedIdx, {
      reminders: nextReminders,
      reminderStyles: Object.keys(nextStyles).length > 0 ? nextStyles : undefined,
    });
  };

  const togglePrebuiltReminder = (preset: { label: string; iconKey: string; color: string }) => {
    if (!selectedRole) return;
    const current = selectedRole.reminders || [];
    if (current.includes(preset.label)) {
      removeReminder(preset.label, true);
    } else {
      addReminderWithStyle(preset.label, { iconKey: preset.iconKey, color: preset.color }, false);
    }
  };

  const prepareExportScript = (): Script => {
    const cleanedName = script.name.trim() || 'Untitled Script';
    const seenIds = new Set<string>();
    const cleanedRoles = script.roles.map((r, i) => {
      let baseId = slugify(r.id || r.name, `role_${i + 1}`);
      let id = baseId;
      let n = 2;
      while (seenIds.has(id)) {
        id = `${baseId}_${n++}`;
      }
      seenIds.add(id);
      return {
        ...r,
        id,
        name: r.name.trim() || `Role ${i + 1}`,
        ability: r.ability.trim(),
        firstNight: Number.isFinite(r.firstNight) ? Math.max(0, Math.round(r.firstNight)) : 0,
        otherNight: Number.isFinite(r.otherNight) ? Math.max(0, Math.round(r.otherNight)) : 0,
        firstNightReminder: (r.firstNightReminder || '').trim(),
        otherNightReminder: (r.otherNightReminder || '').trim(),
        reminders: (r.reminders || []).map((t) => t.trim()).filter(Boolean),
        iconKey: TOKEN_ICON_MAP[r.iconKey] ? r.iconKey : 'star',
      };
    });
    return {
      ...script,
      id: slugify(script.id || cleanedName, 'custom_script'),
      name: cleanedName,
      author: (script.author || '').trim(),
      difficulty: script.difficulty || 'Custom',
      description: (script.description || '').trim(),
      accentColor: script.accentColor || '#8a2323',
      storytellerTitle: (script.storytellerTitle || '').trim() || undefined,
      roles: cleanedRoles,
      jinxes: (script.jinxes || [])
        .map((j) => ({
          role1: j.role1.trim(),
          role2: j.role2.trim(),
          reason: j.reason.trim(),
        }))
        .filter((j) => j.role1 && j.role2 && j.role1 !== j.role2 && j.reason),
      statuses: (script.statuses || [])
        .map((s) => ({
          label: s.label.trim(),
          iconKey: s.iconKey || 'flask',
          color: s.color || '#73449e',
        }))
        .filter((s) => s.label),
    };
  };

  const addScriptStatus = (override?: { label: string; iconKey?: string; color?: string; description?: string }) => {
    const label = (override?.label ?? statusLabelDraft).trim();
    if (!label) return;
    const current = script.statuses || [];
    if (current.some((s) => s.label.toLowerCase() === label.toLowerCase())) {
      if (!override) setStatusLabelDraft('');
      return;
    }
    const next: StatusEffect = {
      label,
      iconKey: override?.iconKey || statusIconDraft || 'flask',
      color: override?.color || statusColorDraft,
      description: override?.description,
    };
    setScript((prev) => ({
      ...prev,
      statuses: [...(prev.statuses || []), next],
    }));
    if (!override) setStatusLabelDraft('');
  };

  const removeScriptStatus = (label: string) => {
    setScript((prev) => ({
      ...prev,
      statuses: (prev.statuses || []).filter((s) => s.label !== label),
    }));
  };

  const addJinx = () => {
    const r1 = jinxRole1.trim();
    const r2 = jinxRole2.trim();
    const reason = jinxReason.trim();
    if (!r1 || !r2 || r1 === r2 || !reason) return;
    setScript((prev) => ({
      ...prev,
      jinxes: [...(prev.jinxes || []), { role1: r1, role2: r2, reason }],
    }));
    setJinxReason('');
  };

  const removeJinx = (idx: number) => {
    setScript((prev) => ({
      ...prev,
      jinxes: (prev.jinxes || []).filter((_, i) => i !== idx),
    }));
  };

  const handleDownloadJson = () => {
    setError('');
    setNotice('');
    if (!script.name.trim()) {
      setError('Give your script a name before downloading.');
      return;
    }
    if (script.roles.length === 0) {
      setError('Add at least one role before downloading.');
      return;
    }
    const clean = prepareExportScript();
    const specPayload = toParlorSpec(clean);
    const json = JSON.stringify(specPayload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${specPayload.meta.id}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setNotice(`Downloaded ${specPayload.meta.id}.json in ParlorSpec v0.3 (${clean.roles.length} roles).`);
  };

  const handleSaveToAccount = async () => {
    setError('');
    setNotice('');
    if (!user || user.isGuest) {
      if (onOpenSignIn) {
        onOpenSignIn('login');
        return;
      }
      setError('Sign in to save scripts to your account, or use Download .json anytime.');
      return;
    }
    if (!script.name.trim()) {
      setError('Give your script a name before saving.');
      return;
    }
    if (script.roles.length === 0) {
      setError('Add at least one role before saving.');
      return;
    }
    const clean = prepareExportScript();
    const raw = JSON.stringify(clean);
    if (new Blob([raw]).size > MAX_SCRIPT_BYTES) {
      setError('Script exceeds maximum allowed size of 512 KB.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.uploadScript(raw);
      setScript(res.script);
      const listRes = await api.listScripts();
      setSavedScripts(listRes.scripts);
      setNotice(`Saved "${res.script.name}" to your account library.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save script');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSaved = async (id: string) => {
    setError('');
    setNotice('');
    setBusy(true);
    setShowLoadMenu(false);
    try {
      const res = await api.getScript(id);
      setScript(res.script);
      setSelectedIdx(0);
      setNotice(`Loaded "${res.script.name}" into the editor.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load script');
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (file?: File) => {
    if (!file) return;
    setError('');
    setNotice('');
    setPendingUnparsedImport(null);
    if (file.size > MAX_SCRIPT_BYTES) {
      setError('Script file exceeds maximum allowed size of 512 KB.');
      return;
    }
    try {
      const raw = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch {
        setPendingUnparsedImport({ source: raw, filename: file.name });
        setError('Could not parse file as valid ParlorSpec JSON.');
        return;
      }
      const imported = parseScriptJson(parsed, new Set(Object.keys(TOKEN_ICON_MAP)));
      if (!imported) {
        setPendingUnparsedImport({ source: raw, filename: file.name });
        setError('This file is not in ParlorSpec v0.3/v0.2 format.');
        return;
      }
      setScript(imported);
      setSelectedIdx(0);
      setShowLoadMenu(false);
      setNotice(`Imported "${imported.name}" (${imported.roles.length} roles).`);
    } catch {
      setError('Could not read the selected file.');
    }
  };

  const openForgeImportModal = (prefill?: { source: string; filename?: string }) => {
    setShowLoadMenu(false);
    setForgeImportError('');
    if (prefill) {
      setForgeImportSource(prefill.source);
      setForgeImportFilename(prefill.filename || '');
    }
    setShowForgeImportModal(true);
  };

  const handleForgeImportFileSelect = async (file?: File) => {
    if (!file) return;
    setForgeImportError('');
    if (file.size > MAX_SCRIPT_BYTES) {
      setForgeImportError('Script file exceeds maximum allowed size of 512 KB.');
      return;
    }
    try {
      const text = await file.text();
      setForgeImportSource(text);
      setForgeImportFilename(file.name);
    } catch {
      setForgeImportError('Could not read the selected file.');
    }
  };

  const handleForgeImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const source = forgeImportSource.trim();
    if (!source || forgeImportBusy) return;
    setForgeImportError('');
    setError('');
    setNotice('');
    setPendingUnparsedImport(null);

    if (new Blob([source]).size > MAX_SCRIPT_BYTES) {
      setForgeImportError('Script content exceeds maximum allowed size of 512 KB.');
      return;
    }

    setForgeImportBusy(true);
    try {
      const res = await api.scriptForgeImport({
        source,
        filename: forgeImportFilename.trim() || undefined,
        notes: forgeImportNotes.trim() || undefined,
      });

      const userTurn: ChatTurn = {
        id: `u_import_${Date.now()}`,
        role: 'user',
        content: forgeImportFilename.trim()
          ? `Import "${forgeImportFilename.trim()}" from another platform into ParlorSpec.`
          : 'Import script from another platform into ParlorSpec.',
      };
      const assistantTurnId = `a_import_${Date.now()}`;
      const assistantTurn: ChatTurn = {
        id: assistantTurnId,
        role: 'assistant',
        content: res.reply,
        proposedScript: res.script,
      };
      setChatTurns((prev) => [...prev, userTurn, assistantTurn]);

      if (!res.script) {
        setForgeImportError(
          res.reply || 'Script Forge could not build a ParlorSpec script from this input.'
        );
        return;
      }

      const converted = res.script;
      setShowForgeImportModal(false);
      setForgeImportSource('');
      setForgeImportFilename('');
      setForgeImportNotes('');

      const hasCurrentScript = script.roles.length > 0 || script.name.trim() !== '';
      if (hasCurrentScript) {
        const currentLabel = script.name.trim() || 'Untitled Script';
        setConfirmDialog({
          title: 'Replace Current Script?',
          message: `Script Forge built "${converted.name}" (${converted.roles.length} roles) in ParlorSpec format. Loading it will clear "${currentLabel}" from the editor. Unsaved changes will be lost.`,
          confirmLabel: 'Clear & Load Script',
          cancelLabel: 'Keep Current Script',
          tone: 'danger',
          onConfirm: () => {
            setUndoSnapshot(script);
            setScript(converted);
            setSelectedIdx(0);
            setChatTurns((prev) =>
              prev.map((t) => (t.id === assistantTurnId ? { ...t, applied: true } : t))
            );
            setNotice(`Loaded "${converted.name}" (${converted.roles.length} roles) into the editor.`);
          },
        });
      } else {
        setUndoSnapshot(null);
        setScript(converted);
        setSelectedIdx(0);
        setChatTurns((prev) =>
          prev.map((t) => (t.id === assistantTurnId ? { ...t, applied: true } : t))
        );
        setNotice(`Loaded "${converted.name}" (${converted.roles.length} roles) into the editor.`);
      }
    } catch (err) {
      setForgeImportError(
        err instanceof Error ? err.message : 'Script Forge could not convert this script.'
      );
    } finally {
      setForgeImportBusy(false);
    }
  };

  const handleImportFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const trimmed = importUrl.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        setError('Script URL must use https://');
        return;
      }
    } catch {
      setError('Enter a valid https:// URL to a JSON script.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.loadScriptFromUrl(trimmed);
      setScript(res.script);
      setSelectedIdx(0);
      setImportUrl('');
      setShowUrlBar(false);
      setNotice(`Loaded "${res.script.name}" from HTTPS URL into the editor.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load script from URL');
    } finally {
      setBusy(false);
    }
  };

  const handleResetStarter = () => {
    setConfirmDialog({
      title: 'Start a Fresh Script?',
      message: 'Replace your current workspace draft with a fresh starter template? Unsaved changes will be lost.',
      confirmLabel: 'Reset Draft',
      tone: 'danger',
      onConfirm: () => {
        setScript(createStarterScript());
        setSelectedIdx(0);
        setUndoSnapshot(null);
        setNotice('Started a fresh script draft.');
      },
    });
  };

  const handleClearScript = () => {
    setConfirmDialog({
      title: 'Clear Script?',
      message: 'Remove all roles, jinxes, statuses, and script details from the editor? Unsaved changes will be lost.',
      confirmLabel: 'Clear Script',
      tone: 'danger',
      onConfirm: () => {
        setScript(createEmptyScript());
        setSelectedIdx(0);
        setUndoSnapshot(null);
        setRoleUndoSnapshot(null);
        setReminderDraft('');
        setJinxRole1('');
        setJinxRole2('');
        setJinxReason('');
        setStatusLabelDraft('');
        setError('');
        setNotice('Cleared the script editor.');
      },
    });
  };

  const sendChatMessage = async (promptOverride?: string) => {
    const text = (promptOverride ?? chatInput).trim();
    if (!text || aiBusy) return;
    setError('');
    setNotice('');

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
    };
    const nextHistory = [...chatTurns, userTurn];
    setChatTurns(nextHistory);
    if (!promptOverride) setChatInput('');
    setAiBusy(true);

    try {
      const res = await api.scriptForgeChat({
        messages: nextHistory.map((t) => ({ role: t.role, content: t.content })),
        script: prepareExportScript(),
      });
      const assistantTurn: ChatTurn = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        proposedScript: res.script,
      };
      setChatTurns((prev) => [...prev, assistantTurn]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Script Forge request failed';
      setChatTurns((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: `Could not complete request: ${msg}`,
        },
      ]);
    } finally {
      setAiBusy(false);
    }
  };

  const applyProposedScript = (turnId: string, proposed: Script) => {
    setUndoSnapshot(script);
    setScript(proposed);
    setSelectedIdx(0);
    setChatTurns((prev) =>
      prev.map((t) => (t.id === turnId ? { ...t, applied: true } : t))
    );
    setNotice(`Applied "${proposed.name}" (${proposed.roles.length} roles) to the editor.`);
  };

  const handleUndoAiApply = () => {
    if (!undoSnapshot) return;
    setScript(undoSnapshot);
    setSelectedIdx(0);
    setUndoSnapshot(null);
    setNotice('Restored your previous draft.');
  };


  return (
    <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '1rem 1.25rem 2.5rem', minHeight: '100vh' }}>
      {/* Top Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
          paddingBottom: '0.9rem',
          marginBottom: '1rem',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Lobby
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Feather size={18} color="#c49852" />
            <div>
              <h1 className="display-title" style={{ margin: 0, fontSize: '1.25rem', lineHeight: 1.1 }}>
                Script Editor
              </h1>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                <span>{script.roles.length} total roles</span>
                {TEAMS.filter((t) => teamCounts[t] > 0).map((t) => (
                  <span key={t} style={{ color: TEAM_COLORS[t] }}>
                    • {teamCounts[t]} {TEAM_LABELS[t]}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', position: 'relative' }}>
          <div
            role="group"
            aria-label="Token Art Style"
            title="Preview token emblem art style"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              background: 'rgba(20, 15, 11, 0.72)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '7px',
              padding: '2px',
              gap: '2px',
            }}
          >
            {TOKEN_ART_STYLES.map((opt) => {
              const active = tokenArtStyle === opt.id;
              const shortLabel =
                opt.id === 'engraved_svg' ? 'Engraved' : opt.id === 'woodcut' ? 'Woodcut' : 'Painted';
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    applyTokenArtStyle(opt.id as TokenArtStyle);
                    if (user && !user.isGuest) {
                      void api.updateProfile({ tokenArtStyle: opt.id }).catch(() => {});
                    }
                  }}
                  title={`${opt.label} (${opt.desc})`}
                  style={{
                    padding: '0.22rem 0.5rem',
                    fontSize: '0.72rem',
                    fontWeight: active ? 600 : 500,
                    borderRadius: '5px',
                    border: 'none',
                    cursor: 'pointer',
                    background: active ? 'rgba(196, 152, 82, 0.22)' : 'transparent',
                    color: active ? '#f0d8a8' : 'var(--text-secondary)',
                    transition: 'background 140ms ease, color 140ms ease',
                  }}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowLoadMenu((v) => !v)}
            >
              <FolderOpen size={14} /> Load
            </button>
            {showLoadMenu && (
              <div
                className="card"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  right: 0,
                  width: '260px',
                  padding: '0.6rem',
                  zIndex: 40,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem',
                  boxShadow: '0 14px 36px rgba(0,0,0,0.7)',
                }}
              >
                <label className="btn btn-sm" style={{ justifyContent: 'flex-start', cursor: 'pointer' }}>
                  <Upload size={13} /> Import .json File
                  <input
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      void handleImportFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => openForgeImportModal()}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Feather size={13} color="#c49852" /> Import from Another Platform
                  </span>
                  <SupporterBadge tier="inner_circle" locked={!isSubscriber} compact />
                </button>
                {user && !user.isGuest && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setShowLoadMenu(false);
                      setShowUrlBar((v) => !v);
                    }}
                  >
                    <Link2 size={13} /> Load from HTTPS URL
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    setShowLoadMenu(false);
                    handleResetStarter();
                  }}
                >
                  <RotateCcw size={13} /> New Starter Script
                </button>
                {savedScripts.length > 0 && (
                  <>
                    <div style={{ borderTop: '1px solid var(--border-subtle)', margin: '0.2rem 0' }} />
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', padding: '0 0.2rem' }}>
                      Saved in Account
                    </div>
                    <div style={{ maxHeight: '200px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      {savedScripts.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className="btn btn-sm"
                          style={{ justifyContent: 'space-between', fontSize: '0.78rem' }}
                          onClick={() => void handleLoadSaved(s.id)}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{s.roleCount}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={handleClearScript}
            title="Clear all roles and script details"
          >
            <Trash2 size={14} /> Clear Script
          </button>

          <button type="button" className="btn btn-sm" onClick={handleDownloadJson}>
            <Download size={14} /> Download .json
          </button>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => void handleSaveToAccount()}
            title={user && !user.isGuest ? 'Save to your account library' : 'Sign in to save to your account'}
          >
            <Save size={14} /> {busy ? 'Saving...' : 'Save to Library'}
            <SupporterBadge tier="inner_circle" locked={!isSubscriber} compact />
          </button>

          {(!user || user.isGuest) && onOpenSignIn && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenSignIn('login')}
            >
              <KeyRound size={14} /> Sign In
            </button>
          )}
        </div>
      </header>

      {/* Optional HTTPS URL Import Bar */}
      {showUrlBar && (
        <form
          onSubmit={(e) => void handleImportFromUrl(e)}
          className="card"
          style={{
            padding: '0.65rem 0.85rem',
            marginBottom: '0.9rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            flexWrap: 'wrap',
            borderColor: 'var(--border-brass)',
          }}
        >
          <Link2 size={15} color="#c49852" />
          <input
            type="url"
            className="input"
            placeholder="https://example.com/script.json"
            value={importUrl}
            onChange={(e) => setImportUrl(e.target.value)}
            style={{ flex: 1, minWidth: '220px', fontSize: '0.82rem' }}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !importUrl.trim()}>
            Load URL
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setShowUrlBar(false)}>
            <X size={14} />
          </button>
        </form>
      )}

      {/* Notices & Errors */}
      {notice && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.6rem 0.85rem',
            borderRadius: '8px',
            background: 'var(--accent-sage-dim)',
            border: '1px solid rgba(126, 168, 116, 0.35)',
            color: '#a5c79b',
            fontSize: '0.82rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} style={{ background: 'transparent', border: 'none', color: 'inherit' }}>
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.6rem 0.85rem',
            borderRadius: '8px',
            background: 'var(--accent-wax-dim)',
            border: '1px solid var(--border-wax)',
            color: '#f2b8ad',
            fontSize: '0.82rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.6rem',
            flexWrap: 'wrap',
          }}
        >
          <span>{error}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            {pendingUnparsedImport && isSubscriber && aiStatus.configured && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ fontSize: '0.74rem', padding: '0.24rem 0.55rem' }}
                onClick={() => {
                  const pending = pendingUnparsedImport;
                  setError('');
                  setPendingUnparsedImport(null);
                  openForgeImportModal(pending);
                }}
              >
                <Feather size={12} /> Convert with Script Forge
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setError('');
                setPendingUnparsedImport(null);
              }}
              style={{ background: 'transparent', border: 'none', color: 'inherit' }}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Script Metadata Strip */}
      <section
        className="card"
        style={{
          padding: '0.9rem 1rem',
          marginBottom: '1rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '0.7rem',
          alignItems: 'end',
        }}
      >
        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Script Name
          </label>
          <input
            className="input"
            placeholder="Midnight Vigil"
            value={script.name}
            onChange={(e) => setScript((prev) => ({ ...prev, name: e.target.value }))}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Author
          </label>
          <input
            className="input"
            placeholder={user?.displayName || 'Your Name'}
            value={script.author}
            onChange={(e) => setScript((prev) => ({ ...prev, author: e.target.value }))}
          />
        </div>

        <div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Difficulty
            <HelpTip
              label="Difficulty"
              title="Script Difficulty"
              text="A complexity guide shown to players in the Lobby and Script Reference so groups know what to expect."
            />
          </label>
          <select
            className="input"
            value={script.difficulty || 'Custom'}
            onChange={(e) => setScript((prev) => ({ ...prev, difficulty: e.target.value }))}
          >
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Host / Storyteller Title
            <HelpTip
              label="Host / Storyteller Title"
              title="Custom Host Title"
              text="Optional flavor title shown for the host at the table (e.g. Narrator, Archivist, Gamemaster). Leave blank to use Storyteller."
            />
          </label>
          <input
            className="input"
            placeholder="Storyteller (default)"
            value={script.storytellerTitle || ''}
            onChange={(e) => setScript((prev) => ({ ...prev, storytellerTitle: e.target.value }))}
          />
        </div>

        <div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Seal Accent Color
            <HelpTip
              label="Seal Accent Color"
              title="Seal Accent Color"
              text="The wax-seal highlight color used for this script's card, header trim, and visual accents."
            />
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', height: '38px' }}>
            {ACCENT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Accent color ${hex}`}
                onClick={() => setScript((prev) => ({ ...prev, accentColor: hex }))}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '999px',
                  background: hex,
                  border: script.accentColor === hex ? '2px solid #efe5d1' : '1px solid rgba(255,255,255,0.2)',
                  padding: 0,
                }}
              />
            ))}
            <input
              type="color"
              aria-label="Custom accent color"
              value={script.accentColor || '#8a2323'}
              onChange={(e) => setScript((prev) => ({ ...prev, accentColor: e.target.value }))}
              style={{
                width: 28,
                height: 28,
                padding: 0,
                border: '1px solid var(--border-subtle)',
                borderRadius: '6px',
                background: 'transparent',
                cursor: 'pointer',
              }}
            />
          </div>
        </div>

        <div style={{ gridColumn: '1 / -1' }}>
          <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
            Description
          </label>
          <input
            className="input"
            placeholder="One or two sentences setting the mood and theme of this script…"
            value={script.description}
            onChange={(e) => setScript((prev) => ({ ...prev, description: e.target.value }))}
          />
        </div>

        {/* Collapsible Script-Level Status Effects (optional progressive disclosure) */}
        <div style={{ gridColumn: '1 / -1', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.55rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}
                onClick={() => setShowStatusesEditor((v) => !v)}
              >
                {showStatusesEditor ? 'Hide' : 'Customize'} Script Status Effects ({(script.statuses || []).length})
              </button>
              <HelpTip
                label="Script Status Effects"
                title="Script Status Effects"
                text="Optional custom status tokens (such as Cursed or Hexed) that replace the universal Status tab tokens (Drunk, Poisoned, Protected, etc.) when this script is played."
              />
            </div>
            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              Optional: overrides the default Status tab tokens (Drunk, Poisoned, Protected, etc.) when this script is played.
            </span>
          </div>
          {showStatusesEditor && (
            <div style={{ marginTop: '0.55rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {(script.statuses || []).map((st) => (
                  <ReminderTokenBadge
                    key={st.label}
                    token={{
                      id: `status-${st.label}`,
                      label: st.label,
                      iconKey: st.iconKey || 'flask',
                      color: st.color || '#73449e',
                      isCustom: true,
                    }}
                    variant="chip"
                    onRemove={() => removeScriptStatus(st.label)}
                  />
                ))}
                {(script.statuses || []).length === 0 && (
                  <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                    Using universal defaults (Drunk, Poisoned, Protected, Dead, Marked, False Info, No Ability, Linked).
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                {COMMON_REMINDER_PRESETS.map((preset) => {
                  const exists = (script.statuses || []).some(
                    (s) => s.label.toLowerCase() === preset.label.toLowerCase()
                  );
                  const tokenObj: ReminderToken = {
                    id: `st-preset-${preset.label}`,
                    label: preset.label,
                    iconKey: preset.iconKey,
                    color: preset.color,
                  };
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        exists
                          ? removeScriptStatus(preset.label)
                          : addScriptStatus(preset)
                      }
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.2rem 0.45rem',
                        borderRadius: '999px',
                        fontSize: '0.72rem',
                        background: exists ? `${preset.color}30` : 'rgba(212, 195, 160, 0.05)',
                        border: `1px solid ${exists ? preset.color : 'var(--border-subtle)'}`,
                        color: exists ? '#f5ebd8' : 'var(--text-secondary)',
                      }}
                    >
                      <ReminderTokenBadge token={tokenObj} variant="circle" size={18} showLabel={false} showTooltip={false} />
                      <span>{preset.label}</span>
                      {exists && <Check size={11} />}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <ReminderTokenBadge
                    token={{
                      id: 'status-preview',
                      label: statusLabelDraft.trim() || 'Status',
                      iconKey: statusIconDraft,
                      color: statusColorDraft,
                      isCustom: true,
                    }}
                    variant="circle"
                    size={28}
                    showLabel={false}
                    showTooltip={false}
                  />
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: '180px', fontSize: '0.78rem', padding: '0.34rem 0.55rem' }}
                    placeholder="Custom script status (e.g. Cursed, Hexed)…"
                    value={statusLabelDraft}
                    onChange={(e) => setStatusLabelDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addScriptStatus();
                      }
                    }}
                  />
                  <button type="button" className="btn btn-sm" onClick={() => addScriptStatus()} disabled={!statusLabelDraft.trim()}>
                    <Plus size={13} /> Add Status
                  </button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.24rem' }}>
                    {REMINDER_ICON_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const active = statusIconDraft === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          title={opt.label}
                          onClick={() => setStatusIconDraft(opt.key)}
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: '6px',
                            display: 'grid',
                            placeItems: 'center',
                            background: active ? `${statusColorDraft}33` : 'rgba(212, 195, 160, 0.05)',
                            border: `1.5px solid ${active ? statusColorDraft : 'var(--border-subtle)'}`,
                            color: active ? '#f5ebd8' : 'var(--text-secondary)',
                          }}
                        >
                          <Icon size={13} />
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', gap: '0.28rem', alignItems: 'center' }}>
                    {REMINDER_COLOR_OPTIONS.map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        title={swatch.name}
                        onClick={() => setStatusColorDraft(swatch.hex)}
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: '999px',
                          background: swatch.hex,
                          border: statusColorDraft === swatch.hex ? '2.5px solid #f5ebd8' : '1px solid rgba(255,255,255,0.25)',
                          boxShadow: statusColorDraft === swatch.hex ? `0 0 0 2px ${swatch.hex}88` : 'none',
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Main 3-Column Editor Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(240px, 280px) minmax(360px, 1fr) minmax(310px, 380px)',
          gap: '1rem',
          alignItems: 'start',
        }}
      >
        {/* LEFT COLUMN: Role Roster */}
        <aside
          className="card"
          style={{
            padding: '0.85rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            maxHeight: 'calc(100vh - 210px)',
            overflowY: 'auto',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.3rem',
              padding: '0.2rem',
              borderRadius: '8px',
              background: 'rgba(0,0,0,0.28)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setRosterPaneTab('script')}
              style={{
                padding: '0.32rem 0.4rem',
                borderRadius: '6px',
                border: 'none',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
                background: rosterPaneTab === 'script' ? 'rgba(196, 152, 82, 0.22)' : 'transparent',
                color: rosterPaneTab === 'script' ? '#f2dfb8' : 'var(--text-muted)',
              }}
            >
              Script ({script.roles.length})
            </button>
            <button
              type="button"
              onClick={() => setRosterPaneTab('custom')}
              style={{
                padding: '0.32rem 0.4rem',
                borderRadius: '6px',
                border: 'none',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
                background: rosterPaneTab === 'custom' ? 'rgba(196, 152, 82, 0.22)' : 'transparent',
                color: rosterPaneTab === 'custom' ? '#f2dfb8' : 'var(--text-muted)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.25rem',
              }}
            >
              <BookOpen size={11} /> Custom ({customLibrary.length})
            </button>
          </div>

          {rosterPaneTab === 'script' ? (
            <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="display-title" style={{ margin: 0, fontSize: '0.96rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              Roles ({script.roles.length})
              <HelpTip
                label="Role Roster"
                title="Role Roster"
                text="All characters and modifiers in this script, grouped by team. Use the up/down arrows to change their display order on the Script Reference sheet."
              />
            </h2>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ fontSize: '0.72rem', padding: '0.28rem 0.55rem' }}
              onClick={() => addRole(selectedRole?.team || 'citizen')}
            >
              <Plus size={13} /> Add Role
            </button>
          </div>

          {TEAMS.map((team) => {
            const entries = script.roles
              .map((role, index) => ({ role, index }))
              .filter((e) => e.role.team === team);
            return (
              <div key={team} style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: TEAM_COLORS[team],
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span className="team-dot" style={{ background: TEAM_COLORS[team] }} />
                    {TEAM_LABELS[team]}s ({entries.length})
                  </span>
                  <button
                    type="button"
                    title={`Add ${TEAM_LABELS[team]}`}
                    onClick={() => addRole(team)}
                    style={{
                      background: 'transparent',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '5px',
                      color: 'var(--text-secondary)',
                      padding: '0.1rem 0.3rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                    }}
                  >
                    <Plus size={11} />
                  </button>
                </div>

                {entries.map(({ role, index }) => {
                  const active = index === selectedIdx;
                  return (
                    <div
                      key={`${role.id}_${index}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        padding: '0.38rem 0.48rem',
                        borderRadius: '8px',
                        border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                        background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedIdx(index)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          textAlign: 'left',
                        }}
                      >
                        <RoleIcon role={role} diameter={32} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: '0.82rem',
                              fontWeight: 600,
                              color: '#efe5d1',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {role.name || 'Unnamed Role'}
                          </div>
                          <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', display: 'flex', gap: '0.35rem' }}>
                            <span>{TOKEN_ICON_MAP[role.iconKey]?.label || role.iconKey}</span>
                            {role.firstNight > 0 && <span>· N1:{role.firstNight}</span>}
                            {role.otherNight > 0 && <span>· N*:{role.otherNight}</span>}
                          </div>
                        </div>
                      </button>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.1rem' }}>
                        <button
                          type="button"
                          title="Move up"
                          disabled={index === 0}
                          onClick={() => moveRole(index, -1)}
                          style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', padding: '0.15rem', opacity: index === 0 ? 0.3 : 1 }}
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          title="Move down"
                          disabled={index === script.roles.length - 1}
                          onClick={() => moveRole(index, 1)}
                          style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', padding: '0.15rem', opacity: index === script.roles.length - 1 ? 0.3 : 1 }}
                        >
                          <ArrowDown size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                <h2 className="display-title" style={{ margin: 0, fontSize: '0.92rem' }}>
                  Custom Characters
                </h2>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ fontSize: '0.68rem', padding: '0.22rem 0.45rem', borderColor: 'var(--border-brass)', color: '#e6c580' }}
                  onClick={handleSaveRoleToCustomLibrary}
                  title="Save the currently selected role into your Custom Characters library"
                >
                  <Plus size={12} /> Save Current
                </button>
              </div>
              <p style={{ margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                Characters saved from in-game edits or here. Click + Add to drop any into this script.
              </p>
              <input
                className="input"
                style={{ fontSize: '0.75rem', padding: '0.32rem 0.5rem' }}
                placeholder="Search custom characters..."
                value={customLibSearch}
                onChange={(e) => setCustomLibSearch(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setCustomLibTeamFilter('all')}
                  className="badge"
                  style={{
                    cursor: 'pointer',
                    fontSize: '0.64rem',
                    background: customLibTeamFilter === 'all' ? 'rgba(196, 152, 82, 0.25)' : 'transparent',
                    color: customLibTeamFilter === 'all' ? '#f2dfb8' : 'var(--text-muted)',
                  }}
                >
                  All
                </button>
                {TEAMS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setCustomLibTeamFilter(t)}
                    className="badge"
                    style={{
                      cursor: 'pointer',
                      fontSize: '0.64rem',
                      borderColor: customLibTeamFilter === t ? TEAM_COLORS[t] : undefined,
                      background: customLibTeamFilter === t ? `${TEAM_COLORS[t]}25` : 'transparent',
                      color: customLibTeamFilter === t ? TEAM_COLORS[t] : 'var(--text-muted)',
                    }}
                  >
                    {TEAM_LABELS[t]}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {filteredCustomLibrary.length === 0 ? (
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', padding: '0.75rem 0.4rem', textAlign: 'center' }}>
                    {customLibrary.length === 0
                      ? 'No saved custom characters yet. Save any role from the editor or from an in-game session.'
                      : 'No custom characters match your filter.'}
                  </div>
                ) : (
                  filteredCustomLibrary.map((char) => (
                    <div
                      key={char.id}
                      style={{
                        padding: '0.45rem 0.5rem',
                        borderRadius: '8px',
                        background: 'rgba(212, 195, 160, 0.04)',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <RoleIcon role={char} size={18} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: '0.79rem', fontWeight: 700, color: '#f2e6cf', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {char.name}
                          </div>
                          <div style={{ fontSize: '0.65rem', color: TEAM_COLORS[char.team] }}>
                            {TEAM_LABELS[char.team]}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomCharacter(char)}
                          title={`Delete ${char.name} from library`}
                          style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '0.15rem' }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      {char.ability && (
                        <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', lineHeight: 1.3 }}>
                          {char.ability}
                        </div>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ fontSize: '0.69rem', padding: '0.24rem 0.5rem', justifyContent: 'center' }}
                        onClick={() => handleAddCustomCharacterToScript(char)}
                      >
                        <Plus size={12} /> Add to Script
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </aside>

        {/* CENTER COLUMN: Role Inspector & Engraved Icon Picker */}
        <section
          className="card"
          style={{
            padding: '1rem 1.1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          {selectedRole ? (
            <>
              {/* Live Parchment Token Preview */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1.1rem',
                  padding: '0.9rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(16, 12, 10, 0.65)',
                  border: '1px solid var(--border-brass)',
                  flexWrap: 'wrap',
                }}
              >
                <RoleIcon role={selectedRole} diameter={108} showName />
                <div style={{ flex: 1, minWidth: '180px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.3rem' }}>
                    <span
                      className="badge"
                      style={{
                        color: '#fff',
                        background: `${TEAM_COLORS[selectedRole.team]}cc`,
                        borderColor: TEAM_COLORS[selectedRole.team],
                      }}
                    >
                      {TEAM_LABELS[selectedRole.team]}
                    </span>
                    <span className="badge">
                      {TOKEN_ICON_MAP[selectedRole.iconKey]?.label || selectedRole.iconKey}
                    </span>
                    {selectedRole.setup && <span className="badge">Setup</span>}
                  </div>
                  <div className="display-title" style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f2e6cf' }}>
                    {selectedRole.name || 'Unnamed Role'}
                  </div>
                  <p className="serif-body" style={{ margin: '0.3rem 0 0', fontSize: '0.95rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                    {selectedRole.ability || 'Describe this role’s power below…'}
                  </p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ borderColor: 'var(--border-brass)', color: '#e6c580' }}
                    onClick={handleSaveRoleToCustomLibrary}
                    title="Save this character to your reusable Custom Characters library"
                  >
                    <BookOpen size={13} /> Save to Library
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => duplicateRole(selectedIdx)}
                    title="Duplicate role"
                  >
                    <Copy size={13} /> Duplicate
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={script.roles.length <= 1}
                    onClick={() => removeRole(selectedIdx)}
                    title="Delete role"
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              </div>

              {pendingLibraryOverwrite && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.6rem 0.8rem',
                    borderRadius: '8px',
                    background: 'rgba(196, 152, 82, 0.14)',
                    border: '1px solid rgba(196, 152, 82, 0.45)',
                    fontSize: '0.78rem',
                  }}
                >
                  <span>
                    <strong>&ldquo;{pendingLibraryOverwrite.name}&rdquo;</strong> is already in your Custom Characters library. Overwrite it or save as a new character?
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setPendingLibraryOverwrite(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ borderColor: 'var(--border-brass)', color: '#e6c580' }}
                      onClick={() => void executeSaveRoleToCustomLibrary(false)}
                    >
                      Save as New
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void executeSaveRoleToCustomLibrary(true, pendingLibraryOverwrite.id)}
                    >
                      Overwrite Existing
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Undo Banner for Library Role Reuse */}
              {roleUndoSnapshot && roleUndoSnapshot.idx === selectedIdx && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    padding: '0.45rem 0.7rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-brass)',
                    background: 'var(--accent-brass-dim)',
                    fontSize: '0.76rem',
                    color: '#f2e6cf',
                  }}
                >
                  <span>Applied {roleUndoSnapshot.label}.</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.72rem', padding: '0.18rem 0.5rem' }}
                      onClick={handleUndoRoleReuse}
                    >
                      <RotateCcw size={12} /> Undo
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label="Dismiss undo notice"
                      style={{ fontSize: '0.72rem', padding: '0.18rem 0.35rem' }}
                      onClick={() => setRoleUndoSnapshot(null)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              )}

              {/* Name & Team */}
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) auto', gap: '0.75rem', alignItems: 'end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.28rem' }}>
                    Role Name
                  </label>
                  <input
                    className="input"
                    value={selectedRole.name}
                    onChange={(e) => updateRole(selectedIdx, { name: e.target.value })}
                    placeholder="e.g. Lantern Keeper"
                  />
                </div>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontSize: '0.8rem',
                    color: 'var(--text-secondary)',
                    height: '38px',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={!!selectedRole.setup}
                    onChange={(e) => updateRole(selectedIdx, { setup: e.target.checked })}
                  />
                  Modifies setup
                  <HelpTip
                    label="Modifies setup"
                    title="Modifies Setup"
                    text="Check this if the role changes which tokens go into the starting bag (for example, adding extra Strangers or swapping roles during setup). Displays a Setup badge."
                  />
                </label>
              </div>

              <div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.32rem' }}>
                  Alignment &amp; Team
                  <HelpTip
                    label="Alignment and Team"
                    title="Alignment & Team"
                    text="Sets the role's faction and token color: Citizens (Good powers), Strangers (Good with drawbacks), Accomplices (Evil helpers), Fiends (Evil leaders), Wanderers (drop-in guests), and Myths (table-wide rules or variants)."
                  />
                </label>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                  {TEAMS.map((t) => {
                    const active = selectedRole.team === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        className="btn btn-sm"
                        onClick={() => updateRole(selectedIdx, { team: t })}
                        style={{
                          borderColor: active ? TEAM_COLORS[t] : 'var(--border-subtle)',
                          background: active ? `${TEAM_COLORS[t]}33` : 'var(--bg-elevated)',
                          color: active ? '#f5efe2' : 'var(--text-secondary)',
                          fontSize: '0.76rem',
                        }}
                      >
                        <span className="team-dot" style={{ background: TEAM_COLORS[t] }} />
                        {TEAM_LABELS[t]}
                      </button>
                    );
                  })}
                </div>
                {selectedRole.team === 'myth' && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.45rem' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                      Modifier Type:
                      <HelpTip
                        label="Modifier Type"
                        title="Modifier Type"
                        text="Table Rules add optional mechanics the Storyteller can toggle on or off. Table Variants alter core win conditions or game structure."
                      />
                    </span>
                    <button
                      type="button"
                      className={`btn btn-sm ${(selectedRole.subtype || 'rule') === 'rule' ? 'btn-primary' : ''}`}
                      style={{ fontSize: '0.7rem', padding: '0.16rem 0.5rem' }}
                      onClick={() => updateRole(selectedIdx, { subtype: 'rule' })}
                    >
                      Table Rule
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${selectedRole.subtype === 'variant' ? 'btn-primary' : ''}`}
                      style={{ fontSize: '0.7rem', padding: '0.16rem 0.5rem' }}
                      onClick={() => updateRole(selectedIdx, { subtype: 'variant' })}
                    >
                      Table Variant
                    </button>
                  </div>
                )}
              </div>

              {/* Ability */}
              <div>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.28rem' }}>
                  Ability Text
                  <HelpTip
                    label="Ability Text"
                    title="Ability Text"
                    text="The power description shown on the Script Reference sheet and player tokens. Use 'Each night*' (with an asterisk) when a power skips the first night."
                  />
                </label>
                <textarea
                  className="input serif-body"
                  rows={2}
                  style={{ fontSize: '0.96rem' }}
                  placeholder="Each night, choose a player…"
                  value={selectedRole.ability}
                  onChange={(e) => updateRole(selectedIdx, { ability: e.target.value })}
                />
              </div>

              {/* Engraved Token Icon Picker */}
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.76rem', fontWeight: 600, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Token Icon ({filteredIcons.length})
                      <HelpTip
                        label="Token Icon"
                        title="Token Icon"
                        text="Choose the emblem stamped onto this role's token. Icons marked with a gold dot match roles in your saved library so you can reuse them with one click."
                      />
                    </label>
                    {libraryScripts.length > 0 && (
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                        <span style={{ width: 6, height: 6, borderRadius: '999px', background: 'var(--accent-brass)', display: 'inline-block' }} />
                        Saved in your library
                      </span>
                    )}
                  </div>
                  <div style={{ position: 'relative', flex: '1 1 170px', maxWidth: '240px' }}>
                    <Search
                      size={13}
                      style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
                    />
                    <input
                      className="input"
                      placeholder="Search icons (wolf, orb, dagger)…"
                      value={iconQuery}
                      onChange={(e) => setIconQuery(e.target.value)}
                      style={{ paddingLeft: '1.85rem', paddingTop: '0.32rem', paddingBottom: '0.32rem', fontSize: '0.76rem' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
                  {ICON_CATEGORIES.map((cat) => {
                    const active = iconCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                        style={{ fontSize: '0.72rem', padding: '0.22rem 0.55rem' }}
                        onClick={() => setIconCategory(cat.id)}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))',
                    gap: '0.45rem',
                    maxHeight: '235px',
                    overflowY: 'auto',
                    padding: '0.35rem',
                    borderRadius: '8px',
                    background: 'rgba(16, 12, 10, 0.55)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  {filteredIcons.map((icon) => {
                    const isPicked = selectedRole.iconKey === icon.key;
                    const savedCount = libraryRolesByIcon[icon.key]?.length ?? 0;
                    return (
                      <button
                        key={icon.key}
                        type="button"
                        title={savedCount > 0 ? `${icon.label} (${savedCount} saved in your library)` : icon.label}
                        aria-label={`Select icon ${icon.label}`}
                        aria-pressed={isPicked}
                        onClick={() => {
                          updateRole(selectedIdx, { iconKey: icon.key });
                          setIconSuggestionOpen(true);
                        }}
                        style={{
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '0.22rem',
                          padding: '0.35rem 0.2rem',
                          borderRadius: '8px',
                          border: `1px solid ${isPicked ? 'var(--border-brass)' : 'transparent'}`,
                          background: isPicked ? 'var(--accent-brass-dim)' : 'transparent',
                        }}
                      >
                        {savedCount > 0 && (
                          <span
                            aria-hidden="true"
                            style={{
                              position: 'absolute',
                              top: 5,
                              right: 5,
                              width: 6,
                              height: 6,
                              borderRadius: '999px',
                              background: 'var(--accent-brass)',
                            }}
                          />
                        )}
                        <RoleIcon
                          role={{ ...selectedRole, iconKey: icon.key }}
                          diameter={38}
                          artStyleOverride={tokenArtStyle}
                        />
                        <span
                          style={{
                            fontSize: '0.62rem',
                            color: isPicked ? '#f2e6cf' : 'var(--text-muted)',
                            textAlign: 'center',
                            lineHeight: 1.15,
                            maxWidth: '100%',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {icon.label}
                        </span>
                      </button>
                    );
                  })}
                  {filteredIcons.length === 0 && (
                    <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '1rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      No matching icons. Try another keyword.
                    </div>
                  )}
                </div>

                {/* Inline Library Reuse & Opt-In Script Forge Suggestion Tray */}
                {iconSuggestionOpen && (selectedIconMatches.length > 0 || (isSubscriber && aiStatus.configured) || !isSubscriber) && (
                  <div
                    data-testid="icon-suggestion-tray"
                    style={{
                      marginTop: '0.65rem',
                      padding: '0.7rem 0.8rem',
                      borderRadius: '9px',
                      border: '1px solid var(--border-brass)',
                      background: 'rgba(24, 18, 14, 0.88)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.55rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <div>
                        <div style={{ fontSize: '0.76rem', fontWeight: 600, color: '#f2e6cf' }}>
                          {selectedIconMatches.length > 0
                            ? `Reuse from Your Library (${selectedIconMatches.length} ${selectedIconMatches.length === 1 ? 'match' : 'matches'} for ${TOKEN_ICON_MAP[selectedRole.iconKey]?.label || selectedRole.iconKey})`
                            : `No saved roles use ${TOKEN_ICON_MAP[selectedRole.iconKey]?.label || selectedRole.iconKey} yet`}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                          {selectedIconMatches.length > 0
                            ? isSelectedRoleCustomized
                              ? 'Applying a saved role replaces this role’s fields (Undo is available).'
                              : 'Pick a role from your saved scripts to prefill name, team, ability, night order, and reminders.'
                            : 'Draft an original role for this icon with Script Forge, or fill in the fields above.'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        aria-label="Dismiss icon suggestions"
                        style={{ fontSize: '0.7rem', padding: '0.15rem 0.35rem' }}
                        onClick={() => setIconSuggestionOpen(false)}
                      >
                        <X size={12} />
                      </button>
                    </div>

                    {selectedIconMatches.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '175px', overflowY: 'auto' }}>
                        {selectedIconMatches.map((match, mIdx) => (
                          <div
                            key={`${match.scriptId}_${match.role.id}_${mIdx}`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.65rem',
                              padding: '0.5rem 0.65rem',
                              borderRadius: '7px',
                              border: '1px solid var(--border-subtle)',
                              background: 'var(--bg-elevated)',
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#f2e6cf' }}>
                                  {match.role.name}
                                </span>
                                <span className="badge" style={{ fontSize: '0.64rem', padding: '0.06rem 0.38rem' }}>
                                  {match.scriptName}
                                </span>
                                <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                  <span className="team-dot" style={{ background: TEAM_COLORS[match.role.team] }} />
                                  {TEAM_LABELS[match.role.team]}
                                </span>
                              </div>
                              {match.role.ability && (
                                <p
                                  className="serif-body"
                                  style={{
                                    margin: '0.2rem 0 0',
                                    fontSize: '0.8rem',
                                    color: 'var(--text-secondary)',
                                    lineHeight: 1.35,
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    overflow: 'hidden',
                                  }}
                                >
                                  {match.role.ability}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem', whiteSpace: 'nowrap', flexShrink: 0 }}
                              onClick={() => applyLibraryRole(match.role, match.scriptName)}
                            >
                              Use This Role
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {(isSubscriber && aiStatus.configured) ? (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                          flexWrap: 'wrap',
                          paddingTop: selectedIconMatches.length > 0 ? '0.45rem' : 0,
                          borderTop: selectedIconMatches.length > 0 ? '1px solid var(--border-subtle)' : 'none',
                        }}
                      >
                        <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                          {selectedIconMatches.length > 0
                            ? `Want something fresh for ${TOKEN_ICON_MAP[selectedRole.iconKey]?.label || selectedRole.iconKey} instead?`
                            : `Let Script Forge invent an original ${TEAM_LABELS[selectedRole.team]} for ${TOKEN_ICON_MAP[selectedRole.iconKey]?.label || selectedRole.iconKey}.`}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={aiBusy}
                          style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem' }}
                          onClick={handleSuggestRoleWithForge}
                        >
                          <Feather size={12} color="#c49852" /> Suggest with Script Forge
                        </button>
                      </div>
                    ) : !isSubscriber ? (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                          flexWrap: 'wrap',
                          fontSize: '0.7rem',
                          color: 'var(--text-muted)',
                          paddingTop: selectedIconMatches.length > 0 ? '0.45rem' : 0,
                          borderTop: selectedIconMatches.length > 0 ? '1px solid var(--border-subtle)' : 'none',
                        }}
                      >
                        <span>Script Forge role drafting requires a ($4/mo) Patreon membership.</span>
                        <SupporterBadge tier="inner_circle" locked />
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Night Order & Reminder Tokens */}
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.32rem', fontSize: '0.74rem', fontWeight: 600, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Night Order &amp; Guided Prompts
                    <HelpTip
                      label="Night Order and Guided Prompts"
                      title="Night Order & Guided Prompts"
                      text="Controls when this role wakes during Night and lets the Storyteller send interactive prompts (such as picking players, Yes/No answers, or a Grimoire peek) straight from the Night Sheet."
                    />
                  </span>
                  {(selectedRole.firstNight > 0 || selectedRole.otherNight > 0) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.68rem', padding: '0.16rem 0.48rem' }}
                      title="Infer guided night prompt from ability & reminder text"
                      onClick={() => {
                        const patch: Partial<Role> = {};
                        if (selectedRole.firstNight > 0) {
                          const inferred = inferNightAction(selectedRole.ability, selectedRole.firstNightReminder);
                          if (inferred) patch.firstNightAction = inferred;
                        }
                        if (selectedRole.otherNight > 0) {
                          const inferred = inferNightAction(selectedRole.ability, selectedRole.otherNightReminder);
                          if (inferred) patch.otherNightAction = inferred;
                        }
                        if (Object.keys(patch).length > 0) {
                          updateRole(selectedIdx, patch);
                        }
                      }}
                    >
                      Auto-detect Prompt
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.7rem' }}>
                  <div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.24rem' }}>
                      First Night Order (0 = sleeps)
                      <HelpTip
                        label="First Night Order"
                        title="First Night Order"
                        text="Lower positive numbers wake earlier on Night 1 (for example, 8 wakes before 25). Leave at 0 if this role sleeps on the first night."
                      />
                    </label>
                    <NumberStepper
                      min={0}
                      max={999}
                      value={selectedRole.firstNight}
                      ariaLabel="First Night Order"
                      onChange={(next) => updateRole(selectedIdx, { firstNight: next })}
                    />
                    <input
                      className="input"
                      style={{ marginTop: '0.35rem', fontSize: '0.78rem' }}
                      placeholder="First night Storyteller reminder…"
                      value={selectedRole.firstNightReminder}
                      onChange={(e) => updateRole(selectedIdx, { firstNightReminder: e.target.value })}
                    />
                    {selectedRole.firstNight > 0 && (
                      <div style={{ marginTop: '0.35rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                        <select
                          className="input"
                          style={{ fontSize: '0.74rem', padding: '0.3rem 0.45rem' }}
                          value={selectedRole.firstNightAction?.kind || ''}
                          onChange={(e) => {
                            const kind = e.target.value as '' | NightActionKind;
                            updateRole(selectedIdx, {
                              firstNightAction: kind
                                ? {
                                    kind,
                                    count:
                                      kind === 'pick_players' || kind === 'pick_roles' || kind === 'show_info'
                                        ? selectedRole.firstNightAction?.count || 1
                                        : undefined,
                                    reply: selectedRole.firstNightAction?.reply,
                                  }
                                : undefined,
                            });
                          }}
                        >
                          {NIGHT_ACTION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              Guided: {opt.label}
                            </option>
                          ))}
                        </select>
                        {selectedRole.firstNightAction &&
                          (selectedRole.firstNightAction.kind === 'pick_players' ||
                            selectedRole.firstNightAction.kind === 'pick_roles' ||
                            selectedRole.firstNightAction.kind === 'show_info') && (
                            <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                              <NumberStepper
                                compact
                                min={1}
                                max={10}
                                title="Target count"
                                ariaLabel="First Night target count"
                                value={selectedRole.firstNightAction.count || 1}
                                onChange={(next) =>
                                  updateRole(selectedIdx, {
                                    firstNightAction: {
                                      ...selectedRole.firstNightAction!,
                                      count: next,
                                    },
                                  })
                                }
                              />
                              <select
                                className="input"
                                style={{ flex: 1, fontSize: '0.74rem', padding: '0.26rem 0.4rem' }}
                                value={selectedRole.firstNightAction.reply || ''}
                                onChange={(e) =>
                                  updateRole(selectedIdx, {
                                    firstNightAction: {
                                      ...selectedRole.firstNightAction!,
                                      reply: (e.target.value || undefined) as NightActionReply | undefined,
                                    },
                                  })
                                }
                              >
                                <option value="">No quick reply</option>
                                <option value="yes_no">Reply: Yes / No</option>
                                <option value="number">Reply: Number</option>
                              </select>
                            </div>
                          )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.24rem' }}>
                      Other Nights Order (0 = sleeps)
                      <HelpTip
                        label="Other Nights Order"
                        title="Other Nights Order"
                        text="Lower positive numbers wake earlier on Night 2 and onward. Leave at 0 if this role never wakes after Night 1."
                      />
                    </label>
                    <NumberStepper
                      min={0}
                      max={999}
                      value={selectedRole.otherNight}
                      ariaLabel="Other Nights Order"
                      onChange={(next) => updateRole(selectedIdx, { otherNight: next })}
                    />
                    <input
                      className="input"
                      style={{ marginTop: '0.35rem', fontSize: '0.78rem' }}
                      placeholder="Other nights Storyteller reminder…"
                      value={selectedRole.otherNightReminder}
                      onChange={(e) => updateRole(selectedIdx, { otherNightReminder: e.target.value })}
                    />
                    {selectedRole.otherNight > 0 && (
                      <div style={{ marginTop: '0.35rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                        <select
                          className="input"
                          style={{ fontSize: '0.74rem', padding: '0.3rem 0.45rem' }}
                          value={selectedRole.otherNightAction?.kind || ''}
                          onChange={(e) => {
                            const kind = e.target.value as '' | NightActionKind;
                            updateRole(selectedIdx, {
                              otherNightAction: kind
                                ? {
                                    kind,
                                    count:
                                      kind === 'pick_players' || kind === 'pick_roles' || kind === 'show_info'
                                        ? selectedRole.otherNightAction?.count || 1
                                        : undefined,
                                    reply: selectedRole.otherNightAction?.reply,
                                  }
                                : undefined,
                            });
                          }}
                        >
                          {NIGHT_ACTION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              Guided: {opt.label}
                            </option>
                          ))}
                        </select>
                        {selectedRole.otherNightAction &&
                          (selectedRole.otherNightAction.kind === 'pick_players' ||
                            selectedRole.otherNightAction.kind === 'pick_roles' ||
                            selectedRole.otherNightAction.kind === 'show_info') && (
                            <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                              <NumberStepper
                                compact
                                min={1}
                                max={10}
                                title="Target count"
                                ariaLabel="Other Nights target count"
                                value={selectedRole.otherNightAction.count || 1}
                                onChange={(next) =>
                                  updateRole(selectedIdx, {
                                    otherNightAction: {
                                      ...selectedRole.otherNightAction!,
                                      count: next,
                                    },
                                  })
                                }
                              />
                              <select
                                className="input"
                                style={{ flex: 1, fontSize: '0.74rem', padding: '0.26rem 0.4rem' }}
                                value={selectedRole.otherNightAction.reply || ''}
                                onChange={(e) =>
                                  updateRole(selectedIdx, {
                                    otherNightAction: {
                                      ...selectedRole.otherNightAction!,
                                      reply: (e.target.value || undefined) as NightActionReply | undefined,
                                    },
                                  })
                                }
                              >
                                <option value="">No quick reply</option>
                                <option value="yes_no">Reply: Yes / No</option>
                                <option value="number">Reply: Number</option>
                              </select>
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                    Reminder Tokens
                    <HelpTip
                      label="Reminder Tokens"
                      title="Reminder Tokens"
                      text="Small marker tokens the Storyteller places on seats in the Grimoire to track ongoing effects from this role (such as Poisoned, Protected, or Decoy). Pick prebuilt tokens or design custom ones with an icon and color."
                    />
                  </label>
                  <div style={{ display: 'flex', gap: '0.25rem' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${reminderPickerTab === 'prebuilt' ? 'btn-primary' : ''}`}
                      style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
                      onClick={() => setReminderPickerTab('prebuilt')}
                    >
                      Prebuilt
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${reminderPickerTab === 'custom' ? 'btn-primary' : ''}`}
                      style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
                      onClick={() => setReminderPickerTab('custom')}
                    >
                      Custom
                    </button>
                  </div>
                </div>

                {/* Active reminder tokens on this role (grouped with + copy button for multi-copy tokens like 3x Seen) */}
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {(() => {
                    const grouped: Array<{ label: string; count: number }> = [];
                    const idxByLabel = new Map<string, number>();
                    for (const rem of selectedRole.reminders || []) {
                      const existingIdx = idxByLabel.get(rem);
                      if (existingIdx !== undefined) {
                        grouped[existingIdx].count += 1;
                      } else {
                        idxByLabel.set(rem, grouped.length);
                        grouped.push({ label: rem, count: 1 });
                      }
                    }
                    return grouped.map(({ label: rem, count }) => {
                      const customStyle = selectedRole.reminderStyles?.[rem];
                      const defaultColor = TEAM_RING_COLORS[selectedRole.team]?.rim || '#b88428';
                      const tokenObj: ReminderToken = {
                        id: `role-rem-${selectedRole.id}-${rem}`,
                        label: count > 1 ? `${rem} ×${count}` : rem,
                        color: customStyle?.color || defaultColor,
                        iconKey: customStyle?.iconKey || selectedRole.iconKey,
                        roleId: customStyle?.iconKey ? undefined : selectedRole.id,
                        isCustom: Boolean(customStyle?.iconKey),
                      };
                      return (
                        <div key={rem} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                          <ReminderTokenBadge
                            token={tokenObj}
                            role={customStyle?.iconKey ? undefined : selectedRole}
                            variant="chip"
                            onRemove={() => removeReminder(rem, false)}
                          />
                          {count < 6 && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              title={`Add another copy of "${rem}" (${count} currently)`}
                              aria-label={`Add another copy of ${rem}`}
                              onClick={() => addReminderWithStyle(rem, customStyle, true)}
                              style={{
                                width: 22,
                                height: 22,
                                padding: 0,
                                borderRadius: '999px',
                                fontSize: '0.72rem',
                                lineHeight: 1,
                              }}
                            >
                              +
                            </button>
                          )}
                        </div>
                      );
                    });
                  })()}
                  {(selectedRole.reminders || []).length === 0 && (
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>No reminder tokens yet. Pick a prebuilt token or build a custom one below.</span>
                  )}
                </div>

                {/* Tab 1: Prebuilt reminder tokens */}
                {reminderPickerTab === 'prebuilt' && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(126px, 1fr))',
                      gap: '0.35rem',
                      padding: '0.5rem',
                      borderRadius: '8px',
                      background: 'rgba(18, 13, 10, 0.5)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {[
                      ...(script.statuses || []).map((st) => ({
                        label: st.label,
                        iconKey: st.iconKey || 'flask',
                        color: st.color || '#73449e',
                        description: st.description,
                      })),
                      ...COMMON_REMINDER_PRESETS.filter(
                        (p) => !(script.statuses || []).some((st) => st.label.toLowerCase() === p.label.toLowerCase())
                      ),
                    ].map((preset) => {
                      const active = (selectedRole.reminders || []).includes(preset.label);
                      const tokenObj: ReminderToken = {
                        id: `preset-${preset.label}`,
                        label: preset.label,
                        iconKey: preset.iconKey,
                        color: preset.color,
                      };
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          title={preset.description || `Toggle "${preset.label}" reminder`}
                          onClick={() => togglePrebuiltReminder(preset)}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.35rem',
                            padding: '0.3rem 0.45rem',
                            borderRadius: '7px',
                            background: active ? `${preset.color}2e` : 'rgba(212, 195, 160, 0.045)',
                            border: `1px solid ${active ? preset.color : `${preset.color}66`}`,
                            textAlign: 'left',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.38rem', minWidth: 0 }}>
                            <ReminderTokenBadge
                              token={tokenObj}
                              variant="circle"
                              size={22}
                              showLabel={false}
                              showTooltip={false}
                            />
                            <span
                              style={{
                                fontSize: '0.74rem',
                                fontWeight: 600,
                                color: '#f2e6cf',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {preset.label}
                            </span>
                          </span>
                          {active && <Check size={12} color="#f5ebd8" style={{ flexShrink: 0 }} />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Tab 2: Custom visual reminder token builder (label + icon + color) */}
                {reminderPickerTab === 'custom' && (() => {
                  const defaultRoleColor = TEAM_RING_COLORS[selectedRole.team]?.rim || '#b88428';
                  const previewToken: ReminderToken = {
                    id: 'editor-rem-preview',
                    label: reminderDraft.trim() || 'Preview',
                    color: reminderUseRoleIcon ? defaultRoleColor : reminderColorDraft,
                    iconKey: reminderUseRoleIcon ? selectedRole.iconKey : reminderIconDraft,
                    roleId: reminderUseRoleIcon ? selectedRole.id : undefined,
                    isCustom: !reminderUseRoleIcon,
                  };
                  return (
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem',
                        padding: '0.55rem',
                        borderRadius: '8px',
                        background: 'rgba(18, 13, 10, 0.55)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                        <div style={{ flexShrink: 0 }}>
                          <ReminderTokenBadge
                            token={previewToken}
                            role={reminderUseRoleIcon ? selectedRole : undefined}
                            variant="circle"
                            size={32}
                            showLabel={false}
                            showTooltip={false}
                          />
                        </div>
                        <div style={{ display: 'flex', gap: '0.35rem', flex: 1 }}>
                          <input
                            className="input"
                            maxLength={32}
                            style={{ fontSize: '0.8rem', padding: '0.36rem 0.6rem' }}
                            placeholder="Custom reminder label (e.g. Cursed, Decoy)…"
                            value={reminderDraft}
                            onChange={(e) => setReminderDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addReminder();
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={addReminder}
                            disabled={!reminderDraft.trim()}
                          >
                            <Plus size={13} /> Add
                          </button>
                        </div>
                      </div>

                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>Icon</span>
                          <button
                            type="button"
                            className={`btn btn-sm ${reminderUseRoleIcon ? 'btn-primary' : ''}`}
                            style={{ fontSize: '0.66rem', padding: '0.14rem 0.42rem' }}
                            onClick={() => setReminderUseRoleIcon((v) => !v)}
                            title="Match this role's own icon and team color"
                          >
                            {reminderUseRoleIcon ? 'Using Role Icon' : 'Use Role Icon'}
                          </button>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.26rem' }}>
                          {REMINDER_ICON_OPTIONS.map((opt) => {
                            const Icon = opt.icon;
                            const active = !reminderUseRoleIcon && reminderIconDraft === opt.key;
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                title={opt.label}
                                onClick={() => {
                                  setReminderUseRoleIcon(false);
                                  setReminderIconDraft(opt.key);
                                }}
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: '6px',
                                  display: 'grid',
                                  placeItems: 'center',
                                  background: active ? `${reminderColorDraft}33` : 'rgba(212, 195, 160, 0.05)',
                                  border: `1.5px solid ${active ? reminderColorDraft : 'var(--border-subtle)'}`,
                                  color: active ? '#f5ebd8' : 'var(--text-secondary)',
                                }}
                              >
                                <Icon size={14} />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {!reminderUseRoleIcon && (
                        <div>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                            Color
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem' }}>
                            {REMINDER_COLOR_OPTIONS.map((swatch) => {
                              const active = reminderColorDraft === swatch.hex;
                              return (
                                <button
                                  key={swatch.hex}
                                  type="button"
                                  title={swatch.name}
                                  onClick={() => setReminderColorDraft(swatch.hex)}
                                  style={{
                                    width: 22,
                                    height: 22,
                                    borderRadius: '999px',
                                    background: swatch.hex,
                                    border: active ? '2.5px solid #f5ebd8' : '1.5px solid rgba(255,248,232,0.28)',
                                    boxShadow: active ? `0 0 0 2px ${swatch.hex}88` : 'none',
                                  }}
                                />
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </>
          ) : (
            <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem 1rem' }}>
              Select or add a role on the left to begin editing.
            </div>
          )}

          {/* Script Jinxes (Role-Pair Interactions) */}
          <div
            style={{
              marginTop: '0.6rem',
              paddingTop: '0.9rem',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="display-title" style={{ margin: 0, fontSize: '0.92rem', color: '#e6cfa3', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                Script Jinxes ({(script.jinxes || []).length})
                <HelpTip
                  label="Script Jinxes"
                  title="Script Jinxes"
                  text="Special ruling notes that clarify edge-case interactions when two specific roles appear together on the same script."
                />
              </h3>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Special rules when two roles share a script
              </span>
            </div>

            {(script.jinxes || []).length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {(script.jinxes || []).map((jx, idx) => {
                  const r1 = script.roles.find((r) => r.id === jx.role1);
                  const r2 = script.roles.find((r) => r.id === jx.role2);
                  return (
                    <div
                      key={`${jx.role1}-${jx.role2}-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.45rem 0.6rem',
                        borderRadius: '7px',
                        background: 'rgba(196, 152, 82, 0.08)',
                        border: '1px solid var(--border-brass)',
                      }}
                    >
                      <div style={{ fontSize: '0.8rem', lineHeight: 1.38 }}>
                        <div style={{ fontWeight: 600, color: '#f2e6cf' }}>
                          {r1?.name || jx.role1} + {r2?.name || jx.role2}
                        </div>
                        <div className="serif-body" style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
                          {jx.reason}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: '0.2rem 0.35rem', color: '#f2b4ab' }}
                        onClick={() => removeJinx(idx)}
                        title="Remove jinx"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
              <select
                className="input"
                style={{ fontSize: '0.78rem', padding: '0.36rem 0.5rem' }}
                value={jinxRole1}
                onChange={(e) => setJinxRole1(e.target.value)}
              >
                <option value="">First role…</option>
                {script.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <select
                className="input"
                style={{ fontSize: '0.78rem', padding: '0.36rem 0.5rem' }}
                value={jinxRole2}
                onChange={(e) => setJinxRole2(e.target.value)}
              >
                <option value="">Second role…</option>
                {script.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input
                className="input"
                style={{ fontSize: '0.8rem', padding: '0.38rem 0.6rem' }}
                placeholder="Jinx interaction rule between these two roles…"
                value={jinxReason}
                onChange={(e) => setJinxReason(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addJinx();
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={addJinx}
                disabled={!jinxRole1 || !jinxRole2 || jinxRole1 === jinxRole2 || !jinxReason.trim()}
              >
                <Plus size={13} /> Add Jinx
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Script Forge */}
        <aside
          className="card"
          style={{
            padding: '0.9rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.7rem',
            height: 'calc(100vh - 210px)',
            minHeight: '520px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Feather size={15} color="#c49852" />
              <h2 className="display-title" style={{ margin: 0, fontSize: '0.98rem' }}>
                Script Forge
              </h2>
              <HelpTip
                label="Script Forge"
                title="Script Forge"
                text="A script-building co-designer that can draft roles, balance night orders, and refine your script. Proposals preview before you click Apply, with one-click Undo."
              />
              <SupporterBadge tier="inner_circle" locked={!isSubscriber} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              {isSubscriber && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ fontSize: '0.7rem' }}
                  onClick={() => openForgeImportModal()}
                  title="Import a script from another platform and build a ParlorSpec script"
                >
                  <Upload size={12} /> Import Script
                </button>
              )}
              {undoSnapshot && (
                <button type="button" className="btn btn-sm" style={{ fontSize: '0.7rem' }} onClick={handleUndoAiApply}>
                  <RotateCcw size={12} /> Undo Apply
                </button>
              )}
            </div>
          </div>

          {!isSubscriber ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                textAlign: 'center',
                gap: '0.85rem',
                padding: '1.25rem 0.9rem',
                borderRadius: '10px',
                background: 'rgba(16, 12, 10, 0.6)',
                border: '1px dashed var(--border-brass)',
              }}
            >
              <div
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: '999px',
                  display: 'grid',
                  placeItems: 'center',
                  background: 'var(--accent-brass-dim)',
                  border: '1px solid var(--border-brass)',
                }}
              >
                <Lock size={20} color="#c49852" />
              </div>
              <div>
                <div className="display-title" style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                  Subscriber Feature
                </div>
                <p className="serif-body" style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.48 }}>
                  Use Script Forge to brainstorm roles, balance night orders, assign engraved icons, and build complete playable scripts.
                </p>
              </div>
              <div
                style={{
                  fontSize: '0.76rem',
                  color: '#e6cfa3',
                  padding: '0.5rem 0.7rem',
                  borderRadius: '7px',
                  background: 'var(--accent-brass-dim)',
                  border: '1px solid var(--border-brass)',
                }}
              >
                Requires a <strong>($4/mo) Patreon membership</strong>.
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  if ((!user || user.isGuest) && onOpenSignIn) {
                    onOpenSignIn('login');
                  } else {
                    onBack();
                  }
                }}
              >
                {user && !user.isGuest ? 'Upgrade on Lobby via Patreon' : 'Sign In'}
              </button>
            </div>
          ) : (
            <>
              {!aiStatus.configured && (
                <div
                  style={{
                    fontSize: '0.74rem',
                    color: '#e6cfa3',
                    padding: '0.5rem 0.65rem',
                    borderRadius: '7px',
                    background: 'var(--accent-brass-dim)',
                    border: '1px solid var(--border-brass)',
                  }}
                >
                  Script Forge is not configured on this server yet.
                </div>
              )}

              {/* Chat Thread */}
              <div
                ref={chatScrollRef}
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                  paddingRight: '0.15rem',
                }}
              >
                {chatTurns.length === 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', paddingTop: '0.2rem' }}>
                    <p className="serif-body" style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      Describe the mood, player count, or mechanics you want, or ask me to expand and balance the draft in your editor.
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      {AI_STARTER_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={aiBusy}
                          onClick={() => void sendChatMessage(prompt)}
                          style={{
                            textAlign: 'left',
                            padding: '0.5rem 0.65rem',
                            borderRadius: '8px',
                            border: '1px solid var(--border-subtle)',
                            background: 'var(--bg-elevated)',
                            color: '#efe5d1',
                            fontSize: '0.76rem',
                            lineHeight: 1.35,
                          }}
                        >
                          “{prompt}”
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  chatTurns.map((turn) => (
                    <div
                      key={turn.id}
                      style={{
                        alignSelf: turn.role === 'user' ? 'flex-end' : 'stretch',
                        maxWidth: turn.role === 'user' ? '88%' : '100%',
                        padding: '0.6rem 0.72rem',
                        borderRadius: '9px',
                        border: `1px solid ${turn.role === 'user' ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                        background: turn.role === 'user' ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                        fontSize: '0.8rem',
                        lineHeight: 1.45,
                        color: '#efe5d1',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      <div>{turn.content}</div>
                      {turn.proposedScript && (
                        <div
                          style={{
                            marginTop: '0.6rem',
                            padding: '0.65rem',
                            borderRadius: '8px',
                            background: 'rgba(16, 12, 10, 0.72)',
                            border: '1px solid var(--border-brass)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.45rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                            <span className="display-title" style={{ fontSize: '0.9rem', fontWeight: 700, color: '#f2e6cf' }}>
                              {turn.proposedScript.name}
                            </span>
                            <span className="badge">{turn.proposedScript.roles.length} roles</span>
                          </div>
                          {turn.proposedScript.description && (
                            <div className="serif-body" style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                              {turn.proposedScript.description}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                            {turn.proposedScript.roles.slice(0, 6).map((r) => (
                              <RoleIcon key={r.id} role={r} diameter={30} />
                            ))}
                          </div>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => applyProposedScript(turn.id, turn.proposedScript!)}
                          >
                            {turn.applied ? (
                              <>
                                <Check size={13} /> Applied (Apply Again)
                              </>
                            ) : (
                              <>Apply to Editor</>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}

                {aiBusy && (
                  <div
                    style={{
                      padding: '0.55rem 0.7rem',
                      borderRadius: '8px',
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.78rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Forging roles…
                  </div>
                )}
              </div>

              {/* Chat Composer */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.55rem' }}>
                {aiStatus.model && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      fontSize: '0.7rem',
                      padding: '0 0.1rem',
                    }}
                  >
                    <span
                      title={aiStatus.model}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.14rem 0.5rem',
                        borderRadius: '999px',
                        background: 'rgba(196, 152, 82, 0.09)',
                        border: '1px solid rgba(196, 152, 82, 0.24)',
                        color: '#cbb58d',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          width: '6px',
                          height: '6px',
                          borderRadius: '999px',
                          background: '#c49852',
                          flexShrink: 0,
                        }}
                      />
                      <span>
                        Powered by{' '}
                        <strong style={{ color: '#e6cfa3', fontWeight: 600 }}>
                          {formatForgeModelLabel(aiStatus.model)}
                        </strong>
                      </span>
                    </span>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendChatMessage();
                  }}
                  style={{ display: 'flex', gap: '0.4rem' }}
                >
                  <textarea
                    className="input"
                    rows={2}
                    placeholder="Ask Script Forge to build or tweak roles…"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendChatMessage();
                      }
                    }}
                    disabled={aiBusy}
                    style={{ flex: 1, fontSize: '0.8rem', resize: 'none' }}
                  />
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={aiBusy || !chatInput.trim()}
                    style={{ alignSelf: 'flex-end', padding: '0.5rem 0.7rem' }}
                    aria-label="Send message to Script Forge"
                  >
                    <Send size={14} />
                  </button>
                </form>

                <div
                  style={{
                    fontSize: '0.7rem',
                    color: 'var(--text-secondary)',
                    padding: '0 0.1rem',
                  }}
                >
                  Proposals preview before applying
                </div>
              </div>
            </>
          )}
        </aside>
      </div>

      {showForgeImportModal && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 70 }}
          onClick={() => {
            if (!forgeImportBusy) setShowForgeImportModal(false);
          }}
        >
          <div
            className="modal-panel"
            style={{
              maxWidth: '580px',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <Feather size={16} color="#c49852" />
                  <h2 className="display-title" style={{ margin: 0, fontSize: '1.22rem', color: '#f2e6cf' }}>
                    Import from Another Platform
                  </h2>
                </div>
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  Upload or paste a script from another platform. Script Forge will attempt to build a ParlorSpec v0.3 compatible script and load it into the editor.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={forgeImportBusy}
                onClick={() => setShowForgeImportModal(false)}
                aria-label="Close import modal"
              >
                <X size={15} />
              </button>
            </div>

            {!isSubscriber ? (
              <div
                style={{
                  padding: '1rem',
                  borderRadius: '8px',
                  background: 'rgba(16, 12, 10, 0.6)',
                  border: '1px dashed var(--border-brass)',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.65rem',
                }}
              >
                <Lock size={20} color="#c49852" />
                <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  Script Forge conversion requires a <strong>($4/mo) Patreon membership</strong>.
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setShowForgeImportModal(false);
                    if ((!user || user.isGuest) && onOpenSignIn) {
                      onOpenSignIn('login');
                    } else {
                      onBack();
                    }
                  }}
                >
                  {user && !user.isGuest ? 'Upgrade on Lobby via Patreon' : 'Sign In'}
                </button>
              </div>
            ) : !aiStatus.configured ? (
              <div
                style={{
                  fontSize: '0.82rem',
                  color: '#e6cfa3',
                  padding: '0.75rem',
                  borderRadius: '8px',
                  background: 'var(--accent-brass-dim)',
                  border: '1px solid var(--border-brass)',
                }}
              >
                Script Forge is not configured on this server yet.
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleForgeImportSubmit(e)}
                style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
              >
                {forgeImportError && (
                  <div
                    style={{
                      padding: '0.6rem 0.75rem',
                      borderRadius: '7px',
                      background: 'var(--accent-wax-dim)',
                      border: '1px solid var(--border-wax)',
                      color: '#f2b8ad',
                      fontSize: '0.8rem',
                      lineHeight: 1.4,
                      whiteSpace: 'pre-wrap',
                    }}
                  >
                    {forgeImportError}
                  </div>
                )}

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    border: '1px dashed var(--border-brass)',
                    borderRadius: '8px',
                    padding: '0.75rem',
                    background: 'var(--accent-brass-dim)',
                    cursor: forgeImportBusy ? 'not-allowed' : 'pointer',
                    fontSize: '0.82rem',
                  }}
                >
                  <Upload size={15} color="#c49852" />
                  <span>
                    {forgeImportFilename
                      ? `Loaded file: ${forgeImportFilename} (click to replace)`
                      : 'Choose a script file (.json, .txt, .yaml, .md)'}
                  </span>
                  <input
                    type="file"
                    accept=".json,.txt,.yaml,.yml,.md,.csv,application/json,text/plain"
                    disabled={forgeImportBusy}
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      void handleForgeImportFileSelect(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>

                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.28rem' }}>
                    Script Content (JSON, role list, or notes)
                  </label>
                  <textarea
                    className="input"
                    rows={8}
                    placeholder="Paste script JSON or a list of roles from another platform..."
                    value={forgeImportSource}
                    onChange={(e) => setForgeImportSource(e.target.value)}
                    disabled={forgeImportBusy}
                    style={{ fontFamily: 'monospace', fontSize: '0.76rem', resize: 'vertical' }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.28rem' }}>
                    Optional Conversion Notes
                  </label>
                  <input
                    className="input"
                    placeholder="e.g. Keep original role names, mark as Intermediate difficulty..."
                    value={forgeImportNotes}
                    onChange={(e) => setForgeImportNotes(e.target.value)}
                    disabled={forgeImportBusy}
                    style={{ fontSize: '0.8rem' }}
                  />
                </div>

                {forgeImportBusy && (() => {
                  const progressPct = Math.max(
                    4,
                    Math.min(95, Math.round(95 * (1 - Math.exp(-forgeImportElapsedSec / 55))))
                  );
                  const stageLabel =
                    forgeImportElapsedSec < 10
                      ? 'Reading source script...'
                      : forgeImportElapsedSec < 35
                        ? 'Mapping roles and abilities...'
                        : forgeImportElapsedSec < 70
                          ? 'Assigning night orders and icons...'
                          : forgeImportElapsedSec < 110
                            ? 'Validating ParlorSpec v0.3 structure...'
                            : 'Almost there, finalizing your script...';
                  const mins = Math.floor(forgeImportElapsedSec / 60);
                  const secs = String(forgeImportElapsedSec % 60).padStart(2, '0');
                  return (
                    <div
                      role="status"
                      aria-live="polite"
                      style={{
                        padding: '0.7rem 0.85rem',
                        borderRadius: '7px',
                        background: 'var(--accent-brass-dim)',
                        border: '1px solid var(--border-brass)',
                        color: '#f2e6cf',
                        fontSize: '0.8rem',
                        lineHeight: 1.45,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                        <Feather size={15} color="#c49852" style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                        <span>
                          <strong>Hold tight!</strong> Converting a full script can take a couple minutes while Script Forge maps every role, night order, and icon.
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label="Script conversion progress"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={progressPct}
                        style={{
                          width: '100%',
                          height: '8px',
                          borderRadius: '999px',
                          background: 'rgba(16, 12, 10, 0.72)',
                          border: '1px solid var(--border-brass)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            width: `${progressPct}%`,
                            height: '100%',
                            borderRadius: '999px',
                            background: 'linear-gradient(90deg, #9a6e2f 0%, #d4aa63 60%, #f0cf8b 100%)',
                            transition: 'width 0.6s ease-out',
                          }}
                        />
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.73rem',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <span>{stageLabel}</span>
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {mins}:{secs}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.15rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={forgeImportBusy}
                    onClick={() => setShowForgeImportModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={forgeImportBusy || !forgeImportSource.trim()}
                  >
                    {forgeImportBusy ? 'Building Script...' : 'Build ParlorSpec Script'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <ConfirmModal config={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};
