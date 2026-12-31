import React, { useEffect, useState } from 'react';
import { BellRing, Bookmark, Check, Eraser, HelpCircle, X } from 'lucide-react';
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

  useEffect(() => {
    if (player) {
      setTab(isSelf ? 'reminders' : 'guess');
      setInvited(false);
    }
  }, [player?.id, isSelf]);

  if (!player) return null;

  const grouped = TEAM_ORDER.map((team) => ({
    team,
    roles: roles.filter((r) => r.team === team),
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
                ? `Your Seat Reminders (${player.name})`
                : tab === 'reminders'
                ? `Reminder Tokens for ${player.name}`
                : `What do you think ${player.name} is?`}
            </h2>
            <p className="serif-body" style={{ margin: '0.15rem 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Private note: only visible to you on your Town Circle.
            </p>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Mode tabs when inspecting another player's seat */}
        {!isSelf && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.6rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${tab === 'guess' ? 'btn-primary' : ''}`}
              onClick={() => setTab('guess')}
            >
              <HelpCircle size={13} /> Role &amp; Alignment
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
            {canInviteToRoom && onInviteToRoom && (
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
        )}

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
            {/* Quick Blue (Good) / Red (Evil) / Clear alignment row */}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                className="btn btn-sm"
                style={{
                  background: currentGuess?.alignment === 'good' && !currentGuess.roleId ? '#1c5385' : 'rgba(36, 98, 156, 0.2)',
                  borderColor: '#3a82c4',
                  color: '#dceeff',
                }}
                onClick={() => {
                  onSave(player.id, { alignment: 'good' });
                  onClose();
                }}
              >
                Mark as Good (Blue)
              </button>
              <button
                className="btn btn-sm"
                style={{
                  background: currentGuess?.alignment === 'evil' && !currentGuess.roleId ? '#961920' : 'rgba(176, 28, 36, 0.24)',
                  borderColor: '#cc3b43',
                  color: '#ffd9dc',
                }}
                onClick={() => {
                  onSave(player.id, { alignment: 'evil' });
                  onClose();
                }}
              >
                Mark as Evil (Red)
              </button>
              {currentGuess && (
                <button
                  className="btn btn-sm"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => {
                    onSave(player.id, null);
                    onClose();
                  }}
                >
                  <Eraser size={13} /> Clear Mark
                </button>
              )}
            </div>

            {/* Script roles grouped by Blue / Red teams */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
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
                                alignment: isEvil ? 'evil' : isGood ? 'good' : undefined,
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
