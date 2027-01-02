import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Eraser,
  Eye,
  MessageSquare,
  Moon,
  Pencil,
  Plus,
  Send,
  Skull,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CustomNightActionKind,
  CustomNightSchedule,
  CustomNightStep,
  GameSlot,
  Jinx,
  NightAction,
  NoticePromptKind,
  Player,
  PlayerNotice,
  Role,
} from '../types/game';
import { HEARTH_SHADOW_THEMES } from '../utils/hearthShadow';
import { DeadVoteBadge, GravestoneMarker } from './DeadTokenMarkers';
import { EvilTeamIntroPanel } from './EvilTeamIntroPanel';
import { GrimMinimizedPill, GrimPeekButton, useGrimPeek } from './GrimPeekControls';
import { RoleIcon, TEAM_COLORS } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';

type DraftMode = 'info' | 'prompt' | 'grimoire';

function describeNightAction(action: NightAction): string {
  if (action.prompt && action.prompt.trim()) return action.prompt.trim();
  const hasRange = action.minCount != null || action.maxCount != null;
  const rangeLabel = hasRange
    ? action.minCount != null && action.maxCount != null
      ? `${action.minCount}-${action.maxCount}`
      : action.maxCount != null
      ? `up to ${action.maxCount}`
      : `at least ${action.minCount}`
    : null;
  const count = action.count && action.count > 0 ? action.count : 1;
  switch (action.kind) {
    case 'pick_players':
      return rangeLabel ? `Pick ${rangeLabel} players` : `Pick ${count} ${count === 1 ? 'player' : 'players'}`;
    case 'pick_roles':
      return rangeLabel ? `Pick ${rangeLabel} roles` : `Pick ${count} ${count === 1 ? 'role' : 'roles'}`;
    case 'show_number':
      return 'Show a number';
    case 'yes_no':
      return 'Answer Yes or No';
    case 'show_info':
      return rangeLabel
        ? `Show role + ${rangeLabel} players`
        : `Show role + ${count} ${count === 1 ? 'player' : 'players'}`;
    case 'grimoire_peek':
      return 'Show Grimoire Peek';
    default:
      return 'Guided action';
  }
}

function defaultPromptMessage(promptKind: NoticePromptKind, promptCount: number): string {
  if (promptKind === 'pick_players') {
    return `Choose ${promptCount === 1 ? '1 player' : `${promptCount} players`}.`;
  }
  if (promptKind === 'pick_roles') {
    return `Choose ${promptCount === 1 ? '1 role' : `${promptCount} roles`}.`;
  }
  if (promptKind === 'yes_no') {
    return 'Would you like to use your ability tonight?';
  }
  return 'Reply to the Storyteller.';
}

function customScheduleLabel(schedule: CustomNightSchedule): string {
  switch (schedule) {
    case 'tonight':
      return 'Tonight Only';
    case 'first':
      return 'First Night';
    case 'all':
      return 'All Nights';
    default:
      return 'Other Nights';
  }
}

const CUSTOM_STEP_PRESETS: {
  label: string;
  title: string;
  actionKind: CustomNightActionKind;
  actionCount?: number;
  schedule: CustomNightSchedule;
  message: string;
  reminder: string;
}[] = [
  {
    label: 'Role Change',
    title: 'Role Change Notice',
    actionKind: 'show_info',
    schedule: 'tonight',
    message: 'Your role has changed. Check the attached character token.',
    reminder: 'Wake player to confirm their new role and update their seat in the Grimoire.',
  },
  {
    label: 'Alignment Shift',
    title: 'Alignment Changed',
    actionKind: 'show_info',
    schedule: 'tonight',
    message: 'Your alignment has changed. Keep your current role ability.',
    reminder: 'Notify player of their alignment change before Dawn.',
  },
  {
    label: 'Custom Player Pick',
    title: 'Custom Night Choice',
    actionKind: 'pick_players',
    actionCount: 1,
    schedule: 'other',
    message: 'Choose 1 player for tonight.',
    reminder: 'Wait for player selection, then apply any reminder tokens.',
  },
  {
    label: 'Yes / No Question',
    title: 'Storyteller Question',
    actionKind: 'yes_no',
    schedule: 'tonight',
    message: 'Would you like to use this ability tonight?',
    reminder: 'Record the player response before advancing night order.',
  },
];

interface Props {
  open: boolean;
  roles: Role[];
  jinxes?: Jinx[];
  players: Player[];
  bluffs?: string[];
  notices?: PlayerNotice[];
  nightCompletedSteps?: Record<string, string>;
  customNightSteps?: CustomNightStep[];
  dayNumber: number;
  isStoryteller: boolean;
  canSeeGrim?: boolean;
  onClose: () => void;
  onToggleNightStepCompleted?: (roleId: string, night: number, completed: boolean) => void;
  onUpsertCustomNightStep?: (step: CustomNightStep) => void;
  onRemoveCustomNightStep?: (stepId: string) => void;
  onReorderCustomNightStep?: (stepId: string, stepOrder: number) => void;
  onSendNotice?: (payload: {
    targetId: string;
    roleId?: string;
    title: string;
    body: string;
    roleIds: string[];
    playerIds: string[];
    promptKind?: NoticePromptKind;
    promptCount?: number;
  }) => void;
  onSendGrimoireReveal?: (payload: { targetId: string; roleId?: string; title: string; body: string }) => void;
  hearthShadowMode?: boolean;
  activeGameSlot?: GameSlot;
  hearthScriptName?: string;
  shadowScriptName?: string;
  onChangeGameSlot?: (slot: GameSlot) => void;
}

export const NightOrderModal: React.FC<Props> = ({
  open,
  roles,
  jinxes = [],
  players,
  bluffs = [],
  notices = [],
  nightCompletedSteps,
  customNightSteps = [],
  dayNumber,
  isStoryteller,
  canSeeGrim = isStoryteller,
  onClose,
  onToggleNightStepCompleted,
  onUpsertCustomNightStep,
  onRemoveCustomNightStep,
  onReorderCustomNightStep,
  onSendNotice,
  onSendGrimoireReveal,
  hearthShadowMode = false,
  activeGameSlot = 'hearth',
  hearthScriptName,
  shadowScriptName,
  onChangeGameSlot,
}) => {
  const [tab, setTab] = useState<'first' | 'other'>(dayNumber <= 1 ? 'first' : 'other');
  const [inPlayOnly, setInPlayOnly] = useState(true);
  const [stepIdx, setStepIdx] = useState(0);
  const [localCompletedIds, setLocalCompletedIds] = useState<Set<string>>(new Set());
  const [showNightLog, setShowNightLog] = useState(false);

  // Staged draft state for live Player Preview (nothing sends until Send is clicked)
  const [draftMode, setDraftMode] = useState<DraftMode>('info');
  const [targetPlayerId, setTargetPlayerId] = useState('');
  const [cardTitle, setCardTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [pickedRoleIds, setPickedRoleIds] = useState<string[]>([]);
  const [pickedPlayerIds, setPickedPlayerIds] = useState<string[]>([]);
  const [promptKind, setPromptKind] = useState<NoticePromptKind>('pick_players');
  const [promptCount, setPromptCount] = useState<number>(1);
  const [promptBody, setPromptBody] = useState('');
  const [grimBody, setGrimBody] = useState('');
  const [sentFlash, setSentFlash] = useState('');
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingStepId, setEditingStepId] = useState<string>('');
  const [builderTitle, setBuilderTitle] = useState('');
  const [builderSourceRoleId, setBuilderSourceRoleId] = useState('');
  const [builderTargetId, setBuilderTargetId] = useState('');
  const [builderSchedule, setBuilderSchedule] = useState<CustomNightSchedule>('tonight');
  const [builderInsertIndex, setBuilderInsertIndex] = useState<number>(0);
  const [builderActionKind, setBuilderActionKind] = useState<CustomNightActionKind>('show_info');
  const [builderActionCount, setBuilderActionCount] = useState<number>(1);
  const [builderMessage, setBuilderMessage] = useState('');
  const [builderReminder, setBuilderReminder] = useState('');
  const [builderAttachRoleId, setBuilderAttachRoleId] = useState('');
  const [builderAttachPlayerId, setBuilderAttachPlayerId] = useState('');
  const grimPeek = useGrimPeek(open, isStoryteller);

  useEffect(() => {
    if (!open) return;
    setTab(dayNumber <= 1 ? 'first' : 'other');
    setStepIdx(0);
    setSentFlash('');
    setBuilderOpen(false);
    setEditingStepId('');
  }, [open, dayNumber]);

  useEffect(() => {
    if (!open || grimPeek.minimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, grimPeek.minimized, onClose]);

  const inPlayRoleIds = useMemo(() => {
    const set = new Set<string>();
    for (const p of players) {
      if (p.roleId) set.add(p.roleId);
      if (p.perceivedRoleId) set.add(p.perceivedRoleId);
    }
    return set;
  }, [players]);

  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  const customStepMap = useMemo(() => {
    const map = new Map<string, CustomNightStep>();
    for (const cs of customNightSteps) {
      map.set(cs.id, cs);
    }
    return map;
  }, [customNightSteps]);

  const list = useMemo(() => {
    const base = roles
      .filter((r) => (tab === 'first' ? r.firstNight > 0 : r.otherNight > 0))
      .sort((a, b) => (tab === 'first' ? a.firstNight - b.firstNight : a.otherNight - b.otherNight));

    const filteredBase =
      canSeeGrim && inPlayOnly && inPlayRoleIds.size > 0
        ? base.filter((r) => inPlayRoleIds.has(r.id))
        : base;

    if (!canSeeGrim || customNightSteps.length === 0) {
      return filteredBase;
    }

    const matchingCustom: Role[] = customNightSteps
      .filter((cs) => {
        if (cs.schedule === 'all') return true;
        if (cs.schedule === 'first') return tab === 'first';
        if (cs.schedule === 'other') return tab === 'other';
        // "tonight" appears in First Night when dayNumber <= 1, otherwise Other Nights
        return tab === (dayNumber <= 1 ? 'first' : 'other');
      })
      .map((cs) => {
        const src = cs.sourceRoleId ? roleMap.get(cs.sourceRoleId) : undefined;
        const kind = cs.actionKind || 'show_info';
        const action: NightAction | undefined =
          kind === 'pick_players' || kind === 'pick_roles' || kind === 'yes_no'
            ? {
                kind,
                count: cs.actionCount || 1,
                prompt: cs.message || undefined,
              }
            : undefined;
        return {
          id: cs.id,
          name: cs.title,
          team: src?.team || 'citizen',
          ability: cs.reminder || cs.message || 'Custom Storyteller night order step.',
          reminders: src?.reminders || [],
          setup: false,
          iconKey: src?.iconKey || 'sparkles',
          firstNight: cs.order,
          firstNightReminder: cs.reminder || 'Custom Storyteller night step.',
          firstNightAction: action,
          otherNight: cs.order,
          otherNightReminder: cs.reminder || 'Custom Storyteller night step.',
          otherNightAction: action,
        };
      });

    return [...filteredBase, ...matchingCustom].sort((a, b) =>
      tab === 'first' ? a.firstNight - b.firstNight : a.otherNight - b.otherNight
    );
  }, [roles, tab, canSeeGrim, inPlayOnly, inPlayRoleIds, customNightSteps, dayNumber, roleMap]);

  const activeRole = list[Math.min(stepIdx, Math.max(list.length - 1, 0))] || null;
  const activeCustomStep = activeRole ? customStepMap.get(activeRole.id) || null : null;
  const activeAction: NightAction | undefined = activeRole
    ? tab === 'first'
      ? activeRole.firstNightAction
      : activeRole.otherNightAction
    : undefined;

  const activeHolders = useMemo(() => {
    if (!activeRole) return [];
    if (activeCustomStep) {
      if (activeCustomStep.targetPlayerId) {
        const target = players.find((p) => p.id === activeCustomStep.targetPlayerId);
        if (target) return [target];
      }
      if (activeCustomStep.sourceRoleId) {
        return players.filter(
          (p) => p.roleId === activeCustomStep.sourceRoleId || p.perceivedRoleId === activeCustomStep.sourceRoleId
        );
      }
      return [];
    }
    return players.filter((p) => p.roleId === activeRole.id || p.perceivedRoleId === activeRole.id);
  }, [activeRole, activeCustomStep, players]);

  // Auto-select holder and sensible initial draft mode/title when stepping through roles
  useEffect(() => {
    if (activeHolders.length > 0) {
      setTargetPlayerId(activeHolders[0].id);
    } else if (players.length > 0 && !players.some((p) => p.id === targetPlayerId)) {
      setTargetPlayerId(players[0].id);
    }
    if (activeCustomStep) {
      const kind = activeCustomStep.actionKind || 'show_info';
      setCardTitle(activeCustomStep.title);
      if (kind === 'pick_players' || kind === 'pick_roles' || kind === 'yes_no') {
        const count = activeCustomStep.actionCount || 1;
        setDraftMode('prompt');
        setPromptKind(kind);
        setPromptCount(count);
        setPromptBody(activeCustomStep.message?.trim() || defaultPromptMessage(kind, count));
        setMsgBody('');
        setPickedRoleIds([]);
        setPickedPlayerIds([]);
      } else {
        setDraftMode('info');
        setMsgBody(activeCustomStep.message || '');
        setPickedRoleIds(activeCustomStep.attachRoleIds || []);
        setPickedPlayerIds(activeCustomStep.attachPlayerIds || []);
      }
      setGrimBody(`Shown during ${activeCustomStep.title}.`);
      setSentFlash('');
      return;
    }
    if (activeRole) {
      const action = tab === 'first' ? activeRole.firstNightAction : activeRole.otherNightAction;
      if (action?.kind === 'grimoire_peek') {
        setDraftMode('grimoire');
        setCardTitle(`Grimoire Peek · Night ${dayNumber}`);
      } else if (action?.kind === 'pick_players' || action?.kind === 'pick_roles') {
        const count = action.count || 1;
        setDraftMode('prompt');
        setPromptKind(action.kind);
        setPromptCount(count);
        setPromptBody(action.prompt?.trim() || defaultPromptMessage(action.kind, count));
        setCardTitle(`${activeRole.name} · Night ${dayNumber}`);
      } else {
        setDraftMode('info');
        setCardTitle(`${activeRole.name} · Night ${dayNumber}`);
      }
      setGrimBody(`Shown during ${activeRole.name}'s night turn.`);
    } else {
      setDraftMode('info');
      setCardTitle(`Night ${dayNumber}`);
      setGrimBody('');
    }
    setMsgBody('');
    setPickedRoleIds([]);
    setPickedPlayerIds([]);
    setSentFlash('');
  }, [activeRole?.id, activeCustomStep, tab, dayNumber]);

  if (!open) return null;

  if (isStoryteller && grimPeek.minimized) {
    return (
      <GrimMinimizedPill
        title={`Night Sheet · Night ${dayNumber}`}
        subtitle={activeRole ? `${activeRole.name} · Draft preserved` : 'Click to restore'}
        icon={<Moon size={15} />}
        offsetBottomPx={68}
        onRestore={() => grimPeek.setMinimized(false)}
        onClose={onClose}
      />
    );
  }

  const stepKey = (roleId: string) => `${dayNumber}:${roleId}`;
  const isRoleCompleted = (roleId: string) =>
    onToggleNightStepCompleted
      ? Boolean(nightCompletedSteps?.[stepKey(roleId)])
      : localCompletedIds.has(roleId);
  const completedByLabel = (roleId: string) => nightCompletedSteps?.[stepKey(roleId)] || '';
  const completedCount = list.filter((r) => isRoleCompleted(r.id)).length;

  const toggleCompleted = (roleId: string) => {
    const nextDone = !isRoleCompleted(roleId);
    if (onToggleNightStepCompleted) {
      onToggleNightStepCompleted(roleId, dayNumber, nextDone);
    } else {
      setLocalCompletedIds((prev) => {
        const next = new Set(prev);
        if (nextDone) next.add(roleId);
        else next.delete(roleId);
        return next;
      });
    }
  };

  const handleMarkDoneAndNext = () => {
    if (!activeRole) return;
    if (!isRoleCompleted(activeRole.id)) {
      if (onToggleNightStepCompleted) {
        onToggleNightStepCompleted(activeRole.id, dayNumber, true);
      } else {
        setLocalCompletedIds((prev) => new Set(prev).add(activeRole.id));
      }
    }
    if (stepIdx < list.length - 1) {
      setStepIdx(stepIdx + 1);
    }
  };

  const switchMode = (nextMode: DraftMode) => {
    setDraftMode(nextMode);
    setSentFlash('');
    if (nextMode === 'grimoire') {
      if (!cardTitle.trim() || (activeRole && cardTitle === `${activeRole.name} · Night ${dayNumber}`)) {
        setCardTitle(`Grimoire Peek · Night ${dayNumber}`);
      }
      if (!grimBody.trim() && activeRole) {
        setGrimBody(`Shown during ${activeRole.name}'s night turn.`);
      }
    } else {
      if (!cardTitle.trim() || cardTitle === `Grimoire Peek · Night ${dayNumber}`) {
        setCardTitle(activeRole ? `${activeRole.name} · Night ${dayNumber}` : `Night ${dayNumber}`);
      }
      if (nextMode === 'prompt' && !promptBody.trim()) {
        setPromptBody(defaultPromptMessage(promptKind, promptCount));
      }
    }
  };

  const stageQuickInfo = (quickBody: string) => {
    switchMode('info');
    setMsgBody(quickBody);
    setSentFlash('');
  };

  const stagePrompt = (nextKind: NoticePromptKind, nextCount = 1, customPrompt?: string) => {
    setDraftMode('prompt');
    setPromptKind(nextKind);
    setPromptCount(nextCount);
    setPromptBody(customPrompt?.trim() || defaultPromptMessage(nextKind, nextCount));
    if (activeRole && cardTitle === `Grimoire Peek · Night ${dayNumber}`) {
      setCardTitle(`${activeRole.name} · Night ${dayNumber}`);
    }
    setSentFlash('');
  };

  const handleClearDraft = () => {
    setSentFlash('');
    if (draftMode === 'info') {
      setMsgBody('');
      setPickedRoleIds([]);
      setPickedPlayerIds([]);
    } else if (draftMode === 'prompt') {
      setPromptBody(defaultPromptMessage(promptKind, promptCount));
    } else {
      setGrimBody(activeRole ? `Shown during ${activeRole.name}'s night turn.` : '');
    }
  };

  const recipient = players.find((p) => p.id === targetPlayerId) || null;
  const effectiveTitle =
    cardTitle.trim() ||
    (draftMode === 'grimoire'
      ? `Grimoire Peek · Night ${dayNumber}`
      : activeRole
      ? `${activeRole.name} · Night ${dayNumber}`
      : `Night ${dayNumber}`);

  const hasInfoContent =
    msgBody.trim().length > 0 || pickedRoleIds.length > 0 || pickedPlayerIds.length > 0;
  const effectivePromptBody = promptBody.trim() || defaultPromptMessage(promptKind, promptCount);
  const canSendDraft =
    Boolean(targetPlayerId) &&
    (draftMode === 'info'
      ? hasInfoContent && Boolean(onSendNotice)
      : draftMode === 'prompt'
      ? Boolean(onSendNotice)
      : Boolean(onSendGrimoireReveal));

  const handleSendDraft = () => {
    if (!canSendDraft || !targetPlayerId) return;
    const recipientName = recipient?.name || 'player';

    if (draftMode === 'info' && onSendNotice) {
      onSendNotice({
        targetId: targetPlayerId,
        roleId: activeRole?.id,
        title: effectiveTitle,
        body: msgBody.trim(),
        roleIds: pickedRoleIds,
        playerIds: pickedPlayerIds,
      });
      setSentFlash(`Sent night info card to ${recipientName}`);
      setMsgBody('');
      setPickedRoleIds([]);
      setPickedPlayerIds([]);
      return;
    }

    if (draftMode === 'prompt' && onSendNotice) {
      onSendNotice({
        targetId: targetPlayerId,
        roleId: activeRole?.id,
        title: effectiveTitle,
        body: effectivePromptBody,
        roleIds: [],
        playerIds: [],
        promptKind,
        promptCount,
      });
      setSentFlash(`Sent prompt to ${recipientName}`);
      return;
    }

    if (draftMode === 'grimoire' && onSendGrimoireReveal) {
      onSendGrimoireReveal({
        targetId: targetPlayerId,
        roleId: activeRole?.id,
        title: effectiveTitle,
        body: grimBody.trim() || (activeRole ? `Shown during ${activeRole.name}'s night turn.` : ''),
      });
      setSentFlash(`Sent Grimoire Peek to ${recipientName}`);
    }
  };

  const noticesThisNight = notices.filter((n) => n.night === dayNumber);
  const repliesThisNightCount = noticesThisNight.filter((n) => Boolean(n.response)).length;
  const targetNoticesThisNight = noticesThisNight.filter((n) => n.targetId === targetPlayerId);
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const formatResponseSummary = (pr: PlayerNotice): string => {
    if (!pr.response) return '';
    const respPlayers = (pr.response.playerIds || [])
      .map((id) => playerMap.get(id)?.name)
      .filter(Boolean);
    const respRoles = (pr.response.roleIds || [])
      .map((id) => roleMap.get(id)?.name)
      .filter(Boolean);
    return [...respPlayers, ...respRoles, ...(pr.response.choice ? [pr.response.choice] : [])].join(', ');
  };
  const jumpToNoticeConversation = (n: PlayerNotice) => {
    if (n.roleId) {
      const idx = list.findIndex((r) => r.id === n.roleId);
      if (idx >= 0) setStepIdx(idx);
    } else {
      const targetPlayer = playerMap.get(n.targetId);
      if (targetPlayer) {
        const idx = list.findIndex(
          (r) => r.id === targetPlayer.roleId || r.id === targetPlayer.perceivedRoleId
        );
        if (idx >= 0) setStepIdx(idx);
      }
    }
    setTargetPlayerId(n.targetId);
    setShowNightLog(false);
  };
  const seatedPlayers = players.filter((p) => !p.isEmpty);
  const selectableRoles = roles.filter((r) => r.team !== 'myth');
  const sortedBuilderRoles = [...selectableRoles].sort((a, b) => {
    const aWakes = tab === 'first' ? a.firstNight > 0 : a.otherNight > 0;
    const bWakes = tab === 'first' ? b.firstNight > 0 : b.otherNight > 0;
    if (aWakes !== bWakes) return aWakes ? 1 : -1; // Non-waking roles first
    return a.name.localeCompare(b.name);
  });

  const orderForRole = (r: Role): number => (tab === 'first' ? r.firstNight : r.otherNight);

  const computeInsertOrder = (insertIdx: number, excludeId?: string): number => {
    const items = excludeId ? list.filter((item) => item.id !== excludeId) : list;
    if (items.length === 0) return 10;
    if (insertIdx <= 0) return orderForRole(items[0]) - 0.5;
    if (insertIdx >= items.length) return orderForRole(items[items.length - 1]) + 1;
    const prevOrder = orderForRole(items[insertIdx - 1]);
    const nextOrder = orderForRole(items[insertIdx]);
    if (prevOrder === nextOrder) return prevOrder + 0.01;
    return (prevOrder + nextOrder) / 2;
  };

  const openNewCustomBuilder = () => {
    setEditingStepId('');
    setBuilderTitle('Role Change Notice');
    setBuilderSourceRoleId('');
    setBuilderTargetId(seatedPlayers[0]?.id || '');
    setBuilderSchedule('tonight');
    setBuilderInsertIndex(Math.min(stepIdx + 1, list.length));
    setBuilderActionKind('show_info');
    setBuilderActionCount(1);
    setBuilderMessage('Your role has changed. Check the attached character token.');
    setBuilderReminder('Custom Storyteller wake step.');
    setBuilderAttachRoleId('');
    setBuilderAttachPlayerId('');
    setBuilderOpen(true);
    setSentFlash('');
  };

  const openEditCustomBuilder = (cs: CustomNightStep) => {
    const currentIdx = list.findIndex((item) => item.id === cs.id);
    setEditingStepId(cs.id);
    setBuilderTitle(cs.title);
    setBuilderSourceRoleId(cs.sourceRoleId || '');
    setBuilderTargetId(cs.targetPlayerId || seatedPlayers[0]?.id || '');
    setBuilderSchedule(cs.schedule || 'tonight');
    setBuilderInsertIndex(currentIdx >= 0 ? currentIdx : list.length);
    setBuilderActionKind(cs.actionKind || 'show_info');
    setBuilderActionCount(cs.actionCount || 1);
    setBuilderMessage(cs.message || '');
    setBuilderReminder(cs.reminder || '');
    setBuilderAttachRoleId(cs.attachRoleIds?.[0] || '');
    setBuilderAttachPlayerId(cs.attachPlayerIds?.[0] || '');
    setBuilderOpen(true);
    setSentFlash('');
  };

  const handleSaveCustomStep = () => {
    if (!onUpsertCustomNightStep) return;
    const trimmedTitle = builderTitle.trim();
    const srcRole = builderSourceRoleId ? roleMap.get(builderSourceRoleId) : undefined;
    const finalTitle = trimmedTitle || (srcRole ? `${srcRole.name} (Custom)` : 'Custom Night Step');
    const existing = editingStepId ? customStepMap.get(editingStepId) : undefined;
    const existingIdx = existing ? list.findIndex((item) => item.id === existing.id) : -1;
    const nextOrder =
      existing && existingIdx === builderInsertIndex
        ? existing.order
        : computeInsertOrder(builderInsertIndex, editingStepId || undefined);

    const step: CustomNightStep = {
      id: editingStepId || `custom_night_${Date.now()}`,
      title: finalTitle,
      sourceRoleId: builderSourceRoleId || undefined,
      targetPlayerId: builderTargetId || undefined,
      schedule: builderSchedule,
      order: nextOrder,
      reminder: builderReminder.trim() || 'Custom Storyteller wake step.',
      actionKind: builderActionKind,
      actionCount: builderActionKind === 'pick_players' || builderActionKind === 'pick_roles' ? builderActionCount : 1,
      message: builderMessage.trim() || undefined,
      attachRoleIds: builderActionKind === 'show_info' && builderAttachRoleId ? [builderAttachRoleId] : undefined,
      attachPlayerIds: builderActionKind === 'show_info' && builderAttachPlayerId ? [builderAttachPlayerId] : undefined,
    };
    onUpsertCustomNightStep(step);
    if (builderSchedule === 'first' && tab !== 'first') setTab('first');
    if (builderSchedule === 'other' && tab !== 'other') setTab('other');
    setStepIdx(Math.max(0, Math.min(builderInsertIndex, list.length)));
    setBuilderOpen(false);
    setEditingStepId('');
  };

  const handleMoveCustomStep = (cs: CustomNightStep, delta: -1 | 1) => {
    if (!onReorderCustomNightStep) return;
    const idx = list.findIndex((item) => item.id === cs.id);
    if (idx < 0) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const others = list.filter((item) => item.id !== cs.id);
    const nextOrder =
      targetIdx <= 0
        ? orderForRole(others[0]) - 0.5
        : targetIdx >= others.length
        ? orderForRole(others[others.length - 1]) + 1
        : (orderForRole(others[targetIdx - 1]) + orderForRole(others[targetIdx])) / 2;
    onReorderCustomNightStep(cs.id, nextOrder);
    setStepIdx(targetIdx);
  };

  const previewTargetPlayer = builderOpen
    ? players.find((p) => p.id === builderTargetId) || null
    : recipient;
  const previewDraftMode: DraftMode = builderOpen
    ? builderActionKind === 'show_info'
      ? 'info'
      : 'prompt'
    : draftMode;
  const previewEffectiveTitle = builderOpen
    ? builderTitle.trim() || 'Custom Night Step'
    : effectiveTitle;
  const previewMsgBody = builderOpen ? builderMessage : msgBody;
  const previewPromptKind: NoticePromptKind = builderOpen
    ? builderActionKind === 'pick_roles'
      ? 'pick_roles'
      : builderActionKind === 'yes_no'
      ? 'yes_no'
      : 'pick_players'
    : promptKind;
  const previewPromptCount = builderOpen ? builderActionCount : promptCount;
  const previewEffectivePromptBody = builderOpen
    ? builderMessage.trim() || defaultPromptMessage(previewPromptKind, previewPromptCount)
    : effectivePromptBody;
  const previewRoles = (
    builderOpen ? (builderActionKind === 'show_info' && builderAttachRoleId ? [builderAttachRoleId] : []) : pickedRoleIds
  )
    .map((id) => roleMap.get(id))
    .filter(Boolean) as Role[];
  const previewPlayers = (
    builderOpen ? (builderActionKind === 'show_info' && builderAttachPlayerId ? [builderAttachPlayerId] : []) : pickedPlayerIds
  )
    .map((id) => playerMap.get(id))
    .filter(Boolean) as Player[];
  const previewHasInfoContent =
    previewMsgBody.trim().length > 0 || previewRoles.length > 0 || previewPlayers.length > 0;

  return (
    <div className="modal-backdrop" style={grimPeek.backdropStyle} onClick={onClose}>
      <div
        className="modal-panel"
        style={{
          maxWidth: isStoryteller ? '1180px' : '680px',
          width: isStoryteller ? 'min(1180px, 96vw)' : undefined,
          maxHeight: '92vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
          borderColor: hearthShadowMode ? HEARTH_SHADOW_THEMES[activeGameSlot].border : undefined,
          ...grimPeek.panelStyle,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {hearthShadowMode && onChangeGameSlot && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', ...grimPeek.contentStyle }}>
            {([
              { slot: 'hearth' as GameSlot, name: hearthScriptName || 'Hearth' },
              { slot: 'shadow' as GameSlot, name: shadowScriptName || 'Shadow' },
            ]).map(({ slot, name }) => {
              const theme = HEARTH_SHADOW_THEMES[slot];
              const isSelected = activeGameSlot === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => {
                    onChangeGameSlot(slot);
                    setStepIdx(0);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    padding: '0.44rem 0.65rem',
                    borderRadius: '8px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: isSelected ? theme.bgStrong : 'rgba(18, 14, 12, 0.72)',
                    border: `1px solid ${isSelected ? theme.accent : 'var(--border-subtle)'}`,
                    color: isSelected ? theme.bright : 'var(--text-secondary)',
                  }}
                >
                  {slot === 'hearth' ? <Sun size={13} /> : <Moon size={13} />}
                  <span>{theme.label}: {name}</span>
                </button>
              );
            })}
          </div>
        )}
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', ...grimPeek.contentStyle }}>
            <Moon size={18} color="#c49852" />
            <div>
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.3rem', color: '#f2e6cf' }}>
                {isStoryteller ? `Guided Night Sheet · Night ${dayNumber}` : 'Night Order'}
              </h2>
              {isStoryteller && list.length > 0 && (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  Step {Math.min(stepIdx + 1, list.length)} of {list.length} · {completedCount} completed (synced across STs)
                </div>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {isStoryteller && (
              <GrimPeekButton
                peeking={grimPeek.peeking}
                onPeekChange={grimPeek.setPeeking}
                onMinimize={() => grimPeek.setMinimized(true)}
              />
            )}
            <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap', ...grimPeek.contentStyle }}>
            {isStoryteller && onUpsertCustomNightStep && (
              <button
                type="button"
                className={`btn btn-sm ${builderOpen ? 'btn-primary' : ''}`}
                onClick={() => (builderOpen ? setBuilderOpen(false) : openNewCustomBuilder())}
                data-testid="add-custom-night-step-btn"
                title="Add a custom wake step for a non-waking role, role change, or bespoke night info"
              >
                <Plus size={13} /> Custom Step
              </button>
            )}
            {isStoryteller && (
              <button
                type="button"
                className={`btn btn-sm ${showNightLog ? 'btn-primary' : ''}`}
                onClick={() => setShowNightLog((v) => !v)}
                data-testid="night-log-toggle"
                title="View all night cards sent and player replies across all Storytellers"
              >
                <MessageSquare size={13} /> Night Log ({noticesThisNight.length}
                {repliesThisNightCount > 0 ? ` · ${repliesThisNightCount} replied` : ''})
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm ${tab === 'first' ? 'btn-primary' : ''}`}
              onClick={() => {
                setTab('first');
                setStepIdx(0);
              }}
            >
              First Night
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'other' ? 'btn-primary' : ''}`}
              onClick={() => {
                setTab('other');
                setStepIdx(0);
              }}
            >
              Other Nights
            </button>
            {canSeeGrim && inPlayRoleIds.size > 0 && (
              <button
                type="button"
                className={`btn btn-sm ${inPlayOnly ? 'btn-primary' : ''}`}
                onClick={() => {
                  setInPlayOnly((v) => !v);
                  setStepIdx(0);
                }}
                title="Show only roles currently dealt to players, or all script roles"
              >
                {inPlayOnly ? 'In Play Only' : 'All Script Roles'}
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
              <X size={16} />
            </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', ...grimPeek.contentStyle }}>
        {isStoryteller && tab === 'first' && (
          <EvilTeamIntroPanel
            players={players}
            roles={roles}
            bluffs={bluffs}
            notices={notices}
            onSendNotice={onSendNotice}
          />
        )}
        {list.length === 0 && !(isStoryteller && builderOpen) ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.86rem', padding: '1rem 0', display: 'flex', flexDirection: 'column', gap: '0.65rem', alignItems: 'flex-start' }}>
            <span>No roles wake up on this night{inPlayOnly && isStoryteller ? ' among roles currently in play' : ''}.</span>
            {isStoryteller && onUpsertCustomNightStep && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={openNewCustomBuilder}
              >
                <Plus size={13} /> Add Custom Night Step
              </button>
            )}
          </div>
        ) : !isStoryteller ? (
          /* Read-only Night Order reference for Players & Spectators (Grim-approved spectators see holders & Dead status) */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
            {list.map((r) => {
              const holders = canSeeGrim
                ? players.filter((p) => p.roleId === r.id || p.perceivedRoleId === r.id)
                : [];
              const allHoldersDead = holders.length > 0 && holders.every((h) => h.isDead);
              return (
              <div
                key={r.id}
                style={{
                  display: 'flex',
                  gap: '0.75rem',
                  alignItems: 'center',
                  padding: '0.65rem 0.75rem',
                  borderRadius: '8px',
                  background: 'var(--bg-elevated)',
                  border: `1px solid ${
                    canSeeGrim && holders.length > 0
                      ? allHoldersDead
                        ? 'rgba(186, 76, 72, 0.35)'
                        : 'var(--border-brass)'
                      : 'var(--border-subtle)'
                  }`,
                  opacity: canSeeGrim && (allHoldersDead || (!inPlayOnly && inPlayRoleIds.size > 0 && holders.length === 0)) ? 0.65 : 1,
                }}
              >
                <span className="badge" style={{ minWidth: '2rem', justifyContent: 'center' }}>
                  {tab === 'first' ? r.firstNight : r.otherNight}
                </span>
                <RoleTooltip role={r} showStorytellerMeta={canSeeGrim}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', cursor: 'help', filter: allHoldersDead ? 'grayscale(0.7)' : undefined }}>
                    <RoleIcon role={r} size={20} />
                  </span>
                </RoleTooltip>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <RoleTooltip role={r} showStorytellerMeta={canSeeGrim}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: '0.9rem',
                          cursor: 'help',
                          textDecoration: allHoldersDead ? 'line-through' : undefined,
                          color: allHoldersDead ? 'var(--text-muted)' : undefined,
                        }}
                      >
                        {r.name}
                      </div>
                    </RoleTooltip>
                    {canSeeGrim && holders.length > 0 && (
                      <span
                        className="badge"
                        style={{
                          fontSize: '0.64rem',
                          padding: '0.06rem 0.4rem',
                          color: allHoldersDead ? '#f2b4ab' : '#f3d89c',
                          background: allHoldersDead ? 'rgba(153, 38, 38, 0.25)' : 'var(--accent-brass-dim)',
                          borderColor: allHoldersDead ? 'rgba(196, 74, 69, 0.5)' : 'var(--border-brass)',
                        }}
                      >
                        {allHoldersDead && <Skull size={10} />}
                        {holders.map((h) => (h.isDead ? `${h.name} (Dead)` : h.name)).join(', ')}
                      </span>
                    )}
                    {canSeeGrim && !inPlayOnly && inPlayRoleIds.size > 0 && holders.length === 0 && (
                      <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>Not in play</span>
                    )}
                  </div>
                  <div className="serif-body" style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                    {tab === 'first' ? r.firstNightReminder : r.otherNightReminder}
                  </div>
                  {jinxes
                    .filter((j) => j.role1 === r.id || j.role2 === r.id)
                    .map((j, idx) => {
                      const otherId = j.role1 === r.id ? j.role2 : j.role1;
                      const other = roleMap.get(otherId);
                      return (
                        <div
                          key={`${j.role1}-${j.role2}-${idx}`}
                          style={{
                            marginTop: '0.35rem',
                            padding: '0.3rem 0.5rem',
                            borderRadius: '6px',
                            background: 'rgba(196, 152, 82, 0.12)',
                            border: '1px solid var(--border-brass)',
                            fontSize: '0.76rem',
                            color: '#efe0c2',
                          }}
                        >
                          <strong>Jinx ({other?.name || otherId}):</strong> {j.reason}
                        </div>
                      );
                    })}
                </div>
              </div>
              );
            })}
          </div>
        ) : (
          /* Storyteller 3-Column Guided Night Sheet: [Steps] | [Composer] | [Live Player Preview] */
          <div className="wt-night-sheet-grid">
            {/* Column 1: Clickable Night Order Checklist */}
            <div className="wt-night-step-rail">
              {list.map((r, i) => {
                const cs = customStepMap.get(r.id);
                const isActive = !builderOpen && i === Math.min(stepIdx, list.length - 1);
                const done = isRoleCompleted(r.id);
                const doneBy = completedByLabel(r.id);
                const holders = cs
                  ? cs.targetPlayerId
                    ? players.filter((p) => p.id === cs.targetPlayerId)
                    : cs.sourceRoleId
                    ? players.filter((p) => p.roleId === cs.sourceRoleId || p.perceivedRoleId === cs.sourceRoleId)
                    : []
                  : players.filter((p) => p.roleId === r.id || p.perceivedRoleId === r.id);
                const allHoldersDead = holders.length > 0 && holders.every((h) => h.isDead);
                const holderIds = new Set(holders.map((h) => h.id));
                const stepNotices = noticesThisNight.filter(
                  (n) => n.roleId === r.id || holderIds.has(n.targetId)
                );
                const hasReply = stepNotices.some((n) => Boolean(n.response));
                const hasWaitingPrompt = stepNotices.some((n) => n.kind === 'prompt' && !n.response);
                const hasSent = stepNotices.length > 0;
                return (
                  <div
                    key={r.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setBuilderOpen(false);
                      setStepIdx(i);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setBuilderOpen(false);
                        setStepIdx(i);
                      }
                    }}
                    title={done && doneBy ? `Completed by ${doneBy}` : allHoldersDead ? 'Holder is dead' : undefined}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      padding: '0.45rem 0.55rem',
                      borderRadius: '7px',
                      textAlign: 'left',
                      background: isActive ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                      border: `1px solid ${
                        isActive
                          ? 'var(--border-brass)'
                          : hasReply
                          ? 'rgba(126, 200, 126, 0.55)'
                          : allHoldersDead
                          ? 'rgba(186, 76, 72, 0.32)'
                          : 'var(--border-subtle)'
                      }`,
                      opacity: (done || allHoldersDead) && !isActive ? 0.66 : 1,
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: '999px',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        background: done ? '#4d7344' : allHoldersDead ? 'rgba(153, 38, 38, 0.32)' : 'rgba(212, 195, 160, 0.12)',
                        color: done ? '#f5efe2' : allHoldersDead ? '#f2b4ab' : '#b9aa92',
                        flexShrink: 0,
                      }}
                    >
                      {done ? <Check size={11} /> : allHoldersDead ? <Skull size={10} /> : i + 1}
                    </span>
                    <RoleTooltip role={r} showStorytellerMeta>
                      <span style={{ display: 'inline-flex', alignItems: 'center', filter: allHoldersDead ? 'grayscale(0.75)' : undefined }}>
                        <RoleIcon role={r} diameter={28} />
                      </span>
                    </RoleTooltip>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        <span
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            color: allHoldersDead ? 'var(--text-muted)' : '#efe5d1',
                            textDecoration: allHoldersDead ? 'line-through' : undefined,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {r.name}
                        </span>
                        {cs && (
                          <span
                            style={{
                              fontSize: '0.56rem',
                              fontWeight: 700,
                              padding: '0.03rem 0.28rem',
                              borderRadius: '999px',
                              background: 'rgba(196, 152, 82, 0.22)',
                              border: '1px solid var(--border-brass)',
                              color: '#f3d89c',
                              flexShrink: 0,
                            }}
                          >
                            Custom
                          </span>
                        )}
                        {allHoldersDead && (
                          <span
                            style={{
                              fontSize: '0.56rem',
                              fontWeight: 700,
                              padding: '0.03rem 0.28rem',
                              borderRadius: '999px',
                              background: 'rgba(153, 38, 38, 0.3)',
                              border: '1px solid rgba(196, 74, 69, 0.5)',
                              color: '#f2b4ab',
                              flexShrink: 0,
                            }}
                          >
                            Dead
                          </span>
                        )}
                        {hasReply ? (
                          <span
                            style={{
                              fontSize: '0.58rem',
                              fontWeight: 700,
                              padding: '0.04rem 0.3rem',
                              borderRadius: '999px',
                              background: 'rgba(104, 168, 104, 0.28)',
                              border: '1px solid rgba(126, 200, 126, 0.55)',
                              color: '#b8f0b8',
                              flexShrink: 0,
                            }}
                          >
                            Replied
                          </span>
                        ) : hasWaitingPrompt ? (
                          <span
                            style={{
                              fontSize: '0.58rem',
                              fontWeight: 700,
                              padding: '0.04rem 0.3rem',
                              borderRadius: '999px',
                              background: 'rgba(196, 152, 82, 0.2)',
                              border: '1px solid rgba(196, 152, 82, 0.45)',
                              color: '#f3d89c',
                              flexShrink: 0,
                            }}
                          >
                            Waiting
                          </span>
                        ) : hasSent ? (
                          <span
                            style={{
                              fontSize: '0.58rem',
                              fontWeight: 600,
                              padding: '0.04rem 0.3rem',
                              borderRadius: '999px',
                              background: 'rgba(212, 195, 160, 0.14)',
                              color: '#d8ccb5',
                              flexShrink: 0,
                            }}
                          >
                            Sent
                          </span>
                        ) : null}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {holders.length > 0
                          ? holders
                              .map((h) => {
                                const disguised = !cs && h.perceivedRoleId === r.id && h.roleId !== r.id;
                                const trueRole = disguised && h.roleId ? roleMap.get(h.roleId)?.name : '';
                                const base = disguised && trueRole ? `${h.name} (${trueRole})` : h.name;
                                return h.isDead ? `${base} [Dead]` : base;
                              })
                              .join(', ')
                          : cs
                          ? customScheduleLabel(cs.schedule)
                          : 'Not in play'}
                      </div>
                    </div>
                    {cs && onReorderCustomNightStep && (
                      <div
                        style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', flexShrink: 0 }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={i === 0}
                          onClick={() => handleMoveCustomStep(cs, -1)}
                          title="Move custom step up"
                          style={{
                            padding: '0.1rem 0.22rem',
                            borderRadius: '4px',
                            border: '1px solid var(--border-subtle)',
                            background: 'rgba(16, 12, 10, 0.7)',
                            color: '#e6cfa3',
                            opacity: i === 0 ? 0.3 : 1,
                            cursor: i === 0 ? 'default' : 'pointer',
                            lineHeight: 1,
                          }}
                        >
                          <ArrowUp size={10} />
                        </button>
                        <button
                          type="button"
                          disabled={i === list.length - 1}
                          onClick={() => handleMoveCustomStep(cs, 1)}
                          title="Move custom step down"
                          style={{
                            padding: '0.1rem 0.22rem',
                            borderRadius: '4px',
                            border: '1px solid var(--border-subtle)',
                            background: 'rgba(16, 12, 10, 0.7)',
                            color: '#e6cfa3',
                            opacity: i === list.length - 1 ? 0.3 : 1,
                            cursor: i === list.length - 1 ? 'default' : 'pointer',
                            lineHeight: 1,
                          }}
                        >
                          <ArrowDown size={10} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {onUpsertCustomNightStep && (
                <button
                  type="button"
                  onClick={openNewCustomBuilder}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    marginTop: '0.25rem',
                    padding: '0.5rem 0.6rem',
                    borderRadius: '7px',
                    border: '1px dashed var(--border-brass)',
                    background: builderOpen ? 'var(--accent-brass-dim)' : 'rgba(196, 152, 82, 0.06)',
                    color: '#e6cfa3',
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={13} /> Add Custom Night Step
                </button>
              )}
            </div>

            {/* Column 2: Custom Step Builder OR Active Role Guidance + Staged Composer */}
            {builderOpen ? (
              <div
                style={{
                  padding: '0.95rem',
                  borderRadius: '10px',
                  background: 'rgba(16, 12, 10, 0.72)',
                  border: '1px solid var(--border-brass)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div>
                    <div className="display-title" style={{ fontSize: '1.08rem', fontWeight: 700, color: '#f2e6cf' }}>
                      {editingStepId ? 'Edit Custom Night Step' : 'Build Custom Night Step'}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      Add a wake step for a non-waking role, role change, or custom night prompt.
                    </div>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => setBuilderOpen(false)}>
                    Cancel
                  </button>
                </div>

                {/* Quick Presets */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Quick Presets
                  </span>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {CUSTOM_STEP_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: '0.72rem', padding: '0.24rem 0.55rem' }}
                        onClick={() => {
                          setBuilderTitle(preset.title);
                          setBuilderActionKind(preset.actionKind);
                          setBuilderActionCount(preset.actionCount || 1);
                          setBuilderSchedule(preset.schedule);
                          setBuilderMessage(preset.message);
                          setBuilderReminder(preset.reminder);
                        }}
                      >
                        <Sparkles size={11} /> {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Role & Title */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                    Tie to Script Role (optional)
                    <select
                      className="input"
                      value={builderSourceRoleId}
                      onChange={(e) => {
                        const rid = e.target.value;
                        setBuilderSourceRoleId(rid);
                        const chosen = roleMap.get(rid);
                        if (chosen) {
                          const holder = players.find((p) => p.roleId === rid || p.perceivedRoleId === rid);
                          if (holder) setBuilderTargetId(holder.id);
                          if (!builderTitle.trim() || builderTitle === 'Role Change Notice') {
                            setBuilderTitle(`${chosen.name} (Custom)`);
                          }
                        }
                      }}
                    >
                      <option value="">None (Standalone Custom Step)</option>
                      {sortedBuilderRoles.map((r) => {
                        const wakes = tab === 'first' ? r.firstNight > 0 : r.otherNight > 0;
                        return (
                          <option key={r.id} value={r.id}>
                            {r.name}{!wakes ? ' (No night wake)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                    Step Title
                    <input
                      type="text"
                      className="input"
                      value={builderTitle}
                      maxLength={64}
                      placeholder="e.g. Role Change, Alignment Shift, Relic Choice"
                      onChange={(e) => setBuilderTitle(e.target.value)}
                    />
                  </label>
                </div>

                {/* Target & Schedule */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                    Target Player
                    <select
                      className="input"
                      value={builderTargetId}
                      onChange={(e) => setBuilderTargetId(e.target.value)}
                    >
                      <option value="">Choose when waking</option>
                      {seatedPlayers.map((p) => {
                        const roleName = p.roleId ? roleMap.get(p.roleId)?.name : '';
                        return (
                          <option key={p.id} value={p.id}>
                            {p.seat + 1}. {p.name}{roleName ? ` (${roleName})` : ''}{p.isDead ? ' [Dead]' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                    Schedule
                    <select
                      className="input"
                      value={builderSchedule}
                      onChange={(e) => setBuilderSchedule(e.target.value as CustomNightSchedule)}
                    >
                      <option value="tonight">Tonight Only (auto-clears at Dawn)</option>
                      <option value="other">Every Other Night</option>
                      <option value="first">First Night Only</option>
                      <option value="all">First Night + Other Nights</option>
                    </select>
                  </label>
                </div>

                {/* Position */}
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  Insert Position in Night Order
                  <select
                    className="input"
                    value={builderInsertIndex}
                    onChange={(e) => setBuilderInsertIndex(Number(e.target.value))}
                  >
                    <option value={0}>At top of Night Order (Step 1)</option>
                    {list.map((item, idx) => (
                      <option key={item.id} value={idx + 1}>
                        After #{idx + 1} {item.name}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Action Type */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Night Action Type</span>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {([
                      { id: 'show_info', label: 'Show Info' },
                      { id: 'pick_players', label: 'Pick Players' },
                      { id: 'pick_roles', label: 'Pick Roles' },
                      { id: 'yes_no', label: 'Yes / No' },
                    ] as const).map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        className={`btn btn-sm ${builderActionKind === k.id ? 'btn-primary' : ''}`}
                        onClick={() => setBuilderActionKind(k.id)}
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>
                </div>

                {builderActionKind === 'show_info' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.6rem' }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      Attach Role Token (optional)
                      <select
                        className="input"
                        value={builderAttachRoleId}
                        onChange={(e) => setBuilderAttachRoleId(e.target.value)}
                      >
                        <option value="">No role token</option>
                        {selectableRoles.map((r) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      Attach Player Badge (optional)
                      <select
                        className="input"
                        value={builderAttachPlayerId}
                        onChange={(e) => setBuilderAttachPlayerId(e.target.value)}
                      >
                        <option value="">No player badge</option>
                        {seatedPlayers.map((p) => (
                          <option key={p.id} value={p.id}>{p.seat + 1}. {p.name}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : (builderActionKind === 'pick_players' || builderActionKind === 'pick_roles') ? (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)', maxWidth: 200 }}>
                    Number of Selections
                    <select
                      className="input"
                      value={builderActionCount}
                      onChange={(e) => setBuilderActionCount(Number(e.target.value))}
                    >
                      <option value={1}>1 selection</option>
                      <option value={2}>2 selections</option>
                      <option value={3}>3 selections</option>
                    </select>
                  </label>
                ) : null}

                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  Player Message / Prompt Text
                  <textarea
                    className="input"
                    rows={2}
                    maxLength={600}
                    value={builderMessage}
                    placeholder="What the player will see on their night card..."
                    onChange={(e) => setBuilderMessage(e.target.value)}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  Storyteller Reminder Note (ST &amp; Co-Hosts only)
                  <input
                    type="text"
                    className="input"
                    maxLength={400}
                    value={builderReminder}
                    placeholder="Internal reminder for Storytellers..."
                    onChange={(e) => setBuilderReminder(e.target.value)}
                  />
                </label>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.45rem', paddingTop: '0.25rem', borderTop: '1px solid var(--border-subtle)' }}>
                  <button type="button" className="btn btn-sm" onClick={() => setBuilderOpen(false)}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveCustomStep}>
                    <Check size={13} /> {editingStepId ? 'Save Changes' : 'Add to Night Order'}
                  </button>
                </div>
              </div>
            ) : activeRole && (
              <div
                style={{
                  padding: '0.95rem',
                  borderRadius: '10px',
                  background: 'rgba(16, 12, 10, 0.72)',
                  border: '1px solid var(--border-brass)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.8rem',
                }}
              >
                {/* Step header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                    <RoleTooltip role={activeRole} showStorytellerMeta>
                      <span style={{ display: 'inline-flex', cursor: 'help', flexShrink: 0 }}>
                        <RoleIcon role={activeRole} diameter={50} showName />
                      </span>
                    </RoleTooltip>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <div className="display-title" style={{ fontSize: '1.12rem', fontWeight: 700, color: '#f2e6cf' }}>
                          {activeRole.name}
                        </div>
                        {activeCustomStep && (
                          <span
                            className="badge"
                            style={{
                              fontSize: '0.64rem',
                              color: '#f3d89c',
                              background: 'rgba(196, 152, 82, 0.2)',
                              borderColor: 'var(--border-brass)',
                            }}
                          >
                            Custom · {customScheduleLabel(activeCustomStep.schedule)}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                        {activeHolders.length > 0 ? (
                          activeHolders.map((h) => {
                            const isDisguisedHolder = h.perceivedRoleId === activeRole.id && h.roleId !== activeRole.id;
                            const trueRoleName = isDisguisedHolder && h.roleId ? roleMap.get(h.roleId)?.name : '';
                            return (
                              <span
                                key={h.id}
                                className="badge"
                                style={{
                                  color: h.isDead ? '#f2b4ab' : '#e6cfa3',
                                  background: h.isDead ? 'var(--accent-wax-dim)' : 'var(--accent-brass-dim)',
                                  borderColor: h.isDead ? 'var(--border-wax)' : 'var(--border-brass)',
                                }}
                              >
                                {h.name}
                                {isDisguisedHolder && trueRoleName ? ` (Actually ${trueRoleName})` : ''}
                                {h.isDead ? ' (Dead)' : ''}
                                {h.reminders && h.reminders.length > 0
                                  ? ` · ${h.reminders.map((rem) => rem.label).join(', ')}`
                                  : ''}
                              </span>
                            );
                          })
                        ) : (
                          <span className="badge">Not currently assigned</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0, flexWrap: 'wrap' }}>
                    {activeCustomStep && onUpsertCustomNightStep && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => openEditCustomBuilder(activeCustomStep)}
                        title="Edit custom night step"
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                    {activeCustomStep && onRemoveCustomNightStep && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: '#f2b4ab', borderColor: 'rgba(196, 74, 69, 0.45)' }}
                        onClick={() => {
                          onRemoveCustomNightStep(activeCustomStep.id);
                          setStepIdx((i) => Math.max(0, Math.min(i, list.length - 2)));
                        }}
                        title="Remove custom night step"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={stepIdx === 0}
                      onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                      title="Previous step"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => toggleCompleted(activeRole.id)}
                      title={
                        isRoleCompleted(activeRole.id) && completedByLabel(activeRole.id)
                          ? `Completed by ${completedByLabel(activeRole.id)}`
                          : 'Toggle step checkmark (synced across all Storytellers)'
                      }
                    >
                      <BookOpen size={13} /> {isRoleCompleted(activeRole.id) ? 'Uncheck' : 'Check'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleMarkDoneAndNext}
                    >
                      <Check size={13} /> {stepIdx < list.length - 1 ? 'Done & Next' : 'Mark Done'}
                      {stepIdx < list.length - 1 && <ChevronRight size={14} />}
                    </button>
                  </div>
                </div>

                {/* Active Jinxes for this night-order role */}
                {(() => {
                  const roleJinxes = jinxes.filter(
                    (j) => j.role1 === activeRole.id || j.role2 === activeRole.id
                  );
                  if (roleJinxes.length === 0) return null;
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      {roleJinxes.map((j, idx) => {
                        const otherId = j.role1 === activeRole.id ? j.role2 : j.role1;
                        const other = roleMap.get(otherId);
                        const bothInPlay = inPlayRoleIds.has(j.role1) && inPlayRoleIds.has(j.role2);
                        return (
                          <div
                            key={`${j.role1}-${j.role2}-${idx}`}
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderRadius: '7px',
                              background: bothInPlay
                                ? 'rgba(196, 152, 82, 0.16)'
                                : 'rgba(196, 152, 82, 0.08)',
                              border: '1px solid var(--border-brass)',
                              fontSize: '0.78rem',
                              color: '#f2e6cf',
                            }}
                          >
                            <strong>
                              Jinx with {other?.name || otherId}
                              {bothInPlay ? ' (Both In Play)' : ''}:
                            </strong>{' '}
                            <span className="serif-body" style={{ color: '#e6cfa3' }}>
                              {j.reason}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Storyteller Reminder Prompt */}
                <div
                  className="serif-body"
                  style={{
                    padding: '0.6rem 0.78rem',
                    borderRadius: '7px',
                    background: 'rgba(212, 195, 160, 0.06)',
                    borderLeft: '3px solid #c49852',
                    fontSize: '0.96rem',
                    lineHeight: 1.45,
                    color: '#efe5d1',
                  }}
                >
                  {tab === 'first' ? activeRole.firstNightReminder : activeRole.otherNightReminder}
                </div>

                {/* Guided Night Action Bar (stages into preview instead of sending immediately) */}
                {activeAction && players.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                      padding: '0.55rem 0.7rem',
                      borderRadius: '8px',
                      background: 'rgba(196, 152, 82, 0.1)',
                      border: '1px solid var(--border-brass)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.32rem', fontSize: '0.76rem', fontWeight: 700, color: '#f2e6cf' }}>
                        <Sparkles size={13} color="#c49852" />
                        {describeNightAction(activeAction)}
                      </span>
                      {(activeAction.kind === 'pick_players' || activeAction.kind === 'show_info') && (
                        <span
                          className="badge"
                          style={{
                            fontSize: '0.66rem',
                            color: pickedPlayerIds.length === (activeAction.count || 1) ? '#a5c79b' : '#e6cfa3',
                            borderColor: 'var(--border-brass)',
                          }}
                        >
                          {pickedPlayerIds.length} / {activeAction.count || 1} players selected
                        </span>
                      )}
                      {activeAction.kind === 'pick_roles' && (
                        <span
                          className="badge"
                          style={{
                            fontSize: '0.66rem',
                            color: pickedRoleIds.length === (activeAction.count || 1) ? '#a5c79b' : '#e6cfa3',
                            borderColor: 'var(--border-brass)',
                          }}
                        >
                          {pickedRoleIds.length} / {activeAction.count || 1} roles selected
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      {activeAction.kind === 'pick_players' && (
                        <button
                          type="button"
                          className={`btn btn-sm ${draftMode === 'prompt' && promptKind === 'pick_players' ? 'btn-primary' : ''}`}
                          disabled={!targetPlayerId}
                          onClick={() =>
                            stagePrompt(
                              'pick_players',
                              activeAction.count || 1,
                              activeAction.prompt
                            )
                          }
                        >
                          <MessageSquare size={13} /> Stage Prompt: Pick {activeAction.count || 1}{' '}
                          {(activeAction.count || 1) === 1 ? 'Player' : 'Players'}
                        </button>
                      )}

                      {activeAction.kind === 'pick_roles' && (
                        <button
                          type="button"
                          className={`btn btn-sm ${draftMode === 'prompt' && promptKind === 'pick_roles' ? 'btn-primary' : ''}`}
                          disabled={!targetPlayerId}
                          onClick={() =>
                            stagePrompt(
                              'pick_roles',
                              activeAction.count || 1,
                              activeAction.prompt
                            )
                          }
                        >
                          <MessageSquare size={13} /> Stage Prompt: Pick {activeAction.count || 1}{' '}
                          {(activeAction.count || 1) === 1 ? 'Role' : 'Roles'}
                        </button>
                      )}

                      {(activeAction.kind === 'yes_no' || activeAction.reply === 'yes_no') && (
                        <>
                          <button
                            type="button"
                            className={`btn btn-sm ${draftMode === 'info' && msgBody === 'Yes' ? 'btn-primary' : ''}`}
                            disabled={!targetPlayerId}
                            onClick={() => stageQuickInfo('Yes')}
                          >
                            Stage "Yes"
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${draftMode === 'info' && msgBody === 'No' ? 'btn-primary' : ''}`}
                            disabled={!targetPlayerId}
                            onClick={() => stageQuickInfo('No')}
                          >
                            Stage "No"
                          </button>
                        </>
                      )}

                      {(activeAction.kind === 'show_number' || activeAction.reply === 'number') && (
                        <>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginRight: '0.1rem' }}>
                            Stage number:
                          </span>
                          {[0, 1, 2, 3, 4, 5].map((num) => (
                            <button
                              key={num}
                              type="button"
                              className={`btn btn-sm ${draftMode === 'info' && msgBody === String(num) ? 'btn-primary' : ''}`}
                              style={{ minWidth: '1.9rem', justifyContent: 'center' }}
                              disabled={!targetPlayerId}
                              onClick={() => stageQuickInfo(String(num))}
                            >
                              {num}
                            </button>
                          ))}
                        </>
                      )}

                      {activeAction.kind === 'grimoire_peek' && (
                        <button
                          type="button"
                          className={`btn btn-sm ${draftMode === 'grimoire' ? 'btn-primary' : ''}`}
                          disabled={!targetPlayerId}
                          onClick={() => switchMode('grimoire')}
                        >
                          <Eye size={13} /> Preview Grimoire Peek
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Card Mode Switcher + Recipient Selector */}
                {players.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.7rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${draftMode === 'info' ? 'btn-primary' : ''}`}
                          onClick={() => switchMode('info')}
                        >
                          <Moon size={12} /> Info Card
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${draftMode === 'prompt' ? 'btn-primary' : ''}`}
                          onClick={() => switchMode('prompt')}
                        >
                          <MessageSquare size={12} /> Ask Player
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${draftMode === 'grimoire' ? 'btn-primary' : ''}`}
                          onClick={() => switchMode('grimoire')}
                        >
                          <Eye size={12} /> Grimoire Peek
                        </button>
                      </div>

                      <select
                        className="input"
                        style={{ width: 'auto', padding: '0.3rem 0.55rem', fontSize: '0.8rem' }}
                        value={targetPlayerId}
                        onChange={(e) => setTargetPlayerId(e.target.value)}
                      >
                        {players.map((p) => (
                          <option key={p.id} value={p.id}>
                            To: {p.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Editable Card Title */}
                    <div>
                      <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '0.24rem' }}>
                        Card Title (shown to recipient):
                      </label>
                      <input
                        className="input"
                        style={{ width: '100%', padding: '0.36rem 0.58rem', fontSize: '0.8rem' }}
                        value={cardTitle}
                        onChange={(e) => setCardTitle(e.target.value)}
                        placeholder={activeRole ? `${activeRole.name} · Night ${dayNumber}` : `Night ${dayNumber}`}
                      />
                    </div>

                    {draftMode === 'info' && (
                      <>
                        {/* Quick stage buttons */}
                        <div style={{ display: 'flex', gap: '0.28rem', flexWrap: 'wrap', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginRight: '0.1rem' }}>
                            Quick stage:
                          </span>
                          {['Yes', 'No', '0', '1', '2', '3'].map((val) => (
                            <button
                              key={val}
                              type="button"
                              className={`btn btn-sm ${msgBody === val ? 'btn-primary' : ''}`}
                              style={{ fontSize: '0.68rem', padding: '0.14rem 0.48rem' }}
                              onClick={() => stageQuickInfo(val)}
                            >
                              {val}
                            </button>
                          ))}
                        </div>

                        {/* Message / Number input */}
                        <input
                          className="input"
                          style={{ padding: '0.42rem 0.62rem', fontSize: '0.82rem' }}
                          placeholder="Message or number (e.g. 'You learn 1' or 'One of these two is the Librarian')"
                          value={msgBody}
                          onChange={(e) => setMsgBody(e.target.value)}
                        />

                        {/* Optional Role Token(s) to show */}
                        <div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '0.28rem' }}>
                            Show Role Token(s) (optional):
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem', maxHeight: '84px', overflowY: 'auto' }}>
                            {roles.map((r) => {
                              const picked = pickedRoleIds.includes(r.id);
                              return (
                                <button
                                  key={r.id}
                                  type="button"
                                  className="badge"
                                  style={{
                                    cursor: 'pointer',
                                    textTransform: 'none',
                                    background: picked ? 'var(--accent-brass-dim)' : undefined,
                                    borderColor: picked ? 'var(--border-brass)' : undefined,
                                    color: picked ? '#efe5d1' : undefined,
                                  }}
                                  onClick={() =>
                                    setPickedRoleIds((prev) =>
                                      prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                                    )
                                  }
                                >
                                  {r.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Optional Player(s) to point to */}
                        <div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '0.28rem' }}>
                            Point to Player(s) (optional):
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem' }}>
                            {players
                              .filter((p) => !p.isEmpty)
                              .map((p) => {
                                const picked = pickedPlayerIds.includes(p.id);
                                const seatRole = p.roleId ? roleMap.get(p.roleId) : undefined;
                                return (
                                  <button
                                    key={p.id}
                                    type="button"
                                    className="badge"
                                    style={{
                                      cursor: 'pointer',
                                      textTransform: 'none',
                                      background: picked ? 'var(--accent-brass-dim)' : undefined,
                                      borderColor: picked ? 'var(--border-brass)' : undefined,
                                      color: picked ? '#efe5d1' : undefined,
                                    }}
                                    onClick={() =>
                                      setPickedPlayerIds((prev) =>
                                        prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                                      )
                                    }
                                  >
                                    <span>{p.name}</span>
                                    {seatRole && (
                                      <span
                                        style={{
                                          color: TEAM_COLORS[seatRole.team] || 'var(--text-secondary)',
                                          marginLeft: '0.22rem',
                                          fontWeight: 600,
                                        }}
                                      >
                                        ({seatRole.name})
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                          </div>
                        </div>
                      </>
                    )}

                    {draftMode === 'prompt' && (
                      <>
                        <div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
                            Interactive Prompt Type:
                          </div>
                          <div style={{ display: 'flex', gap: '0.32rem', flexWrap: 'wrap' }}>
                            {(
                              [
                                { kind: 'pick_players', count: 1, label: 'Pick 1 Player' },
                                { kind: 'pick_players', count: 2, label: 'Pick 2 Players' },
                                { kind: 'pick_roles', count: 1, label: 'Pick Role' },
                                { kind: 'yes_no', count: 1, label: 'Ask Yes/No' },
                                { kind: 'text', count: 1, label: 'Ask Text' },
                              ] as Array<{ kind: NoticePromptKind; count: number; label: string }>
                            ).map((preset) => {
                              const selected =
                                promptKind === preset.kind &&
                                (preset.kind !== 'pick_players' || promptCount === preset.count);
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                                  style={{ fontSize: '0.72rem', padding: '0.22rem 0.55rem' }}
                                  onClick={() => stagePrompt(preset.kind, preset.count)}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '0.24rem' }}>
                            Prompt Message:
                          </label>
                          <input
                            className="input"
                            style={{ width: '100%', padding: '0.42rem 0.62rem', fontSize: '0.82rem' }}
                            value={promptBody}
                            onChange={(e) => setPromptBody(e.target.value)}
                            placeholder={defaultPromptMessage(promptKind, promptCount)}
                          />
                        </div>
                      </>
                    )}

                    {draftMode === 'grimoire' && (
                      <>
                        <div
                          style={{
                            fontSize: '0.76rem',
                            color: 'var(--text-secondary)',
                            padding: '0.5rem 0.65rem',
                            borderRadius: '7px',
                            background: 'rgba(196, 152, 82, 0.08)',
                            border: '1px solid rgba(196, 152, 82, 0.3)',
                            lineHeight: 1.45,
                          }}
                        >
                          Sends a private snapshot of the entire Town Circle (all role tokens, death shrouds, ghost votes, and Storyteller reminders) to{' '}
                          <strong style={{ color: '#f2e6cf' }}>{recipient?.name || 'the selected player'}</strong>.
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', marginBottom: '0.24rem' }}>
                            Optional Note:
                          </label>
                          <input
                            className="input"
                            style={{ width: '100%', padding: '0.42rem 0.62rem', fontSize: '0.82rem' }}
                            value={grimBody}
                            onChange={(e) => setGrimBody(e.target.value)}
                            placeholder={activeRole ? `Shown during ${activeRole.name}'s night turn.` : 'Optional note...'}
                          />
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Column 3: Live Player Card Preview + Send Controls */}
            {players.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: '#e6cfa3',
                    }}
                  >
                    Player Preview
                  </span>
                  {previewTargetPlayer && (
                    <span
                      className="badge"
                      style={{
                        fontSize: '0.68rem',
                        color: '#f5dfa4',
                        background: 'rgba(196, 152, 82, 0.16)',
                        borderColor: 'var(--border-brass)',
                      }}
                    >
                      To: {previewTargetPlayer.name}
                    </span>
                  )}
                </div>

                {/* Miniature authentic preview of PlayerNoticeModal */}
                <div
                  style={{
                    padding: '0.9rem',
                    borderRadius: '10px',
                    background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
                    border: '1.5px solid var(--border-brass)',
                    boxShadow: '0 12px 30px rgba(0, 0, 0, 0.65), 0 0 18px rgba(196, 152, 82, 0.12)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.7rem',
                    minHeight: '320px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border-subtle)' }}>
                    {previewDraftMode === 'grimoire' ? (
                      <Eye size={16} color="#c49852" />
                    ) : (
                      <Moon size={16} color="#c49852" />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.62rem', color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                        Private Storyteller Card · Night {dayNumber}
                      </div>
                      <div
                        className="display-title"
                        style={{
                          fontSize: '1.05rem',
                          fontWeight: 700,
                          color: '#f2e6cf',
                          lineHeight: 1.2,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {previewEffectiveTitle}
                      </div>
                    </div>
                  </div>

                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '0.65rem' }}>
                    {previewDraftMode === 'info' && !previewHasInfoContent && (
                      <div
                        style={{
                          padding: '1.5rem 0.85rem',
                          borderRadius: '8px',
                          border: '1px dashed rgba(212, 195, 160, 0.22)',
                          textAlign: 'center',
                          fontSize: '0.78rem',
                          color: 'var(--text-muted)',
                          lineHeight: 1.5,
                        }}
                      >
                        Stage a quick reply, role token, player, or message on the left to preview exactly what{' '}
                        <strong style={{ color: '#e6cfa3' }}>{previewTargetPlayer?.name || 'the player'}</strong> will see before sending.
                      </div>
                    )}

                    {previewDraftMode === 'info' && previewHasInfoContent && (
                      <>
                        {previewMsgBody.trim() && (
                          <div
                            className="serif-body"
                            style={{
                              padding: '0.65rem 0.78rem',
                              borderRadius: '8px',
                              background: 'rgba(212, 195, 160, 0.08)',
                              border: '1px solid var(--border-subtle)',
                              fontSize: '1rem',
                              lineHeight: 1.45,
                              color: '#f2e6cf',
                              textAlign: 'center',
                            }}
                          >
                            {previewMsgBody.trim()}
                          </div>
                        )}
                        {previewRoles.length > 0 && (
                          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.7rem', flexWrap: 'wrap', padding: '0.2rem 0' }}>
                            {previewRoles.map((r) => (
                              <div key={r.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.25rem' }}>
                                <RoleIcon role={r} diameter={60} showName />
                                <span className="display-title" style={{ fontSize: '0.72rem', fontWeight: 700, color: '#efe5d1' }}>
                                  {r.name}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        {previewPlayers.length > 0 && (
                          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                            {previewPlayers.map((p) => (
                              <span
                                key={p.id}
                                className="serif-body"
                                style={{
                                  padding: '0.25rem 0.65rem',
                                  borderRadius: '6px',
                                  background: '#241b15',
                                  border: '1px solid var(--border-brass)',
                                  color: '#f2e6cf',
                                  fontSize: '0.88rem',
                                  fontWeight: 600,
                                }}
                              >
                                {p.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    {previewDraftMode === 'prompt' && (
                      <>
                        <div
                          className="serif-body"
                          style={{
                            padding: '0.6rem 0.75rem',
                            borderRadius: '8px',
                            background: 'rgba(212, 195, 160, 0.08)',
                            border: '1px solid var(--border-subtle)',
                            fontSize: '0.94rem',
                            lineHeight: 1.45,
                            color: '#f2e6cf',
                            textAlign: 'center',
                          }}
                        >
                          {previewEffectivePromptBody}
                        </div>
                        <div
                          style={{
                            padding: '0.6rem 0.7rem',
                            borderRadius: '8px',
                            background: 'rgba(196, 152, 82, 0.08)',
                            border: '1px solid var(--border-brass)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.45rem',
                            pointerEvents: 'none',
                          }}
                        >
                          {previewPromptKind === 'pick_players' && (
                            <>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.68rem', fontWeight: 700, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                                <span>Select {previewPromptCount === 1 ? '1 Player' : `up to ${previewPromptCount} Players`}</span>
                                <span className="badge" style={{ fontSize: '0.62rem' }}>0 / {previewPromptCount}</span>
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem' }}>
                                {seatedPlayers.slice(0, 8).map((p) => (
                                  <span
                                    key={p.id}
                                    className="badge"
                                    style={{ fontSize: '0.66rem', textTransform: 'none', opacity: p.isDead ? 0.7 : 1 }}
                                  >
                                    {p.seat + 1}. {p.name}
                                  </span>
                                ))}
                                {seatedPlayers.length > 8 && (
                                  <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                                    +{seatedPlayers.length - 8} more
                                  </span>
                                )}
                              </div>
                            </>
                          )}
                          {previewPromptKind === 'pick_roles' && (
                            <>
                              <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                                Select {previewPromptCount === 1 ? '1 Role' : `up to ${previewPromptCount} Roles`}
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem' }}>
                                {selectableRoles.slice(0, 6).map((r) => (
                                  <span
                                    key={r.id}
                                    className="badge"
                                    style={{ fontSize: '0.66rem', textTransform: 'none', borderColor: TEAM_COLORS[r.team] }}
                                  >
                                    {r.name}
                                  </span>
                                ))}
                                {selectableRoles.length > 6 && (
                                  <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                                    +{selectableRoles.length - 6} more
                                  </span>
                                )}
                              </div>
                            </>
                          )}
                          {previewPromptKind === 'yes_no' && (
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.4rem' }}>
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                                Choose Your Answer
                              </span>
                              <div style={{ display: 'flex', gap: '0.45rem' }}>
                                <span className="btn btn-primary btn-sm">Yes</span>
                                <span className="btn btn-sm">No</span>
                              </div>
                            </div>
                          )}
                          {previewPromptKind === 'text' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                                Reply to Storyteller
                              </span>
                              <div style={{ display: 'flex', gap: '0.3rem' }}>
                                <div
                                  className="input"
                                  style={{ flex: 1, fontSize: '0.72rem', color: 'var(--text-muted)', padding: '0.28rem 0.45rem' }}
                                >
                                  Type your response...
                                </div>
                                <span className="btn btn-primary btn-sm" style={{ fontSize: '0.68rem' }}>Send</span>
                              </div>
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    {draftMode === 'grimoire' && (
                      <>
                        {grimBody.trim() && (
                          <div
                            className="serif-body"
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderRadius: '7px',
                              background: 'rgba(212, 195, 160, 0.08)',
                              border: '1px solid var(--border-subtle)',
                              fontSize: '0.84rem',
                              color: '#f2e6cf',
                              textAlign: 'center',
                            }}
                          >
                            {grimBody.trim()}
                          </div>
                        )}
                        <div
                          aria-label="Grimoire Snapshot Preview"
                          style={{
                            position: 'relative',
                            width: '232px',
                            height: '232px',
                            margin: '0.2rem auto',
                            borderRadius: '999px',
                            background:
                              'radial-gradient(circle at center, var(--table-aura-night) 0%, rgba(20, 14, 14, 0.92) 55%, rgba(12, 9, 10, 0.98) 100%)',
                            border: '1.5px solid var(--table-ring-night)',
                            boxShadow: 'var(--table-ring-shadow-night)',
                          }}
                        >
                          <div
                            style={{
                              position: 'absolute',
                              inset: '16%',
                              borderRadius: '999px',
                              border: '1px dashed var(--table-compass-night)',
                              pointerEvents: 'none',
                            }}
                          />
                          <div
                            style={{
                              position: 'absolute',
                              left: '50%',
                              top: '50%',
                              transform: 'translate(-50%, -50%)',
                              textAlign: 'center',
                              pointerEvents: 'none',
                              fontSize: '0.64rem',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <div style={{ textTransform: 'uppercase', letterSpacing: '0.1em' }}>Grimoire</div>
                            <div style={{ color: '#e6cfa3', fontWeight: 700 }}>{players.length} Seats</div>
                          </div>
                          {players.map((p, idx) => {
                            const angle = (idx / Math.max(players.length, 1)) * Math.PI * 2 - Math.PI / 2;
                            const tokenX = 50 + 35 * Math.cos(angle);
                            const tokenY = 50 + 35 * Math.sin(angle);
                            const role = p.roleId ? roleMap.get(p.roleId) : undefined;
                            const miniDia = players.length <= 8 ? 30 : players.length <= 12 ? 26 : 22;
                            return (
                              <div
                                key={p.id}
                                style={{
                                  position: 'absolute',
                                  left: `${tokenX}%`,
                                  top: `${tokenY}%`,
                                  transform: 'translate(-50%, -50%)',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'center',
                                  gap: '1px',
                                }}
                                title={`${p.name}${role ? ` (${role.name})` : ''}${p.isDead ? ' - Dead' : ''}`}
                              >
                                <div style={{ position: 'relative', opacity: p.isDead ? 0.72 : 1 }}>
                                  <RoleIcon role={role} diameter={miniDia} alignmentOverride={p.alignment} />
                                  {p.isDead && <GravestoneMarker tokenDiameter={miniDia} />}
                                  {p.isDead && <DeadVoteBadge hasGhostVote={!!p.hasGhostVote} compact />}
                                </div>
                                <span
                                  style={{
                                    fontSize: '0.52rem',
                                    color: '#f2e6cf',
                                    background: 'rgba(14, 10, 8, 0.88)',
                                    padding: '0 3px',
                                    borderRadius: '3px',
                                    maxWidth: '46px',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {p.isEmpty ? `S${p.seat + 1}` : p.name}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.35rem', borderTop: '1px solid rgba(212, 195, 160, 0.1)' }}>
                    <span className="btn btn-primary btn-sm" style={{ opacity: 0.65, pointerEvents: 'none', fontSize: '0.7rem' }}>
                      Close Card
                    </span>
                  </div>
                </div>

                {/* Primary Send + Clear controls directly beneath the live preview */}
                <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1, justifyContent: 'center', padding: '0.46rem 0.65rem' }}
                    disabled={!canSendDraft}
                    onClick={handleSendDraft}
                  >
                    <Send size={13} />{' '}
                    {draftMode === 'grimoire'
                      ? `Send Grimoire Peek to ${recipient?.name || 'Player'}`
                      : draftMode === 'prompt'
                      ? `Send Prompt to ${recipient?.name || 'Player'}`
                      : `Send Night Card to ${recipient?.name || 'Player'}`}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.46rem 0.55rem' }}
                    onClick={handleClearDraft}
                    title="Clear current draft"
                  >
                    <Eraser size={13} /> Clear
                  </button>
                </div>

                {sentFlash && (
                  <div
                    style={{
                      fontSize: '0.76rem',
                      color: '#a5c79b',
                      padding: '0.38rem 0.6rem',
                      borderRadius: '6px',
                      background: 'rgba(94, 132, 85, 0.18)',
                      border: '1px solid rgba(141, 181, 130, 0.45)',
                    }}
                  >
                    ✓ {sentFlash}
                  </div>
                )}

                {/* Unified Scrollable Night Chat History beneath the Message Preview */}
                <div
                  data-testid={showNightLog ? 'night-conversation-log' : 'night-player-conversation'}
                  style={{
                    marginTop: '0.15rem',
                    padding: '0.6rem 0.68rem',
                    borderRadius: '9px',
                    background: 'rgba(18, 14, 12, 0.82)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        color: '#e6cfa3',
                      }}
                    >
                      Night {dayNumber} History
                    </span>
                    <div style={{ display: 'inline-flex', gap: '0.25rem' }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${!showNightLog ? 'btn-brass' : ''}`}
                        style={{ fontSize: '0.66rem', padding: '0.12rem 0.42rem' }}
                        onClick={() => setShowNightLog(false)}
                      >
                        {recipient?.name || 'Player'} ({targetNoticesThisNight.length})
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${showNightLog ? 'btn-brass' : ''}`}
                        style={{ fontSize: '0.66rem', padding: '0.12rem 0.42rem' }}
                        onClick={() => setShowNightLog(true)}
                      >
                        All ({noticesThisNight.length})
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.38rem',
                      maxHeight: '220px',
                      overflowY: 'auto',
                      paddingRight: '0.15rem',
                    }}
                  >
                    {showNightLog ? (
                      noticesThisNight.length === 0 ? (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                          No night cards or prompts sent yet on Night {dayNumber}.
                        </div>
                      ) : (
                        [...noticesThisNight].reverse().map((n) => {
                          const replySummary = formatResponseSummary(n);
                          const sentRoles = (n.roleIds || []).map((id) => roleMap.get(id)?.name).filter(Boolean);
                          const sentPlayers = (n.playerIds || []).map((id) => playerMap.get(id)?.name).filter(Boolean);
                          return (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => jumpToNoticeConversation(n)}
                              style={{
                                textAlign: 'left',
                                padding: '0.45rem 0.58rem',
                                borderRadius: '7px',
                                background: n.response
                                  ? 'rgba(104, 168, 104, 0.14)'
                                  : 'rgba(196, 152, 82, 0.08)',
                                border: `1px solid ${
                                  n.response ? 'rgba(126, 200, 126, 0.45)' : 'var(--border-subtle)'
                                }`,
                                color: '#f2e6cf',
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.18rem',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                                  To {n.targetName} · {n.title}
                                </span>
                                <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>
                                  {n.sentByName ? `Sent by ${n.sentByName}` : 'Sent by ST'}
                                </span>
                              </div>
                              {(n.message || sentRoles.length > 0 || sentPlayers.length > 0) && (
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                                  {n.message}
                                  {sentRoles.length > 0 ? ` [Roles: ${sentRoles.join(', ')}]` : ''}
                                  {sentPlayers.length > 0 ? ` [Players: ${sentPlayers.join(', ')}]` : ''}
                                </div>
                              )}
                              {n.response ? (
                                <div style={{ fontSize: '0.73rem', color: '#a5e0a5' }}>
                                  <strong>{n.targetName} replied:</strong> {replySummary}
                                </div>
                              ) : n.kind === 'prompt' ? (
                                <div style={{ fontSize: '0.7rem', color: '#e6cfa3', fontStyle: 'italic' }}>
                                  Waiting for {n.targetName} to reply...
                                </div>
                              ) : null}
                            </button>
                          );
                        })
                      )
                    ) : targetNoticesThisNight.length === 0 ? (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        No cards sent to {recipient?.name || 'this player'} yet on Night {dayNumber}.
                      </div>
                    ) : (
                      [...targetNoticesThisNight].reverse().map((pr) => {
                        const replySummary = formatResponseSummary(pr);
                        const sentRoles = (pr.roleIds || []).map((id) => roleMap.get(id)?.name).filter(Boolean);
                        const sentPlayers = (pr.playerIds || []).map((id) => playerMap.get(id)?.name).filter(Boolean);
                        return (
                          <div
                            key={pr.id}
                            style={{
                              padding: '0.42rem 0.55rem',
                              borderRadius: '7px',
                              background: pr.response
                                ? 'rgba(126, 200, 126, 0.12)'
                                : 'rgba(196, 152, 82, 0.09)',
                              border: `1px solid ${
                                pr.response
                                  ? 'rgba(126, 200, 126, 0.45)'
                                  : 'rgba(196, 152, 82, 0.35)'
                              }`,
                              fontSize: '0.74rem',
                              color: '#f2e6cf',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.18rem',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, color: '#efe5d1' }}>
                                {pr.sentByName ? `${pr.sentByName}: ` : 'ST: '}
                                {pr.title}
                              </span>
                              <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                {pr.kind}
                              </span>
                            </div>
                            {(pr.message || sentRoles.length > 0 || sentPlayers.length > 0) && (
                              <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem' }}>
                                {pr.message}
                                {sentRoles.length > 0 ? ` [Roles: ${sentRoles.join(', ')}]` : ''}
                                {sentPlayers.length > 0 ? ` [Players: ${sentPlayers.join(', ')}]` : ''}
                              </div>
                            )}
                            {pr.response ? (
                              <div style={{ color: '#a5e0a5' }}>
                                <strong>{pr.targetName} responded:</strong> {replySummary}
                              </div>
                            ) : pr.kind === 'prompt' ? (
                              <div style={{ color: '#e6cfa3', fontStyle: 'italic' }}>
                                Waiting for <strong>{pr.targetName}</strong> to respond...
                              </div>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
