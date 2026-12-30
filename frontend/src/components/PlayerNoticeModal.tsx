import React, { useEffect, useState } from 'react';
import { Check, Eye, Moon, Send, Sun, X } from 'lucide-react';
import type { Player, PlayerNotice, Role } from '../types/game';
import { HEARTH_SHADOW_THEMES } from '../utils/hearthShadow';
import { DeadVoteBadge, GravestoneMarker } from './DeadTokenMarkers';
import { ReminderTokenBadge } from './ReminderTokenBadge';
import { RoleIcon, TEAM_COLORS } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';

interface Props {
  notice: PlayerNotice | null;
  roles: Role[];
  players: Player[];
  hearthShadowMode?: boolean;
  onClose: () => void;
  onRespond?: (payload: {
    noticeId: string;
    playerIds?: string[];
    roleIds?: string[];
    choice?: string;
  }) => void;
}

export const PlayerNoticeModal: React.FC<Props> = ({ notice, roles, players, hearthShadowMode = false, onClose, onRespond }) => {
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [textReply, setTextReply] = useState('');

  useEffect(() => {
    setSelectedPlayerIds([]);
    setSelectedRoleIds([]);
    setTextReply('');
  }, [notice?.id]);

  if (!notice) return null;

  const roleMap = new Map<string, Role>(roles.map((r) => [r.id, r]));
  const playerMap = new Map<string, Player>(players.map((p) => [p.id, p]));
  const shownRoles = (notice.roleIds || []).map((id) => roleMap.get(id)).filter(Boolean) as Role[];
  const shownPlayers = (notice.playerIds || []).map((id) => playerMap.get(id)).filter(Boolean) as Player[];
  const isGrimoire = notice.kind === 'grimoire' && Boolean(notice.grimSeats && notice.grimSeats.length > 0);
  const grimSeats = notice.grimSeats || [];
  const seatCount = grimSeats.length;

  // Match TownCircle token sizing so seats never crowd even at 15 players.
  const tokenDiameter = seatCount <= 8 ? 64 : seatCount <= 11 ? 56 : seatCount <= 13 ? 50 : 44;
  const remDiscSize = seatCount <= 10 ? 24 : 20;
  const tokenRadiusPct = seatCount <= 8 ? 32 : seatCount <= 12 ? 34 : 35.5;
  const nameRadiusPct = seatCount <= 8 ? 44.5 : 46;
  const reminderRadiusPct = seatCount <= 8 ? 20.5 : seatCount <= 12 ? 22 : 23.5;

  const noticeSlot = notice.gameSlot === 'shadow' ? 'shadow' : 'hearth';
  const slotTheme = HEARTH_SHADOW_THEMES[noticeSlot];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{
          maxWidth: isGrimoire ? '820px' : '480px',
          width: isGrimoire ? 'min(820px, 96vw)' : undefined,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
          borderColor: hearthShadowMode ? slotTheme.border : 'var(--border-brass)',
          maxHeight: '92vh',
          overflowY: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {notice.kind === 'grimoire' ? (
              <Eye size={18} color={hearthShadowMode ? slotTheme.accent : '#c49852'} />
            ) : hearthShadowMode && noticeSlot === 'hearth' ? (
              <Sun size={18} color={slotTheme.accent} />
            ) : (
              <Moon size={18} color={hearthShadowMode ? slotTheme.accent : '#c49852'} />
            )}
            <div>
              <div style={{ fontSize: '0.68rem', color: hearthShadowMode ? slotTheme.bright : '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                {hearthShadowMode ? `${slotTheme.label} · ` : ''}Private Storyteller Card · Night {notice.night}
              </div>
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.25rem', color: '#f2e6cf' }}>
                {notice.title}
              </h2>
            </div>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {notice.message && (
          <div
            className="serif-body"
            style={{
              padding: '0.75rem 0.9rem',
              borderRadius: '8px',
              background: 'rgba(212, 195, 160, 0.08)',
              border: '1px solid var(--border-subtle)',
              fontSize: '1.08rem',
              lineHeight: 1.48,
              color: '#f2e6cf',
              textAlign: 'center',
            }}
          >
            {notice.message}
          </div>
        )}

        {shownRoles.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.9rem', flexWrap: 'wrap', padding: '0.35rem 0' }}>
            {shownRoles.map((r) => (
              <RoleTooltip key={r.id} role={r}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem', cursor: 'help' }}>
                  <RoleIcon role={r} diameter={76} showName />
                  <span className="display-title" style={{ fontSize: '0.78rem', fontWeight: 700, color: '#efe5d1' }}>
                    {r.name}
                  </span>
                </div>
              </RoleTooltip>
            ))}
          </div>
        )}

        {shownPlayers.length > 0 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {shownPlayers.map((p) => (
              <span
                key={p.id}
                className="serif-body"
                style={{
                  padding: '0.3rem 0.75rem',
                  borderRadius: '6px',
                  background: '#241b15',
                  border: '1px solid var(--border-brass)',
                  color: '#f2e6cf',
                  fontSize: '0.95rem',
                  fontWeight: 600,
                }}
              >
                {p.name}
              </span>
            ))}
          </div>
        )}

        {isGrimoire && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.6rem' }}>
            <div
              aria-label="Grimoire Circle Snapshot"
              style={{
                position: 'relative',
                width: 'min(640px, 84vw, 66vh)',
                aspectRatio: '1 / 1',
                borderRadius: '999px',
                background:
                  'radial-gradient(circle at center, var(--table-aura-night) 0%, rgba(20, 14, 14, 0.92) 55%, rgba(12, 9, 10, 0.98) 100%)',
                border: '1.5px solid var(--table-ring-night)',
                boxShadow: 'var(--table-ring-shadow-night)',
                overflow: 'visible',
                margin: '0.5rem auto',
              }}
            >
              {/* Inner decorative compass ring */}
              <div
                style={{
                  position: 'absolute',
                  inset: '14%',
                  borderRadius: '999px',
                  border: '1px dashed var(--table-compass-night)',
                  pointerEvents: 'none',
                }}
              />

              {/* Center Grimoire emblem */}
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  transform: 'translate(-50%, -50%)',
                  textAlign: 'center',
                  pointerEvents: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.2rem',
                  zIndex: 2,
                }}
              >
                <div
                  style={{
                    fontSize: '0.62rem',
                    letterSpacing: '0.14em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                  }}
                >
                  Grimoire Snapshot
                </div>
                <div
                  className="display-title"
                  style={{
                    fontSize: '0.92rem',
                    fontWeight: 700,
                    color: 'var(--table-phase-text-night)',
                    padding: '0.2rem 0.65rem',
                    borderRadius: '999px',
                    background: 'var(--table-phase-bg-night)',
                    border: '1px solid var(--table-phase-border-night)',
                  }}
                >
                  Night {notice.night} · {seatCount} Seats
                </div>
              </div>

              {/* Exact clockwise seat placement matching TownCircle */}
              {grimSeats.map((seat, idx) => {
                const angle = (idx / Math.max(seatCount, 1)) * Math.PI * 2 - Math.PI / 2;
                const cos = Math.cos(angle);
                const sin = Math.sin(angle);
                const tokenX = 50 + tokenRadiusPct * cos;
                const tokenY = 50 + tokenRadiusPct * sin;
                const nameX = 50 + nameRadiusPct * cos;
                const nameY = 50 + nameRadiusPct * sin;
                const remX = 50 + reminderRadiusPct * cos;
                const remY = 50 + reminderRadiusPct * sin;
                const role = seat.roleId ? roleMap.get(seat.roleId) : undefined;
                const reminders = seat.reminders || [];

                return (
                  <React.Fragment key={`${seat.playerName}-${idx}`}>
                    {/* Outer Seat Name Label */}
                    <div
                      style={{
                        position: 'absolute',
                        left: `${nameX}%`,
                        top: `${nameY}%`,
                        transform: 'translate(-50%, -50%)',
                        zIndex: 6,
                        pointerEvents: 'none',
                      }}
                    >
                      <div
                        className="serif-body"
                        style={{
                          padding: '0.12rem 0.48rem',
                          borderRadius: '999px',
                          background: 'rgba(18, 13, 11, 0.92)',
                          border: `1px solid ${seat.isDead ? 'rgba(134, 119, 100, 0.35)' : 'var(--border-brass)'}`,
                          color: seat.isDead ? 'var(--text-muted)' : '#f2e6cf',
                          fontSize: seatCount > 12 ? '0.68rem' : '0.75rem',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          maxWidth: '104px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.65)',
                        }}
                        title={`${seat.playerName}${role ? ` (${role.name})` : ''}${seat.isDead ? ' - Dead' : ''}`}
                      >
                        {seat.playerName}
                      </div>
                    </div>

                    {/* Role Token + Death Shroud + Ghost Vote */}
                    <div
                      style={{
                        position: 'absolute',
                        left: `${tokenX}%`,
                        top: `${tokenY}%`,
                        transform: 'translate(-50%, -50%)',
                        zIndex: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.12rem',
                      }}
                    >
                      <RoleTooltip
                        role={role}
                        subtitle={`${seat.playerName}${seat.isDead ? ' (Dead)' : ''}`}
                      >
                      <div
                        style={{
                          position: 'relative',
                          borderRadius: '999px',
                          boxShadow: '0 5px 14px rgba(0, 0, 0, 0.68)',
                        }}
                        title={role ? undefined : `${seat.playerName}: Unassigned${seat.isDead ? ' (Dead)' : ''}`}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            opacity: seat.isDead ? 0.78 : 1,
                            filter: seat.isDead ? 'saturate(0.48) brightness(0.88)' : 'none',
                          }}
                        >
                          <RoleIcon role={role} diameter={tokenDiameter} showName={!!role} />
                        </div>

                        {seat.isDead && <GravestoneMarker tokenDiameter={tokenDiameter} />}

                        {seat.isDead && <DeadVoteBadge hasGhostVote={!!seat.hasGhostVote} compact />}
                      </div>
                      </RoleTooltip>

                      {role && tokenDiameter < 56 && (
                        <div
                          style={{
                            fontSize: '0.58rem',
                            fontWeight: 700,
                            color: TEAM_COLORS[role.team],
                            background: 'rgba(20, 14, 11, 0.88)',
                            padding: '0 4px',
                            borderRadius: '3px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {role.name}
                        </div>
                      )}
                    </div>

                    {/* Inward Reminder Tokens (placed toward center of circle, matching physical Grimoire) */}
                    {reminders.length > 0 && (
                      <div
                        style={{
                          position: 'absolute',
                          left: `${remX}%`,
                          top: `${remY}%`,
                          transform: 'translate(-50%, -50%)',
                          zIndex: 10,
                          display: 'flex',
                          gap: '0.18rem',
                          flexWrap: 'wrap',
                          justifyContent: 'center',
                          maxWidth: '78px',
                        }}
                      >
                        {reminders.map((rem) => (
                          <ReminderTokenBadge
                            key={rem.id}
                            token={rem}
                            role={rem.roleId ? roleMap.get(rem.roleId) : undefined}
                            variant="circle"
                            size={remDiscSize}
                          />
                        ))}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textAlign: 'center' }}>
              Hover over any seat or reminder token to inspect its label.
            </div>
          </div>
        )}

        {notice.response && (() => {
          const respPlayers = (notice.response.playerIds || [])
            .map((id) => playerMap.get(id))
            .filter(Boolean) as Player[];
          const respRoles = (notice.response.roleIds || [])
            .map((id) => roleMap.get(id))
            .filter(Boolean) as Role[];
          return (
            <div
              style={{
                padding: '0.7rem 0.85rem',
                borderRadius: '8px',
                background: 'rgba(126, 200, 126, 0.1)',
                border: '1px solid rgba(126, 200, 126, 0.45)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', fontWeight: 700, color: '#a5e0a5' }}>
                <Check size={14} /> Response Sent to Storyteller
              </div>
              {respPlayers.length > 0 && (
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {respPlayers.map((p) => (
                    <span
                      key={p.id}
                      className="badge"
                      style={{ color: '#f2e6cf', borderColor: 'var(--border-brass)', background: '#241b15', fontSize: '0.84rem' }}
                    >
                      {p.name}
                    </span>
                  ))}
                </div>
              )}
              {respRoles.length > 0 && (
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {respRoles.map((r) => (
                    <span
                      key={r.id}
                      className="badge"
                      style={{ color: '#f2e6cf', borderColor: 'var(--border-brass)', background: '#241b15', fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <RoleIcon role={r} diameter={20} />
                      {r.name}
                    </span>
                  ))}
                </div>
              )}
              {notice.response.choice && (
                <div className="serif-body" style={{ fontSize: '0.96rem', color: '#f2e6cf', fontWeight: 600 }}>
                  {notice.response.choice}
                </div>
              )}
            </div>
          );
        })()}

        {!notice.response && onRespond && notice.kind !== 'prompt' && (
          <div
            style={{
              padding: '0.75rem 0.85rem',
              borderRadius: '8px',
              background: 'rgba(196, 152, 82, 0.08)',
              border: '1px solid var(--border-brass)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Reply to Storyteller
              </span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onRespond({ noticeId: notice.id, choice: 'Got it' });
                  onClose();
                }}
              >
                <Check size={13} /> Got It
              </button>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem' }}>
              <input
                className="input"
                style={{ flex: 1, fontSize: '0.88rem' }}
                placeholder="Type a custom response..."
                value={textReply}
                maxLength={400}
                onChange={(e) => setTextReply(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && textReply.trim()) {
                    onRespond({ noticeId: notice.id, choice: textReply.trim() });
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={!textReply.trim()}
                onClick={() => onRespond({ noticeId: notice.id, choice: textReply.trim() })}
              >
                <Send size={13} /> Send Reply
              </button>
            </div>
          </div>
        )}

        {notice.kind === 'prompt' && !notice.response && (() => {
          const maxPick = Math.max(1, notice.promptCount || 1);
          const seatedPlayers = players.filter((p) => !p.isEmpty);
          const selectableRoles = roles.filter((r) => r.team !== 'myth');

          if (!onRespond) return null;

          const togglePlayer = (pid: string) => {
            setSelectedPlayerIds((prev) => {
              if (prev.includes(pid)) return prev.filter((id) => id !== pid);
              if (maxPick === 1) return [pid];
              if (prev.length >= maxPick) return [...prev.slice(1), pid];
              return [...prev, pid];
            });
          };

          const toggleRole = (rid: string) => {
            setSelectedRoleIds((prev) => {
              if (prev.includes(rid)) return prev.filter((id) => id !== rid);
              if (maxPick === 1) return [rid];
              if (prev.length >= maxPick) return [...prev.slice(1), rid];
              return [...prev, rid];
            });
          };

          return (
            <div
              style={{
                padding: '0.75rem 0.85rem',
                borderRadius: '8px',
                background: 'rgba(196, 152, 82, 0.08)',
                border: '1px solid var(--border-brass)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
              }}
            >
              {notice.promptKind === 'pick_players' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Select {maxPick === 1 ? '1 Player' : `up to ${maxPick} Players`}
                    </span>
                    <span className="badge" style={{ fontSize: '0.7rem', color: '#f2e6cf', borderColor: 'var(--border-brass)' }}>
                      {selectedPlayerIds.length} / {maxPick} selected
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {seatedPlayers.map((p) => {
                      const picked = selectedPlayerIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className={`btn btn-sm ${picked ? 'btn-primary' : ''}`}
                          style={{
                            borderColor: picked ? 'var(--accent-brass)' : 'var(--border-subtle)',
                            opacity: p.isDead ? 0.78 : 1,
                          }}
                          onClick={() => togglePlayer(p.id)}
                        >
                          <span>{p.seat + 1}. {p.name}{p.isDead ? ' (Dead)' : ''}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={selectedPlayerIds.length === 0}
                      onClick={() => onRespond({ noticeId: notice.id, playerIds: selectedPlayerIds })}
                    >
                      <Send size={13} /> Send Selection
                    </button>
                  </div>
                </>
              )}

              {notice.promptKind === 'pick_roles' && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Select {maxPick === 1 ? '1 Role' : `up to ${maxPick} Roles`}
                    </span>
                    <span className="badge" style={{ fontSize: '0.7rem', color: '#f2e6cf', borderColor: 'var(--border-brass)' }}>
                      {selectedRoleIds.length} / {maxPick} selected
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', maxHeight: '180px', overflowY: 'auto' }}>
                    {selectableRoles.map((r) => {
                      const picked = selectedRoleIds.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          className={`btn btn-sm ${picked ? 'btn-primary' : ''}`}
                          style={{
                            borderColor: picked ? TEAM_COLORS[r.team] : 'var(--border-subtle)',
                          }}
                          onClick={() => toggleRole(r.id)}
                        >
                          <RoleIcon role={r} diameter={18} />
                          <span>{r.name}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={selectedRoleIds.length === 0}
                      onClick={() => onRespond({ noticeId: notice.id, roleIds: selectedRoleIds })}
                    >
                      <Send size={13} /> Send Selection
                    </button>
                  </div>
                </>
              )}

              {notice.promptKind === 'yes_no' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Choose Your Answer
                  </span>
                  <div style={{ display: 'flex', gap: '0.6rem' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onRespond({ noticeId: notice.id, choice: 'Yes' })}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => onRespond({ noticeId: notice.id, choice: 'No' })}
                    >
                      No
                    </button>
                  </div>
                </div>
              )}

              {notice.promptKind === 'text' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      Reply to Storyteller
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onRespond({ noticeId: notice.id, choice: 'Got it' });
                        onClose();
                      }}
                    >
                      <Check size={13} /> Got It
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      className="input"
                      style={{ flex: 1, fontSize: '0.88rem' }}
                      placeholder="Type your response..."
                      value={textReply}
                      maxLength={400}
                      onChange={(e) => setTextReply(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && textReply.trim()) {
                          onRespond({ noticeId: notice.id, choice: textReply.trim() });
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!textReply.trim()}
                      onClick={() => onRespond({ noticeId: notice.id, choice: textReply.trim() })}
                    >
                      <Send size={13} /> Send Reply
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn btn-primary btn-sm" onClick={onClose}>
            Close Card
          </button>
        </div>
      </div>
    </div>
  );
};
