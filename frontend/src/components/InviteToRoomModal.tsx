import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, Check, Search, UserPlus, X } from 'lucide-react';
import { getInitials } from '../utils/initials';

export interface RoomInviteTarget {
  id: string;
  name: string;
}

interface Props {
  open: boolean;
  roomLabel: string;
  subtitle?: string;
  targets: RoomInviteTarget[];
  alreadyInRoomIds?: Set<string>;
  onInvite: (targetId: string) => void;
  onClose: () => void;
}

export const InviteToRoomModal: React.FC<Props> = ({
  open,
  roomLabel,
  subtitle,
  targets,
  alreadyInRoomIds,
  onInvite,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [invitedIds, setInvitedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (open) {
      setSearch('');
      setInvitedIds(new Set());
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return targets.filter((t) => !q || t.name.toLowerCase().includes(q));
  }, [targets, search]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{
          maxWidth: '460px',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: '999px',
                background: 'var(--accent-brass-dim)',
                border: '1px solid var(--border-brass)',
                color: '#f3d89c',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <UserPlus size={15} />
            </span>
            <div>
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.15rem', color: '#f2e6cf' }}>
                {roomLabel}
              </h2>
              <p className="serif-body" style={{ margin: '0.12rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {subtitle || 'Ring a player or Storyteller to join this voice and video room.'}
              </p>
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close invite modal">
            <X size={15} />
          </button>
        </div>

        {targets.length > 5 && (
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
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
              className="input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search players..."
              autoFocus
              style={{ width: '100%', paddingLeft: '2rem', fontSize: '0.82rem' }}
            />
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.4rem',
            maxHeight: '320px',
            overflowY: 'auto',
            paddingRight: '0.15rem',
          }}
        >
          {filtered.length === 0 ? (
            <div
              style={{
                padding: '1.1rem',
                textAlign: 'center',
                fontSize: '0.82rem',
                color: 'var(--text-muted)',
                fontStyle: 'italic',
              }}
            >
              {targets.length === 0 ? 'No one else is available to invite right now.' : 'No matching players found.'}
            </div>
          ) : (
            filtered.map((target) => {
              const inRoom = Boolean(alreadyInRoomIds?.has(target.id));
              const invited = invitedIds.has(target.id);
              return (
                <div
                  key={target.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    padding: '0.48rem 0.65rem',
                    borderRadius: '9px',
                    background: 'var(--bg-elevated)',
                    border: `1px solid ${invited ? 'rgba(126, 168, 116, 0.45)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                    <span
                      className="display-title"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: '999px',
                        background: 'radial-gradient(circle at 35% 30%, var(--pod-avatar-top), var(--pod-avatar-bottom))',
                        border: '1px solid var(--border-brass)',
                        color: 'var(--text-primary)',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        display: 'grid',
                        placeItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {getInitials(target.name)}
                    </span>
                    <span
                      style={{
                        fontSize: '0.84rem',
                        fontWeight: 600,
                        color: '#efe5d1',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {target.name}
                    </span>
                  </div>

                  {inRoom ? (
                    <span className="badge" style={{ fontSize: '0.68rem', color: '#a5c79b' }}>
                      In room
                    </span>
                  ) : invited ? (
                    <span
                      className="badge"
                      style={{
                        fontSize: '0.7rem',
                        color: '#a5c79b',
                        background: 'var(--accent-sage-dim)',
                        borderColor: 'rgba(126, 168, 116, 0.45)',
                      }}
                    >
                      <Check size={11} /> Invited
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ fontSize: '0.74rem', padding: '0.26rem 0.62rem', flexShrink: 0 }}
                      onClick={() => {
                        onInvite(target.id);
                        setInvitedIds((prev) => {
                          const next = new Set(prev);
                          next.add(target.id);
                          return next;
                        });
                      }}
                    >
                      <BellRing size={12} /> Invite
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.25rem', borderTop: '1px solid var(--border-subtle)' }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
