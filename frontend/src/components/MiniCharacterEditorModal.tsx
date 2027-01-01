import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Role, TeamType, UserSession } from '../types/game';
import { RoleIcon, TEAM_COLORS, TEAM_LABELS } from './RoleIcon';
import { ICON_CATEGORIES, TOKEN_ICON_LIBRARY, type IconCategory, TokenGlyph } from './iconLibrary';
import {
  findLibraryMatch,
  loadCustomCharacters,
  saveCustomCharacterToLibrary,
} from '../utils/customCharacters';

const TEAMS: TeamType[] = ['citizen', 'stranger', 'accomplice', 'fiend', 'wanderer', 'myth'];

interface Props {
  open: boolean;
  onClose: () => void;
  roles: Role[];
  editedBaseRoles?: Record<string, Role>;
  customRoleIds?: string[];
  initialRoleId?: string | null;
  user: UserSession | null;
  onUpsertRole: (role: Role) => void;
  onRevertRole: (roleId: string) => void;
  onDeleteRole: (roleId: string) => void;
}

function createBlankRole(): Role {
  return {
    id: `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    team: 'citizen',
    ability: '',
    firstNight: 0,
    firstNightReminder: '',
    otherNight: 0,
    otherNightReminder: '',
    reminders: [],
    setup: false,
    iconKey: 'eye',
  };
}

export const MiniCharacterEditorModal: React.FC<Props> = ({
  open,
  onClose,
  roles,
  editedBaseRoles,
  customRoleIds,
  initialRoleId,
  user,
  onUpsertRole,
  onRevertRole,
  onDeleteRole,
}) => {
  const editedSet = useMemo(() => new Set(Object.keys(editedBaseRoles || {})), [editedBaseRoles]);
  const customSet = useMemo(() => new Set(customRoleIds || []), [customRoleIds]);

  const [selectedId, setSelectedId] = useState<string>('');
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [draft, setDraft] = useState<Role>(() => roles[0] || createBlankRole());

  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState<'all' | TeamType>('all');
  const [iconCategory, setIconCategory] = useState<'all' | IconCategory>('all');
  const [iconSearch, setIconSearch] = useState('');
  const [newReminder, setNewReminder] = useState('');
  const [nightOpen, setNightOpen] = useState(true);

  const [library, setLibrary] = useState<Role[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [showLibraryDrawer, setShowLibraryDrawer] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');

  const [pendingOverwriteMatch, setPendingOverwriteMatch] = useState<Role | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRevertAll, setConfirmRevertAll] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);

  const showToast = (text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind });
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Initialize selection and load custom library when modal opens
  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setConfirmRevertAll(false);
    setPendingOverwriteMatch(null);
    setShowLibraryDrawer(false);

    if (initialRoleId === '__new__') {
      setIsCreatingNew(true);
      setSelectedId('');
      setDraft(createBlankRole());
    } else {
      const target =
        (initialRoleId && roles.find((r) => r.id === initialRoleId)) ||
        roles[0] ||
        null;
      if (target) {
        setIsCreatingNew(false);
        setSelectedId(target.id);
        setDraft({ ...target, reminders: [...(target.reminders || [])] });
      } else {
        setIsCreatingNew(true);
        setSelectedId('');
        setDraft(createBlankRole());
      }
    }

    let cancelled = false;
    setLibraryLoading(true);
    loadCustomCharacters(user)
      .then((list) => {
        if (!cancelled) setLibrary(list);
      })
      .finally(() => {
        if (!cancelled) setLibraryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, initialRoleId, user]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roles.filter((r) => {
      if (teamFilter !== 'all' && r.team !== teamFilter) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.ability.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [roles, search, teamFilter]);

  const filteredLibrary = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return library.filter((c) => {
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.ability.toLowerCase().includes(q) ||
        TEAM_LABELS[c.team].toLowerCase().includes(q)
      );
    });
  }, [library, librarySearch]);

  const filteredIcons = useMemo(() => {
    const q = iconSearch.trim().toLowerCase();
    return TOKEN_ICON_LIBRARY.filter((ic) => {
      if (iconCategory !== 'all' && ic.category !== iconCategory) return false;
      if (q && !ic.label.toLowerCase().includes(q) && !ic.key.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [iconCategory, iconSearch]);

  const libraryMatch = useMemo(() => findLibraryMatch(library, draft), [library, draft]);

  if (!open) return null;

  const selectRole = (role: Role) => {
    setIsCreatingNew(false);
    setSelectedId(role.id);
    setDraft({ ...role, reminders: [...(role.reminders || [])] });
    setConfirmDelete(false);
    setPendingOverwriteMatch(null);
  };

  const startNewRole = () => {
    setIsCreatingNew(true);
    setSelectedId('');
    setDraft(createBlankRole());
    setConfirmDelete(false);
    setPendingOverwriteMatch(null);
  };

  const handleLoadFromLibrary = (libRole: Role) => {
    const existingInGame = roles.find((r) => r.id === libRole.id);
    if (existingInGame) {
      selectRole(existingInGame);
      showToast(`"${libRole.name}" is already in this game`);
      return;
    }
    const copy: Role = {
      ...libRole,
      reminders: [...(libRole.reminders || [])],
    };
    onUpsertRole(copy);
    setIsCreatingNew(false);
    setSelectedId(copy.id);
    setDraft(copy);
    setShowLibraryDrawer(false);
    showToast(`Added "${copy.name}" from your Custom Library`);
  };

  const handleSaveToGame = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = draft.name.trim();
    if (!cleanName) {
      showToast('Please enter a character name', 'err');
      return;
    }
    const cleaned: Role = {
      ...draft,
      name: cleanName,
      ability: draft.ability.trim(),
      firstNightReminder: draft.firstNight > 0 ? draft.firstNightReminder.trim() : '',
      otherNightReminder: draft.otherNight > 0 ? draft.otherNightReminder.trim() : '',
      reminders: (draft.reminders || []).map((r) => r.trim()).filter(Boolean),
    };
    onUpsertRole(cleaned);
    setIsCreatingNew(false);
    setSelectedId(cleaned.id);
    setDraft(cleaned);
    showToast(isCreatingNew ? `Added "${cleanName}" to this game` : `Saved "${cleanName}" for this game`);
  };

  const executeSaveToLibrary = async (overwrite: boolean, targetId?: string) => {
    const cleanName = draft.name.trim();
    if (!cleanName) {
      showToast('Please enter a character name first', 'err');
      return;
    }
    try {
      const { saved, library: nextLib } = await saveCustomCharacterToLibrary(
        {
          ...draft,
          name: cleanName,
          ability: draft.ability.trim(),
        },
        user,
        { overwrite, targetId }
      );
      setLibrary(nextLib);
      setPendingOverwriteMatch(null);
      showToast(
        overwrite
          ? `Overwrote "${saved.name}" in your Custom Library`
          : `Saved "${saved.name}" as a new character in your Custom Library`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save to Custom Library', 'err');
    }
  };

  const handleClickSaveToLibrary = () => {
    if (!draft.name.trim()) {
      showToast('Please enter a character name first', 'err');
      return;
    }
    if (libraryMatch) {
      setPendingOverwriteMatch(libraryMatch);
      return;
    }
    void executeSaveToLibrary(false);
  };

  const handleAddReminder = () => {
    const val = newReminder.trim();
    if (!val) return;
    if (!draft.reminders.some((r) => r.toLowerCase() === val.toLowerCase())) {
      setDraft((prev) => ({ ...prev, reminders: [...prev.reminders, val] }));
    }
    setNewReminder('');
  };

  const handleRevertCurrent = () => {
    if (!selectedId || !editedSet.has(selectedId)) return;
    const orig = editedBaseRoles?.[selectedId];
    onRevertRole(selectedId);
    if (orig) {
      setDraft({ ...orig, reminders: [...(orig.reminders || [])] });
    }
    showToast('Reverted character to base script');
  };

  const handleDeleteCurrent = () => {
    if (!selectedId || !customSet.has(selectedId)) return;
    onDeleteRole(selectedId);
    const remaining = roles.filter((r) => r.id !== selectedId);
    if (remaining[0]) {
      selectRole(remaining[0]);
    } else {
      startNewRole();
    }
    setConfirmDelete(false);
    showToast('Removed custom character from this game');
  };

  const handleRevertAll = () => {
    onRevertRole('__all__');
    setConfirmRevertAll(false);
    const baseFallback = roles.find((r) => !customSet.has(r.id));
    if (baseFallback) {
      const orig = editedBaseRoles?.[baseFallback.id] || baseFallback;
      selectRole(orig);
    }
    showToast('Reverted all changes to base script');
  };

  const activeIsEdited = !isCreatingNew && editedSet.has(selectedId);
  const activeIsCustom = !isCreatingNew && customSet.has(selectedId);
  const totalChanges = editedSet.size + customSet.size;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      style={{ background: 'rgba(10, 7, 5, 0.78)', backdropFilter: 'blur(4px)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl overflow-hidden shadow-2xl"
        style={{
          background: 'var(--bg-panel, #221a15)',
          border: '1px solid var(--border-warm, #4a392a)',
          color: 'var(--text-primary, #f0e4ce)',
        }}
      >
        {/* Header */}
        <div
          className="px-4 py-3 flex items-center justify-between gap-3 border-b"
          style={{ borderColor: 'var(--border-warm, #3d2f24)', background: 'rgba(0,0,0,0.22)' }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold tracking-tight" style={{ fontFamily: 'var(--font-serif, Georgia, serif)' }}>
                Mini Character Editor
              </h2>
              <span
                className="px-2 py-0.5 rounded-full text-xs font-medium"
                style={{ background: 'rgba(196, 152, 82, 0.16)', color: '#d4aa5a', border: '1px solid rgba(196, 152, 82, 0.35)' }}
              >
                Current Game Only
              </span>
            </div>
            <p className="text-xs opacity-75 mt-0.5">
              Edit roles on this script, invent custom characters, or load and save characters with your Custom Library without leaving the game.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 transition-colors shrink-0"
            aria-label="Close Mini Character Editor"
          >
            <X size={18} />
          </button>
        </div>

        {/* Main Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Left Rail: Active Game Roles + Library Quick Load */}
          <aside
            className="md:col-span-4 flex flex-col min-h-0 border-b md:border-b-0 md:border-r"
            style={{ borderColor: 'var(--border-warm, #3d2f24)', background: 'rgba(0,0,0,0.14)' }}
          >
            <div className="p-3 space-y-2 border-b" style={{ borderColor: 'var(--border-warm, #3d2f24)' }}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider opacity-70">
                  Game Roles ({roles.length})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowLibraryDrawer((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border transition-colors"
                    style={{
                      borderColor: showLibraryDrawer ? '#c49852' : 'rgba(255,255,255,0.15)',
                      background: showLibraryDrawer ? 'rgba(196,152,82,0.18)' : 'rgba(255,255,255,0.04)',
                      color: showLibraryDrawer ? '#e6c580' : 'inherit',
                    }}
                    title="Load a saved character from your Custom Library"
                  >
                    <BookOpen size={12} />
                    <span>Library ({library.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={startNewRole}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold transition-opacity hover:opacity-90"
                    style={{ background: '#c49852', color: '#1a120b' }}
                  >
                    <Plus size={12} />
                    <span>New</span>
                  </button>
                </div>
              </div>

              {/* Load From Custom Library Drawer */}
              {showLibraryDrawer && (
                <div
                  className="p-2.5 rounded-lg space-y-2 border"
                  style={{ background: 'rgba(15, 11, 8, 0.72)', borderColor: 'rgba(196, 152, 82, 0.4)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold" style={{ color: '#e6c580' }}>
                      Load from Custom Library
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowLibraryDrawer(false)}
                      className="opacity-70 hover:opacity-100"
                      aria-label="Close library drawer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={librarySearch}
                    onChange={(e) => setLibrarySearch(e.target.value)}
                    placeholder="Search saved characters..."
                    className="w-full px-2 py-1 rounded text-xs bg-black/30 border border-white/15 focus:outline-none focus:border-amber-500/60"
                  />
                  <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                    {libraryLoading ? (
                      <div className="text-xs opacity-65 py-2 text-center">Loading library...</div>
                    ) : filteredLibrary.length === 0 ? (
                      <div className="text-xs opacity-65 py-2 text-center">
                        {library.length === 0
                          ? 'No saved custom characters yet. Edit or create a role and click "Save to Library".'
                          : 'No saved characters match your search.'}
                      </div>
                    ) : (
                      filteredLibrary.map((c) => {
                        const alreadyInGame = roles.some((r) => r.id === c.id);
                        return (
                          <div
                            key={c.id}
                            className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-white/5 border border-white/10"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <TokenGlyph iconKey={c.iconKey || 'eye'} size={14} style={{ color: TEAM_COLORS[c.team] }} />
                              <div className="min-w-0">
                                <div className="text-xs font-medium truncate">{c.name}</div>
                                <div className="text-[11px] opacity-70 truncate" style={{ color: TEAM_COLORS[c.team] }}>
                                  {TEAM_LABELS[c.team]}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleLoadFromLibrary(c)}
                              className="shrink-0 px-2 py-0.5 rounded text-[11px] font-semibold"
                              style={
                                alreadyInGame
                                  ? { background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.6)' }
                                  : { background: '#c49852', color: '#1a120b' }
                              }
                            >
                              {alreadyInGame ? 'In Game' : '+ Load'}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* Search Active Roles */}
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter active game roles..."
                  className="w-full pl-7 pr-2.5 py-1.5 rounded text-xs bg-black/25 border border-white/15 focus:outline-none focus:border-amber-500/60"
                />
              </div>

              {/* Team Filter Pills */}
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setTeamFilter('all')}
                  className="px-2 py-0.5 rounded-full text-[11px] whitespace-nowrap border"
                  style={
                    teamFilter === 'all'
                      ? { background: '#c49852', color: '#1a120b', borderColor: '#c49852', fontWeight: 600 }
                      : { background: 'transparent', borderColor: 'rgba(255,255,255,0.15)', opacity: 0.78 }
                  }
                >
                  All
                </button>
                {TEAMS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTeamFilter(t)}
                    className="px-2 py-0.5 rounded-full text-[11px] whitespace-nowrap border inline-flex items-center gap-1"
                    style={
                      teamFilter === t
                        ? { background: `${TEAM_COLORS[t]}28`, color: TEAM_COLORS[t], borderColor: TEAM_COLORS[t], fontWeight: 600 }
                        : { background: 'transparent', borderColor: 'rgba(255,255,255,0.15)', opacity: 0.78 }
                    }
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: TEAM_COLORS[t] }} />
                    {TEAM_LABELS[t]}
                  </button>
                ))}
              </div>
            </div>

            {/* Active Role List */}
            <div className="flex-1 overflow-y-auto divide-y divide-white/5 max-h-[220px] md:max-h-none">
              {filteredRoles.length === 0 ? (
                <div className="p-4 text-xs text-center opacity-60">No roles match your filter.</div>
              ) : (
                filteredRoles.map((r) => {
                  const selected = !isCreatingNew && r.id === selectedId;
                  const isEd = editedSet.has(r.id);
                  const isCu = customSet.has(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => selectRole(r)}
                      className="w-full text-left px-3 py-2 flex items-center gap-2.5 transition-colors hover:bg-white/5"
                      style={selected ? { background: 'rgba(196, 152, 82, 0.14)' } : undefined}
                    >
                      <span
                        className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 border"
                        style={{ borderColor: TEAM_COLORS[r.team], background: `${TEAM_COLORS[r.team]}18` }}
                      >
                        <TokenGlyph iconKey={r.iconKey || 'eye'} size={14} style={{ color: TEAM_COLORS[r.team] }} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold truncate">{r.name}</span>
                          {isCu && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold" style={{ background: 'rgba(212,170,90,0.2)', color: '#e6c580' }}>
                              Custom
                            </span>
                          )}
                          {isEd && (
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold" style={{ background: 'rgba(224,122,66,0.2)', color: '#f09d67' }}>
                              Edited
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] opacity-65 truncate">{r.ability || 'No ability text'}</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Roster Footer */}
            <div
              className="px-3 py-2 border-t flex items-center justify-between text-xs"
              style={{ borderColor: 'var(--border-warm, #3d2f24)', background: 'rgba(0,0,0,0.22)' }}
            >
              <span className="opacity-70">
                {editedSet.size} edited, {customSet.size} custom
              </span>
              {totalChanges > 0 && !confirmRevertAll && (
                <button
                  type="button"
                  onClick={() => setConfirmRevertAll(true)}
                  className="text-xs underline opacity-80 hover:opacity-100"
                >
                  Revert all
                </button>
              )}
              {confirmRevertAll && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmRevertAll(false)}
                    className="px-1.5 py-0.5 rounded border border-white/20 text-[11px]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleRevertAll}
                    className="px-1.5 py-0.5 rounded text-[11px] font-semibold"
                    style={{ background: '#b01c24', color: '#fff' }}
                  >
                    Confirm
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Right Pane: Live Token Preview + Editor Form */}
          <form onSubmit={handleSaveToGame} className="md:col-span-8 flex flex-col min-h-0 overflow-hidden">
            {/* Live Preview Strip */}
            <div
              className="p-3.5 border-b flex items-center gap-3.5 shrink-0"
              style={{ borderColor: 'var(--border-warm, #3d2f24)', background: 'rgba(0,0,0,0.18)' }}
            >
              <div className="shrink-0">
                <RoleIcon
                  role={{ ...draft, name: draft.name.trim() || 'Unnamed' }}
                  diameter={74}
                  showName
                />
              </div>
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-base font-bold truncate" style={{ fontFamily: 'var(--font-serif, Georgia, serif)' }}>
                    {draft.name.trim() || 'Unnamed Character'}
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{
                      background: `${TEAM_COLORS[draft.team]}22`,
                      color: TEAM_COLORS[draft.team],
                      border: `1px solid ${TEAM_COLORS[draft.team]}55`,
                    }}
                  >
                    {TEAM_LABELS[draft.team]}
                  </span>
                  {isCreatingNew && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={{ background: 'rgba(212,170,90,0.2)', color: '#e6c580' }}>
                      New Character
                    </span>
                  )}
                  {activeIsCustom && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={{ background: 'rgba(212,170,90,0.2)', color: '#e6c580' }}>
                      Custom for This Game
                    </span>
                  )}
                  {activeIsEdited && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={{ background: 'rgba(224,122,66,0.2)', color: '#f09d67' }}>
                      Edited for This Game
                    </span>
                  )}
                  {libraryMatch && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium" style={{ background: 'rgba(76,181,168,0.18)', color: '#6fd1c5' }}>
                      In Custom Library
                    </span>
                  )}
                </div>
                <p className="text-xs opacity-75 line-clamp-2">
                  {draft.ability.trim() || 'Describe this character ability below.'}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] opacity-65">
                  <span>{draft.firstNight > 0 ? `First Night #${draft.firstNight}` : 'No First Night'}</span>
                  <span>&bull;</span>
                  <span>{draft.otherNight > 0 ? `Other Nights #${draft.otherNight}` : 'No Other Nights'}</span>
                  {draft.reminders.length > 0 && (
                    <>
                      <span>&bull;</span>
                      <span>Reminders: {draft.reminders.join(', ')}</span>
                    </>
                  )}
                </div>
              </div>
              {activeIsEdited && (
                <button
                  type="button"
                  onClick={handleRevertCurrent}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs border border-white/20 hover:bg-white/10"
                  title="Restore original script definition"
                >
                  <RotateCcw size={12} />
                  <span>Revert</span>
                </button>
              )}
            </div>

            {/* Scrollable Form Fields */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Name & Team */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold opacity-85">Character Name</label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                    maxLength={40}
                    required
                    placeholder="e.g. Watchmaker"
                    className="w-full px-3 py-1.5 rounded text-xs bg-black/25 border border-white/15 focus:outline-none focus:border-amber-500/60"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold opacity-85">Team</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {TEAMS.map((t) => {
                      const active = draft.team === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setDraft((prev) => ({ ...prev, team: t }))}
                          className="px-2 py-1 rounded text-xs border flex items-center gap-1.5 transition-colors"
                          style={
                            active
                              ? { background: `${TEAM_COLORS[t]}26`, borderColor: TEAM_COLORS[t], color: TEAM_COLORS[t], fontWeight: 600 }
                              : { background: 'rgba(0,0,0,0.2)', borderColor: 'rgba(255,255,255,0.12)', opacity: 0.78 }
                          }
                        >
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: TEAM_COLORS[t] }} />
                          <span className="truncate">{TEAM_LABELS[t]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Ability Text */}
              <div className="space-y-1">
                <label className="block text-xs font-semibold opacity-85">Ability Text</label>
                <textarea
                  rows={3}
                  value={draft.ability}
                  onChange={(e) => setDraft((prev) => ({ ...prev, ability: e.target.value }))}
                  placeholder="Each night, choose a player: you learn..."
                  className="w-full px-3 py-2 rounded text-xs bg-black/25 border border-white/15 focus:outline-none focus:border-amber-500/60 resize-y"
                />
              </div>

              {/* Engraved Token Glyph Picker */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold opacity-85">Token Glyph</label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={iconCategory}
                      onChange={(e) => setIconCategory(e.target.value as 'all' | IconCategory)}
                      className="px-2 py-0.5 rounded text-[11px] bg-black/30 border border-white/15"
                    >
                      <option value="all">All categories</option>
                      {ICON_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={iconSearch}
                      onChange={(e) => setIconSearch(e.target.value)}
                      placeholder="Search icons..."
                      className="w-28 px-2 py-0.5 rounded text-[11px] bg-black/30 border border-white/15"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-8 sm:grid-cols-10 gap-1.5 max-h-28 overflow-y-auto p-1.5 rounded bg-black/20 border border-white/10">
                  {filteredIcons.map((ic) => {
                    const active = draft.iconKey === ic.key;
                    return (
                      <button
                        key={ic.key}
                        type="button"
                        title={ic.label}
                        onClick={() => setDraft((prev) => ({ ...prev, iconKey: ic.key }))}
                        className="h-8 rounded border flex items-center justify-center transition-colors"
                        style={
                          active
                            ? { borderColor: '#c49852', background: 'rgba(196, 152, 82, 0.22)' }
                            : { borderColor: 'rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.03)' }
                        }
                      >
                        <TokenGlyph
                          iconKey={ic.key}
                          size={16}
                          style={{ color: active ? TEAM_COLORS[draft.team] : 'currentColor' }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reminders & Setup Flag */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8 space-y-1.5">
                  <label className="block text-xs font-semibold opacity-85">Reminder Tokens</label>
                  <div className="flex flex-wrap gap-1.5 min-h-[26px]">
                    {draft.reminders.length === 0 ? (
                      <span className="text-xs opacity-50 italic self-center">No reminder tokens</span>
                    ) : (
                      draft.reminders.map((rem, idx) => (
                        <span
                          key={`${rem}-${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-white/10 border border-white/15"
                        >
                          <span>{rem}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                reminders: prev.reminders.filter((_, i) => i !== idx),
                              }))
                            }
                            className="opacity-70 hover:text-red-400"
                            aria-label={`Remove reminder ${rem}`}
                          >
                            &times;
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newReminder}
                      onChange={(e) => setNewReminder(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddReminder();
                        }
                      }}
                      maxLength={32}
                      placeholder="Add reminder (e.g. Poisoned, Safe)"
                      className="flex-1 px-2.5 py-1 rounded text-xs bg-black/25 border border-white/15 focus:outline-none focus:border-amber-500/60"
                    />
                    <button
                      type="button"
                      onClick={handleAddReminder}
                      className="px-2.5 py-1 rounded text-xs font-medium bg-white/10 border border-white/15 hover:bg-white/15"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-4 space-y-1.5">
                  <label className="block text-xs font-semibold opacity-85">Setup</label>
                  <label className="flex items-start gap-2 p-2 rounded bg-black/20 border border-white/10 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={draft.setup}
                      onChange={(e) => setDraft((prev) => ({ ...prev, setup: e.target.checked }))}
                      className="mt-0.5 accent-amber-500"
                    />
                    <span>
                      <span className="font-medium block">Modifies Setup</span>
                      <span className="text-[11px] opacity-65">Flags role in Custom Bag</span>
                    </span>
                  </label>
                </div>
              </div>

              {/* Night Order Section */}
              <div className="rounded-lg border border-white/12 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setNightOpen((v) => !v)}
                  className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold bg-white/5 hover:bg-white/10"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {nightOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    Night Order &amp; ST Wake Prompts
                  </span>
                  <span className="font-normal opacity-65">
                    {draft.firstNight > 0 ? `N1 #${draft.firstNight}` : 'No N1'} /{' '}
                    {draft.otherNight > 0 ? `Other #${draft.otherNight}` : 'No Other'}
                  </span>
                </button>
                {nightOpen && (
                  <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-black/20 border-t border-white/10">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.firstNight > 0}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                firstNight: e.target.checked ? prev.firstNight || 20 : 0,
                              }))
                            }
                            className="accent-amber-500"
                          />
                          Wakes First Night
                        </label>
                        <div className="inline-flex items-center gap-1 text-xs">
                          <span className="opacity-65">#</span>
                          <input
                            type="number"
                            min={1}
                            max={999}
                            disabled={draft.firstNight <= 0}
                            value={draft.firstNight > 0 ? draft.firstNight : ''}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                firstNight: Math.max(1, Number(e.target.value) || 1),
                              }))
                            }
                            className="w-14 px-1.5 py-0.5 rounded bg-black/30 border border-white/15 text-xs text-center disabled:opacity-40"
                          />
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        disabled={draft.firstNight <= 0}
                        value={draft.firstNightReminder}
                        onChange={(e) => setDraft((prev) => ({ ...prev, firstNightReminder: e.target.value }))}
                        placeholder="ST wake prompt for First Night..."
                        className="w-full px-2.5 py-1.5 rounded text-xs bg-black/30 border border-white/15 resize-none disabled:opacity-40"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.otherNight > 0}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                otherNight: e.target.checked ? prev.otherNight || 20 : 0,
                              }))
                            }
                            className="accent-amber-500"
                          />
                          Wakes Other Nights
                        </label>
                        <div className="inline-flex items-center gap-1 text-xs">
                          <span className="opacity-65">#</span>
                          <input
                            type="number"
                            min={1}
                            max={999}
                            disabled={draft.otherNight <= 0}
                            value={draft.otherNight > 0 ? draft.otherNight : ''}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                otherNight: Math.max(1, Number(e.target.value) || 1),
                              }))
                            }
                            className="w-14 px-1.5 py-0.5 rounded bg-black/30 border border-white/15 text-xs text-center disabled:opacity-40"
                          />
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        disabled={draft.otherNight <= 0}
                        value={draft.otherNightReminder}
                        onChange={(e) => setDraft((prev) => ({ ...prev, otherNightReminder: e.target.value }))}
                        placeholder="ST wake prompt for Other Nights..."
                        className="w-full px-2.5 py-1.5 rounded text-xs bg-black/30 border border-white/15 resize-none disabled:opacity-40"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Inline Overwrite vs Save as New Bar */}
            {pendingOverwriteMatch && (
              <div
                className="px-4 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ background: 'rgba(196, 152, 82, 0.14)', borderColor: 'rgba(196, 152, 82, 0.4)' }}
              >
                <span>
                  <strong>&ldquo;{pendingOverwriteMatch.name}&rdquo;</strong> is already in your Custom Library. Overwrite it or save as a new character?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPendingOverwriteMatch(null)}
                    className="px-2.5 py-1 rounded border border-white/20 hover:bg-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void executeSaveToLibrary(false)}
                    className="px-2.5 py-1 rounded border border-amber-400/50 text-amber-200 hover:bg-amber-500/20 font-medium"
                  >
                    Save as New
                  </button>
                  <button
                    type="button"
                    onClick={() => void executeSaveToLibrary(true, pendingOverwriteMatch.id)}
                    className="px-2.5 py-1 rounded font-semibold"
                    style={{ background: '#c49852', color: '#1a120b' }}
                  >
                    Overwrite Existing
                  </button>
                </div>
              </div>
            )}

            {/* Inline Delete Confirmation Bar */}
            {confirmDelete && (
              <div
                className="px-4 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ background: 'rgba(176, 28, 36, 0.16)', borderColor: 'rgba(224, 72, 80, 0.45)' }}
              >
                <span>Remove this custom character from the current game? Any assigned seats will be cleared.</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1 rounded border border-white/20 hover:bg-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteCurrent}
                    className="px-2.5 py-1 rounded font-semibold text-white"
                    style={{ background: '#b01c24' }}
                  >
                    Remove from Game
                  </button>
                </div>
              </div>
            )}

            {/* Footer Action Bar */}
            <div
              className="px-4 py-3 border-t flex flex-wrap items-center justify-between gap-2 shrink-0"
              style={{ borderColor: 'var(--border-warm, #3d2f24)', background: 'rgba(0,0,0,0.25)' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                {activeIsCustom && !confirmDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs border border-red-400/35 text-red-300 hover:bg-red-500/15"
                  >
                    <Trash2 size={12} />
                    <span>Remove</span>
                  </button>
                )}
                {toast && (
                  <span
                    className="inline-flex items-center gap-1 text-xs font-medium truncate"
                    style={{ color: toast.kind === 'err' ? '#f87171' : '#6fd1c5' }}
                  >
                    {toast.kind === 'ok' && <Check size={13} />}
                    {toast.text}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleClickSaveToLibrary}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold border transition-colors hover:bg-amber-500/15"
                  style={{ borderColor: 'rgba(196, 152, 82, 0.55)', color: '#e6c580' }}
                >
                  <Sparkles size={12} />
                  <span>Save to Library</span>
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded text-xs font-semibold transition-opacity hover:opacity-90"
                  style={{ background: '#c49852', color: '#1a120b' }}
                >
                  <Save size={12} />
                  <span>{isCreatingNew ? 'Add to Game' : 'Save to Game'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
