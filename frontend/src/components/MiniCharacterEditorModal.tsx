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
import { NumberStepper } from './NumberStepper';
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

function cloneRoleForDraft(role: Role): Role {
  return {
    ...role,
    ability: role.ability || '',
    firstNight: role.firstNight || 0,
    firstNightReminder: role.firstNightReminder || '',
    otherNight: role.otherNight || 0,
    otherNightReminder: role.otherNightReminder || '',
    reminders: [...(role.reminders || [])],
    setup: Boolean(role.setup),
    iconKey: role.iconKey || 'eye',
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
  const [draft, setDraft] = useState<Role>(() => (roles[0] ? cloneRoleForDraft(roles[0]) : createBlankRole()));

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
        setDraft(cloneRoleForDraft(target));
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
      if (
        q &&
        !(r.name || '').toLowerCase().includes(q) &&
        !(r.ability || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [roles, search, teamFilter]);

  const filteredLibrary = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return library.filter((c) => {
      if (!q) return true;
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.ability || '').toLowerCase().includes(q) ||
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
    setDraft(cloneRoleForDraft(role));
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
    const copy = cloneRoleForDraft(libRole);
    onUpsertRole(copy);
    setIsCreatingNew(false);
    setSelectedId(copy.id);
    setDraft(copy);
    setShowLibraryDrawer(false);
    showToast(`Added "${copy.name}" from your Custom Library`);
  };

  const handleSaveToGame = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (draft.name || '').trim();
    if (!cleanName) {
      showToast('Please enter a character name', 'err');
      return;
    }
    const cleaned: Role = {
      ...draft,
      name: cleanName,
      ability: (draft.ability || '').trim(),
      firstNightReminder: draft.firstNight > 0 ? (draft.firstNightReminder || '').trim() : '',
      otherNightReminder: draft.otherNight > 0 ? (draft.otherNightReminder || '').trim() : '',
      reminders: (draft.reminders || []).map((r) => r.trim()).filter(Boolean),
    };
    onUpsertRole(cleaned);
    setIsCreatingNew(false);
    setSelectedId(cleaned.id);
    setDraft(cleaned);
    showToast(isCreatingNew ? `Added "${cleanName}" to this game` : `Saved "${cleanName}" for this game`);
  };

  const executeSaveToLibrary = async (overwrite: boolean, targetId?: string) => {
    const cleanName = (draft.name || '').trim();
    if (!cleanName) {
      showToast('Please enter a character name first', 'err');
      return;
    }
    try {
      const { saved, library: nextLib } = await saveCustomCharacterToLibrary(
        {
          ...draft,
          name: cleanName,
          ability: (draft.ability || '').trim(),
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
    if (!(draft.name || '').trim()) {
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
    const currentReminders = draft.reminders || [];
    if (!currentReminders.some((r) => r.toLowerCase() === val.toLowerCase())) {
      setDraft((prev) => ({ ...prev, reminders: [...(prev.reminders || []), val] }));
    }
    setNewReminder('');
  };

  const handleRevertCurrent = () => {
    if (!selectedId || !editedSet.has(selectedId)) return;
    const orig = editedBaseRoles?.[selectedId];
    onRevertRole(selectedId);
    if (orig) {
      setDraft(cloneRoleForDraft(orig));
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
  const reminders = draft.reminders || [];

  return (
    <div
      className="mce-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mce-modal" role="dialog" aria-modal="true" aria-label="Mini Character Editor">
        {/* Header */}
        <div className="mce-header">
          <div className="mce-header-info">
            <div className="mce-header-title-row">
              <h2 className="mce-title">Mini Character Editor</h2>
              <span className="mce-scope-pill">Current Game Only</span>
            </div>
            <p className="mce-subtitle">
              Edit roles on this script, invent custom characters, or load and save characters with your Custom Library without leaving the game.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-sm btn-icon"
            aria-label="Close Mini Character Editor"
          >
            <X size={16} />
          </button>
        </div>

        {/* Main Body */}
        <div className="mce-body">
          {/* Left Rail: Active Game Roles + Library Quick Load */}
          <aside className="mce-sidebar">
            <div className="mce-sidebar-controls">
              <div className="mce-sidebar-top">
                <span className="mce-section-label">Game Roles ({roles.length})</span>
                <div className="mce-sidebar-actions">
                  <button
                    type="button"
                    onClick={() => setShowLibraryDrawer((v) => !v)}
                    className={`btn btn-sm ${showLibraryDrawer ? 'btn-brass' : ''}`}
                    title="Load a saved character from your Custom Library"
                  >
                    <BookOpen size={12} />
                    <span>Library ({library.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={startNewRole}
                    className="btn btn-sm btn-brass"
                  >
                    <Plus size={12} />
                    <span>New</span>
                  </button>
                </div>
              </div>

              {/* Load From Custom Library Drawer */}
              {showLibraryDrawer && (
                <div className="mce-lib-drawer">
                  <div className="mce-lib-drawer-head">
                    <span>Load from Custom Library</span>
                    <button
                      type="button"
                      onClick={() => setShowLibraryDrawer(false)}
                      className="btn btn-sm btn-icon"
                      aria-label="Close library drawer"
                      style={{ minWidth: 24, minHeight: 24, padding: '0.18rem' }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={librarySearch}
                    onChange={(e) => setLibrarySearch(e.target.value)}
                    placeholder="Search saved characters..."
                    className="mce-input"
                  />
                  <div className="mce-lib-list">
                    {libraryLoading ? (
                      <div className="mce-lib-empty">Loading library...</div>
                    ) : filteredLibrary.length === 0 ? (
                      <div className="mce-lib-empty">
                        {library.length === 0
                          ? 'No saved custom characters yet. Edit or create a role and click "Save to Library".'
                          : 'No saved characters match your search.'}
                      </div>
                    ) : (
                      filteredLibrary.map((c) => {
                        const alreadyInGame = roles.some((r) => r.id === c.id);
                        return (
                          <div key={c.id} className="mce-lib-item">
                            <div className="mce-lib-item-info">
                              <TokenGlyph
                                iconKey={c.iconKey || 'eye'}
                                size={14}
                                style={{ color: TEAM_COLORS[c.team], flexShrink: 0 }}
                              />
                              <div style={{ minWidth: 0 }}>
                                <div className="mce-lib-item-name">{c.name}</div>
                                <div className="mce-lib-item-team" style={{ color: TEAM_COLORS[c.team] }}>
                                  {TEAM_LABELS[c.team]}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleLoadFromLibrary(c)}
                              className={`btn btn-sm ${alreadyInGame ? '' : 'btn-brass'}`}
                              style={{ flexShrink: 0, padding: '0.2rem 0.5rem', fontSize: '0.7rem' }}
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
              <div className="mce-search-wrap">
                <Search size={13} className="mce-search-icon" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter active game roles..."
                  className="mce-input has-icon"
                />
              </div>

              {/* Team Filter Pills */}
              <div className="mce-team-pills">
                <button
                  type="button"
                  onClick={() => setTeamFilter('all')}
                  className={`mce-team-pill ${teamFilter === 'all' ? 'is-all-active' : ''}`}
                >
                  All
                </button>
                {TEAMS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTeamFilter(t)}
                    className="mce-team-pill"
                    style={
                      teamFilter === t
                        ? {
                            background: `${TEAM_COLORS[t]}28`,
                            color: TEAM_COLORS[t],
                            borderColor: TEAM_COLORS[t],
                            fontWeight: 600,
                          }
                        : undefined
                    }
                  >
                    <span className="team-dot" style={{ width: 6, height: 6, background: TEAM_COLORS[t] }} />
                    {TEAM_LABELS[t]}
                  </button>
                ))}
              </div>
            </div>

            {/* Active Role List */}
            <div className="mce-role-list">
              {filteredRoles.length === 0 ? (
                <div className="mce-lib-empty" style={{ padding: '1.2rem' }}>
                  No roles match your filter.
                </div>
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
                      className={`mce-role-row ${selected ? 'is-selected' : ''}`}
                    >
                      <span
                        className="mce-role-glyph"
                        style={{ borderColor: TEAM_COLORS[r.team], background: `${TEAM_COLORS[r.team]}18` }}
                      >
                        <TokenGlyph iconKey={r.iconKey || 'eye'} size={14} style={{ color: TEAM_COLORS[r.team] }} />
                      </span>
                      <div className="mce-role-meta">
                        <div className="mce-role-name-row">
                          <span className="mce-role-name">{r.name}</span>
                          {isCu && <span className="mce-tag mce-tag-custom">Custom</span>}
                          {isEd && <span className="mce-tag mce-tag-edited">Edited</span>}
                        </div>
                        <div className="mce-role-ability">{r.ability || 'No ability text'}</div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Roster Footer */}
            <div className="mce-sidebar-footer">
              <span>
                {editedSet.size} edited, {customSet.size} custom
              </span>
              {totalChanges > 0 && !confirmRevertAll && (
                <button
                  type="button"
                  onClick={() => setConfirmRevertAll(true)}
                  className="mce-link-btn"
                >
                  Revert all
                </button>
              )}
              {confirmRevertAll && (
                <div className="mce-banner-actions">
                  <button
                    type="button"
                    onClick={() => setConfirmRevertAll(false)}
                    className="btn btn-sm"
                    style={{ padding: '0.18rem 0.45rem', fontSize: '0.7rem' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleRevertAll}
                    className="btn btn-sm btn-danger"
                    style={{ padding: '0.18rem 0.45rem', fontSize: '0.7rem' }}
                  >
                    Confirm
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Right Pane: Live Token Preview + Editor Form */}
          <form onSubmit={handleSaveToGame} className="mce-form">
            {/* Live Preview Strip */}
            <div className="mce-preview-strip">
              <div style={{ flexShrink: 0 }}>
                <RoleIcon
                  role={{ ...draft, name: (draft.name || '').trim() || 'Unnamed' }}
                  diameter={74}
                  showName
                />
              </div>
              <div className="mce-preview-info">
                <div className="mce-preview-title-row">
                  <span className="mce-preview-name">
                    {(draft.name || '').trim() || 'Unnamed Character'}
                  </span>
                  <span
                    className="mce-tag"
                    style={{
                      background: `${TEAM_COLORS[draft.team]}22`,
                      color: TEAM_COLORS[draft.team],
                      border: `1px solid ${TEAM_COLORS[draft.team]}55`,
                    }}
                  >
                    {TEAM_LABELS[draft.team]}
                  </span>
                  {isCreatingNew && <span className="mce-tag mce-tag-custom">New Character</span>}
                  {activeIsCustom && <span className="mce-tag mce-tag-custom">Custom for This Game</span>}
                  {activeIsEdited && <span className="mce-tag mce-tag-edited">Edited for This Game</span>}
                  {libraryMatch && <span className="mce-tag mce-tag-library">In Custom Library</span>}
                </div>
                <p className="mce-preview-ability">
                  {(draft.ability || '').trim() || 'Describe this character ability below.'}
                </p>
                <div className="mce-preview-meta">
                  <span>{draft.firstNight > 0 ? `First Night #${draft.firstNight}` : 'No First Night'}</span>
                  <span>&bull;</span>
                  <span>{draft.otherNight > 0 ? `Other Nights #${draft.otherNight}` : 'No Other Nights'}</span>
                  {reminders.length > 0 && (
                    <>
                      <span>&bull;</span>
                      <span>Reminders: {reminders.join(', ')}</span>
                    </>
                  )}
                </div>
              </div>
              {activeIsEdited && (
                <button
                  type="button"
                  onClick={handleRevertCurrent}
                  className="btn btn-sm"
                  style={{ flexShrink: 0 }}
                  title="Restore original script definition"
                >
                  <RotateCcw size={12} />
                  <span>Revert</span>
                </button>
              )}
            </div>

            {/* Scrollable Form Fields */}
            <div className="mce-form-scroll">
              {/* Name & Team */}
              <div className="mce-grid-2">
                <div className="mce-field">
                  <label className="mce-label">Character Name</label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                    maxLength={40}
                    required
                    placeholder="e.g. Watchmaker"
                    className="mce-input"
                  />
                </div>
                <div className="mce-field">
                  <label className="mce-label">Team</label>
                  <div className="mce-team-grid">
                    {TEAMS.map((t) => {
                      const active = draft.team === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setDraft((prev) => ({ ...prev, team: t }))}
                          className="mce-team-btn"
                          style={
                            active
                              ? {
                                  background: `${TEAM_COLORS[t]}26`,
                                  borderColor: TEAM_COLORS[t],
                                  color: TEAM_COLORS[t],
                                  fontWeight: 600,
                                }
                              : undefined
                          }
                        >
                          <span
                            className="team-dot"
                            style={{ width: 7, height: 7, flexShrink: 0, background: TEAM_COLORS[t] }}
                          />
                          <span className="mce-team-btn-label">{TEAM_LABELS[t]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Ability Text */}
              <div className="mce-field">
                <label className="mce-label">Ability Text</label>
                <textarea
                  rows={3}
                  value={draft.ability}
                  onChange={(e) => setDraft((prev) => ({ ...prev, ability: e.target.value }))}
                  placeholder="Each night, choose a player: you learn..."
                  className="mce-input"
                  style={{ resize: 'vertical', lineHeight: 1.45 }}
                />
              </div>

              {/* Engraved Token Glyph Picker */}
              <div className="mce-field">
                <div className="mce-icon-header">
                  <label className="mce-label">Token Glyph</label>
                  <div className="mce-icon-filters">
                    <select
                      value={iconCategory}
                      onChange={(e) => setIconCategory(e.target.value as 'all' | IconCategory)}
                      className="mce-select"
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
                      className="mce-input"
                      style={{ width: 132, padding: '0.26rem 0.55rem', fontSize: '0.74rem' }}
                    />
                  </div>
                </div>
                <div className="mce-icon-grid">
                  {filteredIcons.map((ic) => {
                    const active = draft.iconKey === ic.key;
                    return (
                      <button
                        key={ic.key}
                        type="button"
                        title={ic.label}
                        onClick={() => setDraft((prev) => ({ ...prev, iconKey: ic.key }))}
                        className={`mce-icon-btn ${active ? 'is-active' : ''}`}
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
              <div className="mce-reminders-setup-grid">
                <div className="mce-field">
                  <label className="mce-label">Reminder Tokens</label>
                  <div className="mce-reminder-chips">
                    {reminders.length === 0 ? (
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        No reminder tokens
                      </span>
                    ) : (
                      reminders.map((rem, idx) => (
                        <span key={`${rem}-${idx}`} className="mce-reminder-chip">
                          <span>{rem}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                reminders: (prev.reminders || []).filter((_, i) => i !== idx),
                              }))
                            }
                            className="mce-chip-remove"
                            aria-label={`Remove reminder ${rem}`}
                          >
                            &times;
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                  <div className="mce-reminder-add-row">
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
                      className="mce-input"
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      onClick={handleAddReminder}
                      className="btn btn-sm"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="mce-field">
                  <label className="mce-label">Setup</label>
                  <label className="mce-setup-card">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.setup)}
                      onChange={(e) => setDraft((prev) => ({ ...prev, setup: e.target.checked }))}
                    />
                    <span>
                      <span style={{ fontWeight: 600, display: 'block', color: 'var(--text-primary)' }}>
                        Modifies Setup
                      </span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Flags role in Custom Bag
                      </span>
                    </span>
                  </label>
                </div>
              </div>

              {/* Night Order Section */}
              <div className="mce-night-card">
                <button
                  type="button"
                  onClick={() => setNightOpen((v) => !v)}
                  className="mce-night-toggle"
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    {nightOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    Night Order &amp; ST Wake Prompts
                  </span>
                  <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: '0.72rem' }}>
                    {draft.firstNight > 0 ? `N1 #${draft.firstNight}` : 'No N1'} /{' '}
                    {draft.otherNight > 0 ? `Other #${draft.otherNight}` : 'No Other'}
                  </span>
                </button>
                {nightOpen && (
                  <div className="mce-night-body">
                    <div className="mce-night-col">
                      <div className="mce-night-col-head">
                        <label className="mce-night-check">
                          <input
                            type="checkbox"
                            checked={draft.firstNight > 0}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                firstNight: e.target.checked ? prev.firstNight || 20 : 0,
                              }))
                            }
                          />
                          Wakes First Night
                        </label>
                        <div className="mce-night-num-wrap">
                          <span>#</span>
                          <NumberStepper
                            compact
                            min={1}
                            max={999}
                            disabled={draft.firstNight <= 0}
                            value={draft.firstNight > 0 ? draft.firstNight : ''}
                            ariaLabel="First Night Order"
                            onChange={(next) =>
                              setDraft((prev) => ({
                                ...prev,
                                firstNight: Math.max(1, next),
                              }))
                            }
                          />
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        disabled={draft.firstNight <= 0}
                        value={draft.firstNightReminder}
                        onChange={(e) => setDraft((prev) => ({ ...prev, firstNightReminder: e.target.value }))}
                        placeholder="ST wake prompt for First Night..."
                        className="mce-input"
                        style={{ resize: 'none' }}
                      />
                    </div>

                    <div className="mce-night-col">
                      <div className="mce-night-col-head">
                        <label className="mce-night-check">
                          <input
                            type="checkbox"
                            checked={draft.otherNight > 0}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                otherNight: e.target.checked ? prev.otherNight || 20 : 0,
                              }))
                            }
                          />
                          Wakes Other Nights
                        </label>
                        <div className="mce-night-num-wrap">
                          <span>#</span>
                          <NumberStepper
                            compact
                            min={1}
                            max={999}
                            disabled={draft.otherNight <= 0}
                            value={draft.otherNight > 0 ? draft.otherNight : ''}
                            ariaLabel="Other Nights Order"
                            onChange={(next) =>
                              setDraft((prev) => ({
                                ...prev,
                                otherNight: Math.max(1, next),
                              }))
                            }
                          />
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        disabled={draft.otherNight <= 0}
                        value={draft.otherNightReminder}
                        onChange={(e) => setDraft((prev) => ({ ...prev, otherNightReminder: e.target.value }))}
                        placeholder="ST wake prompt for Other Nights..."
                        className="mce-input"
                        style={{ resize: 'none' }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Inline Overwrite vs Save as New Bar */}
            {pendingOverwriteMatch && (
              <div className="mce-banner mce-banner-warn">
                <span>
                  <strong>&ldquo;{pendingOverwriteMatch.name}&rdquo;</strong> is already in your Custom Library. Overwrite it or save as a new character?
                </span>
                <div className="mce-banner-actions">
                  <button
                    type="button"
                    onClick={() => setPendingOverwriteMatch(null)}
                    className="btn btn-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void executeSaveToLibrary(false)}
                    className="btn btn-sm btn-brass"
                  >
                    Save as New
                  </button>
                  <button
                    type="button"
                    onClick={() => void executeSaveToLibrary(true, pendingOverwriteMatch.id)}
                    className="btn btn-sm btn-primary"
                  >
                    Overwrite Existing
                  </button>
                </div>
              </div>
            )}

            {/* Inline Delete Confirmation Bar */}
            {confirmDelete && (
              <div className="mce-banner mce-banner-danger">
                <span>Remove this custom character from the current game? Any assigned seats will be cleared.</span>
                <div className="mce-banner-actions">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="btn btn-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteCurrent}
                    className="btn btn-sm btn-danger"
                  >
                    Remove from Game
                  </button>
                </div>
              </div>
            )}

            {/* Footer Action Bar */}
            <div className="mce-footer">
              <div className="mce-footer-left">
                {activeIsCustom && !confirmDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="btn btn-sm btn-danger"
                  >
                    <Trash2 size={12} />
                    <span>Remove</span>
                  </button>
                )}
                {toast && (
                  <span className={`mce-toast ${toast.kind === 'err' ? 'is-err' : 'is-ok'}`}>
                    {toast.kind === 'ok' && <Check size={13} />}
                    {toast.text}
                  </span>
                )}
              </div>

              <div className="mce-footer-right">
                <button
                  type="button"
                  onClick={handleClickSaveToLibrary}
                  className="btn btn-sm btn-brass"
                >
                  <Sparkles size={12} />
                  <span>Save to Library</span>
                </button>
                <button type="submit" className="btn btn-sm btn-primary">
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
