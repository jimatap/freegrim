import React, { useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw, Search, Tag, X } from 'lucide-react';
import type { Role, TeamType, UserSession } from '../types/game';
import { RoleIcon, TEAM_COLORS, TEAM_LABELS } from './RoleIcon';

const TEAM_ORDER: TeamType[] = ['citizen', 'stranger', 'accomplice', 'fiend', 'wanderer', 'myth'];

interface Props {
  open: boolean;
  onClose: () => void;
  /** Un-aliased base roles for the current table (script roles + custom/platform wanderers). */
  rawRoles: Role[];
  /** Current active table role aliases (roleId -> custom display name). */
  tableAliases?: Record<string, string>;
  user: UserSession | null;
  onSave: (nextAliases: Record<string, string>, saveToAccount: boolean) => Promise<void> | void;
}

export const QuickRenameModal: React.FC<Props> = ({
  open,
  onClose,
  rawRoles,
  tableAliases,
  user,
  onSave,
}) => {
  const canSaveToAccount = Boolean(user && !user.isGuest);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState<'all' | TeamType>('all');
  const [saveToAccount, setSaveToAccount] = useState(canSaveToAccount);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDrafts({ ...(tableAliases || {}) });
    setSearch('');
    setTeamFilter('all');
    setSaveToAccount(Boolean(user && !user.isGuest));
    setSaving(false);
  }, [open, tableAliases, user]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  const presentTeams = useMemo(() => {
    const set = new Set<TeamType>();
    for (const r of rawRoles) set.add(r.team);
    return TEAM_ORDER.filter((t) => set.has(t));
  }, [rawRoles]);

  const sortedRoles = useMemo(() => {
    const orderIdx = (t: TeamType) => {
      const idx = TEAM_ORDER.indexOf(t);
      return idx === -1 ? 99 : idx;
    };
    return [...rawRoles].sort((a, b) => {
      const diff = orderIdx(a.team) - orderIdx(b.team);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });
  }, [rawRoles]);

  const filteredRoles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedRoles.filter((r) => {
      if (teamFilter !== 'all' && r.team !== teamFilter) return false;
      if (!q) return true;
      const custom = (drafts[r.id] || '').toLowerCase();
      return (
        r.name.toLowerCase().includes(q) ||
        custom.includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [sortedRoles, teamFilter, search, drafts]);

  const roleDefaultNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rawRoles) map.set(r.id, r.name);
    return map;
  }, [rawRoles]);

  const cleanedDrafts = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [id, rawVal] of Object.entries(drafts)) {
      const val = rawVal.trim();
      const def = roleDefaultNameById.get(id);
      if (val && val !== def) {
        out[id] = val.slice(0, 48);
      }
    }
    return out;
  }, [drafts, roleDefaultNameById]);

  const hasChanges = useMemo(() => {
    const base = tableAliases || {};
    const keys = new Set([...Object.keys(base), ...Object.keys(cleanedDrafts)]);
    for (const k of keys) {
      if ((base[k] || '').trim() !== (cleanedDrafts[k] || '').trim()) {
        return true;
      }
    }
    return false;
  }, [tableAliases, cleanedDrafts]);

  if (!open) return null;

  const renamedCount = Object.keys(cleanedDrafts).length;

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(cleanedDrafts, canSaveToAccount && saveToAccount);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleResetAll = () => {
    const next = { ...drafts };
    for (const r of rawRoles) {
      delete next[r.id];
    }
    setDrafts(next);
  };

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 92 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="modal-card"
        style={{
          width: 'min(760px, 95vw)',
          maxHeight: 'min(86vh, 760px)',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Quick Rename Characters"
      >
        {/* Header */}
        <div
          style={{
            padding: '0.95rem 1.2rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <Tag size={16} style={{ color: 'var(--accent-brass)', flexShrink: 0 }} />
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.15rem', color: '#f2e6cf' }}>
                Quick Rename Characters
              </h2>
              {renamedCount > 0 && (
                <span
                  className="badge"
                  style={{
                    fontSize: '0.68rem',
                    color: '#e6cfa3',
                    background: 'rgba(196, 152, 82, 0.14)',
                    borderColor: 'rgba(196, 152, 82, 0.35)',
                  }}
                >
                  {renamedCount} renamed
                </span>
              )}
            </div>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              Press Tab to move down the list. Leave a field blank to keep the default name.
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            style={{ padding: '0.35rem', borderRadius: '6px' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Search & Team Filters */}
        <div
          style={{
            padding: '0.7rem 1.2rem',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'rgba(18, 13, 10, 0.55)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.55rem',
          }}
        >
          <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 160 }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: '0.65rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search default or custom name..."
              style={{
                width: '100%',
                padding: '0.42rem 0.65rem 0.42rem 1.9rem',
                fontSize: '0.8rem',
                borderRadius: '7px',
                border: '1px solid var(--border-subtle)',
                background: 'rgba(14, 10, 8, 0.8)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setTeamFilter('all')}
              style={{
                padding: '0.28rem 0.6rem',
                borderRadius: '6px',
                fontSize: '0.72rem',
                fontWeight: 600,
                cursor: 'pointer',
                border: `1px solid ${teamFilter === 'all' ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                background: teamFilter === 'all' ? 'var(--accent-brass-dim)' : 'transparent',
                color: teamFilter === 'all' ? '#f5dfa4' : 'var(--text-secondary)',
              }}
            >
              All
            </button>
            {presentTeams.map((team) => {
              const active = teamFilter === team;
              return (
                <button
                  key={team}
                  type="button"
                  onClick={() => setTeamFilter(team)}
                  style={{
                    padding: '0.28rem 0.6rem',
                    borderRadius: '6px',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: `1px solid ${active ? TEAM_COLORS[team] : 'var(--border-subtle)'}`,
                    background: active ? 'rgba(255,255,255,0.06)' : 'transparent',
                    color: active ? TEAM_COLORS[team] : 'var(--text-secondary)',
                  }}
                >
                  {TEAM_LABELS[team]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Role List */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0.35rem 1.2rem',
          }}
        >
          {filteredRoles.length === 0 ? (
            <div style={{ padding: '2rem 1rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              No characters match your filter.
            </div>
          ) : (
            filteredRoles.map((role) => {
              const currentVal = drafts[role.id] ?? '';
              const isRenamed = Boolean(currentVal.trim() && currentVal.trim() !== role.name);
              return (
                <div
                  key={role.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.15fr) auto',
                    alignItems: 'center',
                    gap: '0.7rem',
                    padding: '0.5rem 0',
                    borderBottom: '1px solid rgba(212, 195, 160, 0.08)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                    <RoleIcon role={role} diameter={30} />
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          color: TEAM_COLORS[role.team],
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {role.name}
                      </div>
                      <div
                        style={{
                          fontSize: '0.68rem',
                          color: 'var(--text-muted)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {TEAM_LABELS[role.team]}
                      </div>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={currentVal}
                    maxLength={48}
                    placeholder={role.name}
                    aria-label={`Custom name for ${role.name}`}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDrafts((prev) => {
                        const next = { ...prev };
                        if (val) {
                          next[role.id] = val;
                        } else {
                          delete next[role.id];
                        }
                        return next;
                      });
                    }}
                    style={{
                      width: '100%',
                      padding: '0.4rem 0.65rem',
                      fontSize: '0.8rem',
                      borderRadius: '7px',
                      border: `1px solid ${isRenamed ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                      background: isRenamed ? 'rgba(196, 152, 82, 0.08)' : 'rgba(14, 10, 8, 0.72)',
                      color: 'var(--text-primary)',
                    }}
                  />

                  <button
                    type="button"
                    className="btn-ghost"
                    title="Reset to default name"
                    disabled={!currentVal}
                    onClick={() => {
                      setDrafts((prev) => {
                        const next = { ...prev };
                        delete next[role.id];
                        return next;
                      });
                    }}
                    style={{
                      padding: '0.32rem 0.5rem',
                      fontSize: '0.72rem',
                      opacity: currentVal ? 1 : 0.25,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                    }}
                  >
                    <RotateCcw size={12} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '0.85rem 1.2rem',
            borderTop: '1px solid var(--border-subtle)',
            background: 'rgba(18, 13, 10, 0.65)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          {canSaveToAccount ? (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                cursor: 'pointer',
                fontSize: '0.78rem',
                color: 'var(--text-primary)',
              }}
            >
              <input
                type="checkbox"
                checked={saveToAccount}
                onChange={(e) => setSaveToAccount(e.target.checked)}
              />
              <span>Save to my account</span>
            </label>
          ) : (
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              Applies to this table (sign in to save across tables)
            </span>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <button
              type="button"
              className="btn-ghost"
              onClick={handleResetAll}
              disabled={saving || renamedCount === 0}
              style={{ fontSize: '0.78rem', padding: '0.42rem 0.7rem' }}
            >
              Reset All
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={onClose}
              disabled={saving}
              style={{ fontSize: '0.78rem', padding: '0.42rem 0.75rem' }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handleSave}
              disabled={saving || (!hasChanges && !saveToAccount)}
              style={{
                fontSize: '0.78rem',
                padding: '0.45rem 0.9rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <Check size={14} />
              {saving ? 'Saving...' : 'Save & Apply'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
