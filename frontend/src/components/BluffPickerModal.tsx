import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Send, Shuffle, Sparkles, Trash2, X } from 'lucide-react';
import type { Player, Role } from '../types/game';
import { GrimMinimizedPill, GrimPeekButton, useGrimPeek } from './GrimPeekControls';
import { RoleIcon, TEAM_COLORS, TEAM_LABELS } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';

interface Props {
  open: boolean;
  roles: Role[];
  players: Player[];
  currentBluffs: string[];
  onClose: () => void;
  onSave: (payload: {
    bluffs: string[];
    targetIds: string[];
    title?: string;
    body?: string;
  }) => void;
}

export const BluffPickerModal: React.FC<Props> = ({
  open,
  roles,
  players,
  currentBluffs,
  onClose,
  onSave,
}) => {
  const roleMap = useMemo(() => new Map<string, Role>(roles.map((r) => [r.id, r])), [roles]);
  const goodRoles = useMemo(
    () => roles.filter((r) => r.team === 'citizen' || r.team === 'stranger'),
    [roles]
  );

  const inPlayMap = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of players) {
      if (p.roleId) map.set(p.roleId, p);
    }
    return map;
  }, [players]);

  const sortedRecipients = useMemo(() => {
    const teamRank = (p: Player) => {
      const team = p.roleId ? roleMap.get(p.roleId)?.team : undefined;
      if (team === 'fiend') return 0;
      if (team === 'accomplice') return 1;
      return 2;
    };
    return [...players].sort((a, b) => teamRank(a) - teamRank(b) || a.seat - b.seat);
  }, [players, roleMap]);

  const [selectedBluffs, setSelectedBluffs] = useState<string[]>([]);
  const [slotCount, setSlotCount] = useState(3);
  const [allowInPlay, setAllowInPlay] = useState(false);
  const [recipientIds, setRecipientIds] = useState<string[]>([]);
  const wasOpenRef = useRef(false);
  const recipientsTouchedRef = useRef(false);
  const grimPeek = useGrimPeek(open, true);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      recipientsTouchedRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      const valid = currentBluffs.filter((id) => roleMap.has(id));
      setSelectedBluffs(valid);
      setSlotCount(Math.max(3, valid.length));
      setAllowInPlay(false);
    }

    // Auto-select seated Fiend(s) as default recipients until the Storyteller edits them manually
    if (!recipientsTouchedRef.current) {
      const fiends = players
        .filter((p) => p.roleId && roleMap.get(p.roleId)?.team === 'fiend')
        .map((p) => p.id);
      if (fiends.length > 0) {
        setRecipientIds(fiends);
      }
    }
  }, [open, currentBluffs, players, roleMap]);

  if (!open) return null;

  const toggleBluff = (roleId: string) => {
    setSelectedBluffs((prev) => {
      if (prev.includes(roleId)) {
        return prev.filter((id) => id !== roleId);
      }
      if (prev.length >= slotCount) {
        return prev;
      }
      return [...prev, roleId];
    });
  };

  const removeSlot = (index: number) => {
    setSelectedBluffs((prev) => prev.filter((_, idx) => idx !== index));
  };

  const randomizeBluffs = () => {
    const pool = goodRoles.filter((r) => allowInPlay || !inPlayMap.has(r.id));
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setSelectedBluffs(shuffled.slice(0, slotCount).map((r) => r.id));
  };

  const toggleRecipient = (playerId: string) => {
    recipientsTouchedRef.current = true;
    setRecipientIds((prev) =>
      prev.includes(playerId) ? prev.filter((id) => id !== playerId) : [...prev, playerId]
    );
  };

  const handleSaveAndSend = () => {
    onSave({
      bluffs: selectedBluffs,
      targetIds: recipientIds,
      title: 'Your Fiend Bluffs',
      body: 'These Good roles are not in play:',
    });
    onClose();
  };

  const handleSaveOnly = () => {
    onSave({
      bluffs: selectedBluffs,
      targetIds: [],
    });
    onClose();
  };

  if (grimPeek.minimized) {
    return (
      <GrimMinimizedPill
        title={`Fiend Bluffs · ${selectedBluffs.length} picked`}
        subtitle="Click to restore"
        icon={<Sparkles size={14} />}
        offsetBottomPx={68}
        onRestore={() => grimPeek.setMinimized(false)}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="modal-backdrop" style={grimPeek.backdropStyle} onClick={onClose}>
      <div
        className="modal-panel"
        style={{
          maxWidth: '980px',
          width: 'min(980px, 96vw)',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          borderColor: 'var(--border-brass)',
          overflow: 'hidden',
          ...grimPeek.panelStyle,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
            paddingBottom: '0.65rem',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div style={grimPeek.contentStyle}>
            <div style={{ fontSize: '0.68rem', color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Storyteller Grimoire · Bluff Selection &amp; Delivery
            </div>
            <h2 className="display-title" style={{ margin: '0.15rem 0 0', fontSize: '1.25rem', color: '#f2e6cf' }}>
              Fiend Bluffs
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <GrimPeekButton
              peeking={grimPeek.peeking}
              onPeekChange={grimPeek.setPeeking}
              onMinimize={() => grimPeek.setMinimized(true)}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', ...grimPeek.contentStyle }}>
            <button type="button" className="btn btn-sm" onClick={randomizeBluffs}>
              <Shuffle size={13} /> Randomize {slotCount}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setSelectedBluffs([])}
              disabled={selectedBluffs.length === 0}
            >
              <Trash2 size={13} /> Clear
            </button>
            <button type="button" className="btn btn-sm" onClick={onClose} title="Close">
              <X size={15} />
            </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', flex: 1, minHeight: 0, overflow: 'hidden', ...grimPeek.contentStyle }}>
        {/* Body */}
        <div
          style={{
            overflowY: 'auto',
            flex: 1,
            display: 'grid',
            gridTemplateColumns: 'minmax(270px, 1fr) minmax(0, 1.7fr)',
            gap: '0.9rem',
            alignItems: 'start',
          }}
        >
          {/* Left: Slots, Recipients & Live Preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minWidth: 0 }}>
            <div className="card" style={{ padding: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: '#e6cfa3', fontWeight: 700 }}>
                  Selected Bluffs ({selectedBluffs.length}/{slotCount})
                </span>
                {slotCount < 5 && (
                  <button
                    type="button"
                    onClick={() => setSlotCount((c) => Math.min(5, c + 1))}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#c49852',
                      fontSize: '0.72rem',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.2rem',
                    }}
                  >
                    <Plus size={12} /> Add Slot
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {Array.from({ length: slotCount }).map((_, idx) => {
                  const rid = selectedBluffs[idx];
                  const role = rid ? roleMap.get(rid) : undefined;
                  if (!role) {
                    return (
                      <div
                        key={idx}
                        style={{
                          padding: '0.45rem 0.6rem',
                          borderRadius: '6px',
                          border: '1px dashed rgba(196, 152, 82, 0.35)',
                          background: 'rgba(15, 11, 8, 0.5)',
                          fontSize: '0.76rem',
                          color: '#8f7b60',
                          display: 'flex',
                          justifyContent: 'space-between',
                        }}
                      >
                        <span>Bluff Slot {idx + 1}</span>
                        <span>Click a Good role &rarr;</span>
                      </div>
                    );
                  }
                  const holder = inPlayMap.get(role.id);
                  return (
                    <div
                      key={role.id}
                      style={{
                        padding: '0.45rem 0.6rem',
                        borderRadius: '6px',
                        border: `1px solid ${TEAM_COLORS[role.team]}`,
                        background: 'rgba(26, 20, 15, 0.9)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.45rem',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <RoleTooltip role={role} showStorytellerMeta>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', fontWeight: 600, color: '#f5e7ca', cursor: 'help' }}>
                            <RoleIcon role={role} size={18} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {role.name}
                            </span>
                          </div>
                        </RoleTooltip>
                        {holder && (
                          <div style={{ fontSize: '0.68rem', color: '#f2b866', marginTop: '0.15rem' }}>
                            In play: Seat {holder.seat} ({holder.name})
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeSlot(idx)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#b8a282',
                          cursor: 'pointer',
                          fontSize: '0.72rem',
                          flexShrink: 0,
                        }}
                      >
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Recipient Selector */}
              <div style={{ paddingTop: '0.55rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
                  <span style={{ color: '#e6cfa3', fontWeight: 600 }}>Send Private Card To</span>
                  <span style={{ color: '#9d8a6d', fontSize: '0.7rem' }}>{recipientIds.length} selected</span>
                </div>

                {sortedRecipients.length === 0 ? (
                  <div style={{ fontSize: '0.74rem', color: '#8f7b60' }}>No seated players yet.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', maxHeight: '160px', overflowY: 'auto' }}>
                    {sortedRecipients.map((p) => {
                      const r = p.roleId ? roleMap.get(p.roleId) : undefined;
                      const checked = recipientIds.includes(p.id);
                      return (
                        <label
                          key={p.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.45rem',
                            padding: '0.32rem 0.5rem',
                            borderRadius: '6px',
                            background: 'rgba(15, 11, 8, 0.65)',
                            border: checked ? '1px solid var(--border-brass)' : '1px solid var(--border-subtle)',
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRecipient(p.id)}
                            />
                            <span style={{ color: '#f2e2c2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {p.seat}. {p.name}
                            </span>
                          </span>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              color: r ? TEAM_COLORS[r.team] : '#8f7b60',
                              flexShrink: 0,
                            }}
                          >
                            {r ? r.name : 'Unassigned'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', paddingTop: '0.35rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveAndSend}
                  disabled={selectedBluffs.length === 0 || recipientIds.length === 0}
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <Send size={13} /> Save &amp; Send Bluffs ({recipientIds.length})
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={handleSaveOnly}
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  Save to Grimoire Only
                </button>
              </div>
            </div>

            {/* Fiend Notice Preview */}
            <div className="card" style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ fontSize: '0.7rem', color: '#c49852', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                Player Card Preview
              </div>
              <div
                style={{
                  padding: '0.6rem',
                  borderRadius: '6px',
                  background: 'rgba(12, 9, 7, 0.78)',
                  border: '1px solid var(--border-subtle)',
                  textAlign: 'center',
                }}
              >
                <div className="display-title" style={{ fontSize: '0.88rem', color: '#f3d89c' }}>
                  Your Fiend Bluffs
                </div>
                <div style={{ fontSize: '0.74rem', color: '#b5a284', margin: '0.2rem 0 0.5rem' }}>
                  These Good roles are not in play:
                </div>
                {selectedBluffs.length === 0 ? (
                  <div style={{ fontSize: '0.74rem', color: '#8a765c', fontStyle: 'italic' }}>
                    Pick bluff roles to preview the player card.
                  </div>
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {selectedBluffs.map((id) => {
                      const r = roleMap.get(id);
                      if (!r) return null;
                      return (
                        <RoleTooltip key={id} role={r} showStorytellerMeta>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', cursor: 'help' }}>
                            <RoleIcon role={r} diameter={46} showName />
                            <span style={{ fontSize: '0.7rem', color: '#f2e2c2' }}>{r.name}</span>
                          </div>
                        </RoleTooltip>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Good Roles Grid */}
          <div className="card" style={{ padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', minWidth: 0 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                flexWrap: 'wrap',
                paddingBottom: '0.5rem',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div>
                <div className="display-title" style={{ fontSize: '0.96rem', color: '#f2dfb8' }}>
                  Choose Good Roles
                </div>
                <div style={{ fontSize: '0.74rem', color: '#9d8a6d' }}>
                  Out-of-play roles are highlighted as safe bluffs.
                </div>
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.76rem', color: '#cbb68d', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={allowInPlay}
                  onChange={(e) => setAllowInPlay(e.target.checked)}
                />
                Allow selecting In-Play roles
              </label>
            </div>

            {(['citizen', 'stranger'] as const).map((team) => {
              const list = goodRoles.filter((r) => r.team === team);
              if (list.length === 0) return null;
              const outOfPlayCount = list.filter((r) => !inPlayMap.has(r.id)).length;
              return (
                <div key={team} style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem' }}>
                    <span style={{ color: TEAM_COLORS[team], fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                      {team === 'citizen' ? 'Citizens' : 'Strangers'}
                    </span>
                    <span style={{ color: '#9d8a6d' }}>{outOfPlayCount} out of play</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: '0.45rem' }}>
                    {list.map((role) => {
                      const holder = inPlayMap.get(role.id);
                      const isSelected = selectedBluffs.includes(role.id);
                      const disabled = Boolean(holder) && !allowInPlay && !isSelected;
                      const full = selectedBluffs.length >= slotCount && !isSelected;
                      return (
                        <button
                          key={role.id}
                          type="button"
                          disabled={disabled || full}
                          onClick={() => toggleBluff(role.id)}
                          style={{
                            textAlign: 'left',
                            padding: '0.48rem 0.58rem',
                            borderRadius: '8px',
                            border: isSelected
                              ? `1.5px solid ${TEAM_COLORS[role.team]}`
                              : '1px solid var(--border-subtle)',
                            background: isSelected
                              ? 'rgba(196, 152, 82, 0.16)'
                              : 'rgba(18, 13, 10, 0.72)',
                            opacity: disabled ? 0.42 : full ? 0.65 : 1,
                            cursor: disabled || full ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.25rem',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem' }}>
                            <RoleTooltip role={role} showStorytellerMeta style={{ minWidth: 0 }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.38rem', fontSize: '0.8rem', fontWeight: 600, color: '#f5e7ca', minWidth: 0 }}>
                                <RoleIcon role={role} size={17} />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {role.name}
                                </span>
                              </span>
                            </RoleTooltip>
                            {isSelected ? (
                              <span
                                style={{
                                  fontSize: '0.66rem',
                                  padding: '0.05rem 0.35rem',
                                  borderRadius: '4px',
                                  background: '#c49852',
                                  color: '#1a120c',
                                  fontWeight: 700,
                                  flexShrink: 0,
                                }}
                              >
                                Bluff
                              </span>
                            ) : holder ? (
                              <span
                                style={{
                                  fontSize: '0.66rem',
                                  padding: '0.05rem 0.35rem',
                                  borderRadius: '4px',
                                  background: 'rgba(130, 82, 52, 0.3)',
                                  border: '1px solid rgba(130, 82, 52, 0.55)',
                                  color: '#cfb291',
                                  flexShrink: 0,
                                }}
                              >
                                In Play
                              </span>
                            ) : (
                              <span style={{ fontSize: '0.66rem', color: '#9de6b8', flexShrink: 0 }}>Safe</span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.7rem', color: '#a8967a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {holder
                              ? `Seat ${holder.seat} (${holder.name}) - ${TEAM_LABELS[role.team]}`
                              : role.ability}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
