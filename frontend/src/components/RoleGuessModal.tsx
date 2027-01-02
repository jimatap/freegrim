import React, { useEffect, useState } from 'react';
import { BellRing, Bookmark, Check, Eraser, HelpCircle, Search, X } from 'lucide-react';
import type { Player, ReminderToken, Role, StatusEffect, TeamType } from '../types/game';
import { ReminderTokenPicker, type NewReminderInput } from './ReminderTokenPicker';
import { RoleIcon, TEAM_COLORS, TEAM_LABELS } from './RoleIcon';
import { RoleTooltip } from './RoleTooltip';
import type { PlayerGuess } from './TownCircle';

interface Props {
  player: Player | null;
  isSelf?: boolean;
  roles: Role[];
  scriptStatuses?: StatusEffect[];
  currentGuess?: PlayerGuess;
  reminders: ReminderToken[];
  onClose: () => void;
  onSave: (playerId: string, guess: PlayerGuess | null) => void;
  onAddReminder: (playerId: string, token: NewReminderInput) => void;
  onRemoveReminder: (playerId: string, reminderId: string) => void;
  canInviteToRoom?: boolean;
  inviteRoomLabel?: string;
  onInviteToRoom?: (playerId: string) => void;
}

const TEAM_ORDER: TeamType[] = ['citizen', 'stranger', 'accomplice', 'fiend', 'wanderer', 'myth'];

export const RoleGuessModal: React.FC<Props> = ({
  player,
  isSelf = false,
  roles,
  scriptStatuses,
  currentGuess,
  reminders,
  onClose,
  onSave,
  onAddReminder,
  onRemoveReminder,
  canInviteToRoom = false,
  inviteRoomLabel,
  onInviteToRoom,
}) => {
  const [tab, setTab] = useState<'guess' | 'reminders'>(isSelf ? 'reminders' : 'guess');
  const [invited, setInvited] = useState(false);
  const [roleSearch, setRoleSearch] = useState('');

  useEffect(() => {
    if (player) {
      setTab(isSelf ? 'reminders' : 'guess');
      setInvited(false);
      setRoleSearch('');
    }
  }, [player?.id, isSelf]);

  if (!player) return null;

  const q = roleSearch.trim().toLowerCase();
  const grouped = TEAM_ORDER.map((team) => ({
    team,
    roles: roles.filter(
      (r) =>
        r.team === team &&
        (!q || r.name.toLowerCase().includes(q) || (r.ability || '').toLowerCase().includes(q))
    ),
  })).filter((g) => g.roles.length > 0);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '640px', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
          <div>
            <h2 className="display-title" style={{ margin: 0, fontSize: '1.22rem', color: '#f2e6cf' }}>
              {isSelf
                ? tab === 'reminders'
                  ? `Your Seat Reminders (${player.name})`
                  : `Your Personal Token (${player.name})`
                : tab === 'reminders'
                ? `Reminder Tokens for ${player.name}`
                : `What do you think ${player.name} is?`}
            </h2>
            <p className="serif-body" style={{ margin: '0.15rem 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              {isSelf
                ? 'Private to you: swap your displayed token (for example if you suspect you are Drunk or changed) or place reminder notes.'
                : 'Private note: only visible to you on your Town Circle.'}
            </p>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Mode tabs (both self and other seats can switch between Role & Alignment and Reminders) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.6rem' }}>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'guess' ? 'btn-primary' : ''}`}
            onClick={() => setTab('guess')}
          >
            <HelpCircle size={13} /> {isSelf ? 'Change My Token' : 'Role & Alignment'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${tab === 'reminders' ? 'btn-primary' : ''}`}
            onClick={() => setTab('reminders')}
          >
            <Bookmark size={13} /> Reminder Tokens
            {reminders.length > 0 && (
              <span
                style={{
                  marginLeft: '0.2rem',
                  padding: '0 0.35rem',
                  borderRadius: '999px',
                  background: 'rgba(242, 230, 207, 0.18)',
                  fontSize: '0.7rem',
                }}
              >
                {reminders.length}
              </span>
            )}
          </button>
          {!isSelf && canInviteToRoom && onInviteToRoom && (
            <button
              type="button"
              className="btn btn-sm"
              style={{
                marginLeft: 'auto',
                borderColor: invited ? 'rgba(126, 168, 116, 0.55)' : 'var(--border-brass)',
                background: invited ? 'var(--accent-sage-dim)' : 'var(--accent-brass-dim)',
                color: invited ? '#a5c79b' : '#f3d89c',
              }}
              disabled={invited}
              onClick={() => {
                onInviteToRoom(player.id);
                setInvited(true);
              }}
              title={inviteRoomLabel ? `Invite ${player.name} to ${inviteRoomLabel}` : `Invite ${player.name} to a voice/video room`}
            >
              {invited ? <Check size={13} /> : <BellRing size={13} />}
              {invited ? 'Invited!' : inviteRoomLabel ? `Invite to ${inviteRoomLabel}` : 'Invite to Room'}
            </button>
          )}
        </div>

        {tab === 'reminders' ? (
          <ReminderTokenPicker
            activeTokens={reminders}
            roles={roles}
            scriptStatuses={scriptStatuses}
            isPrivateNote={true}
            onAdd={(token) => onAddReminder(player.id, token)}
            onRemove={(remId) => onRemoveReminder(player.id, remId)}
          />
        ) : (
          <>
            {/* Quick Blue (Good) / Red (Evil) / Clear alignment row (preserves guessed role so Evil Butler / Good Minion work) */}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  background: currentGuess?.alignment === 'good' ? '#1c5385' : 'rgba(36, 98, 156, 0.2)',
                  borderColor: '#3a82c4',
                  color: '#dceeff',
                }}
                onClick={() => {
                  onSave(player.id, {
                    ...(currentGuess?.roleId ? { roleId: currentGuess.roleId } : {}),
                    alignment: 'good',
                  });
                  onClose();
                }}
              >
                {currentGuess?.roleId ? 'Set Alignment: Good (Blue)' : 'Mark as Good (Blue)'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  background: currentGuess?.alignment === 'evil' ? '#961920' : 'rgba(176, 28, 36, 0.24)',
                  borderColor: '#cc3b43',
                  color: '#ffd9dc',
                }}
                onClick={() => {
                  onSave(player.id, {
                    ...(currentGuess?.roleId ? { roleId: currentGuess.roleId } : {}),
                    alignment: 'evil',
                  });
                  onClose();
                }}
              >
                {currentGuess?.roleId ? 'Set Alignment: Evil (Red)' : 'Mark as Evil (Red)'}
              </button>
              {(currentGuess?.alignment || currentGuess?.roleId) && (
                <div style={{ display: 'flex', gap: '0.4rem', marginLeft: 'auto', flexWrap: 'wrap' }}>
                  {currentGuess?.alignment && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onSave(player.id, currentGuess.roleId ? { roleId: currentGuess.roleId } : null);
                        onClose();
                      }}
                    >
                      <Eraser size={13} /> Clear Mark
                    </button>
                  )}
                  {currentGuess?.roleId && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onSave(player.id, currentGuess.alignment ? { alignment: currentGuess.alignment } : null);
                        onClose();
                      }}
                    >
                      <X size={13} /> Clear Token
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Search bar for quick role filtering */}
            <div style={{ position: 'relative', marginBottom: '0.65rem' }}>
              <Search
                size={13}
                style={{
                  position: 'absolute',
                  left: '0.55rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="text"
                className="input"
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                placeholder="Search character tokens..."
                style={{
                  width: '100%',
                  padding: '0.32rem 0.55rem 0.32rem 1.85rem',
                  fontSize: '0.78rem',
                }}
              />
            </div>

            {/* Script roles grouped by Blue / Red teams */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {grouped.length === 0 && (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'center', padding: '0.8rem 0' }}>
                  No characters match &ldquo;{roleSearch}&rdquo;.
                </div>
              )}
              {grouped.map(({ team, roles: teamRoles }) => {
                const isEvil = team === 'accomplice' || team === 'fiend';
                const isGood = team === 'citizen' || team === 'stranger';
                const accent = TEAM_COLORS[team];
                return (
                  <div
                    key={team}
                    style={{
                      borderLeft: `3px solid ${accent}`,
                      paddingLeft: '0.7rem',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.72rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        fontWeight: 700,
                        color: accent,
                        marginBottom: '0.45rem',
                      }}
                    >
                      {TEAM_LABELS[team]}s {isGood ? '· Good' : isEvil ? '· Evil' : ''}
                    </div>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                        gap: '0.45rem',
                      }}
                    >
                      {teamRoles.map((r) => {
                        const active = currentGuess?.roleId === r.id;
                        return (
                          <RoleTooltip key={r.id} role={r} as="div" style={{ display: 'flex' }}>
                          <button
                            type="button"
                            onClick={() => {
                              onSave(player.id, {
                                roleId: r.id,
                                ...(currentGuess?.alignment ? { alignment: currentGuess.alignment } : {}),
                              });
                              onClose();
                            }}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.4rem 0.5rem',
                              borderRadius: '7px',
                              textAlign: 'left',
                              width: '100%',
                              background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                              border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                              transition: 'border-color 0.15s ease, background 0.15s ease',
                            }}
                          >
                            <RoleIcon role={r} diameter={34} />
                            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#efe5d1', lineHeight: 1.2 }}>
                              {r.name}
                            </span>
                          </button>
                          </RoleTooltip>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
