import React from 'react';
import { ArrowUpDown, Eye, Gavel, Shield, Skull, Trophy, UserPlus } from 'lucide-react';
import type { Nomination, Player, Role, TableVisibility } from '../../types/game';

interface EndGameModalProps {
  open: boolean;
  winner?: string;
  revealOnEnd: boolean;
  onRevealOnEndChange: (val: boolean) => void;
  onDeclareWinner: (winner: '' | 'good' | 'evil', reveal?: boolean) => void;
  onClose: () => void;
}

export const EndGameModal: React.FC<EndGameModalProps> = ({
  open,
  winner,
  revealOnEnd,
  onRevealOnEndChange,
  onDeclareWinner,
  onClose,
}) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '430px', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h2
            className="display-title"
            style={{
              margin: 0,
              fontSize: '1.22rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <Trophy size={17} style={{ color: 'var(--accent-brass)' }} />
            Declare Game Winner
          </h2>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            Announce the winning team to the table and record personal win/loss stats by alignment and role for signed-in players with assigned roles.
          </p>
        </div>

        {winner && (
          <div
            style={{
              padding: '0.5rem 0.68rem',
              borderRadius: '7px',
              background: 'var(--accent-brass-dim)',
              border: '1px solid var(--border-brass)',
              fontSize: '0.77rem',
              color: 'var(--text-primary)',
            }}
          >
            Winner already declared for this round (<strong>{winner === 'good' ? 'Good' : 'Evil'}</strong>). Stats were already recorded; deal a new game to record another round.
          </div>
        )}

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.82rem',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={revealOnEnd}
            onChange={(e) => onRevealOnEndChange(e.target.checked)}
          />
          Also reveal all player roles (Grimoire Reveal)
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
          <button
            type="button"
            className="btn"
            style={{
              padding: '0.72rem 0.8rem',
              borderColor: 'rgba(79, 150, 214, 0.58)',
              background: 'linear-gradient(180deg, rgba(28, 68, 108, 0.9), rgba(18, 42, 68, 0.95))',
              color: '#e6f3ff',
              fontWeight: 600,
            }}
            onClick={() => {
              onDeclareWinner('good', revealOnEnd);
              onClose();
            }}
          >
            <Shield size={15} /> Good Wins
          </button>
          <button
            type="button"
            className="btn"
            style={{
              padding: '0.72rem 0.8rem',
              borderColor: 'rgba(224, 72, 80, 0.62)',
              background: 'linear-gradient(180deg, rgba(124, 24, 30, 0.9), rgba(78, 14, 18, 0.95))',
              color: '#ffe8ea',
              fontWeight: 600,
            }}
            onClick={() => {
              onDeclareWinner('evil', revealOnEnd);
              onClose();
            }}
          >
            <Skull size={15} /> Evil Wins
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginTop: '0.15rem' }}>
          {winner ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onDeclareWinner('');
                onClose();
              }}
            >
              Clear Banner
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

interface NominationModalProps {
  open: boolean;
  players: Player[];
  activeNomination?: Nomination;
  nominatorId: string;
  nomineeId: string;
  onNominatorChange: (id: string) => void;
  onNomineeChange: (id: string) => void;
  onStartNomination: (nomineeId: string, nominatorId?: string) => void;
  onClose: () => void;
}

export const NominationModal: React.FC<NominationModalProps> = ({
  open,
  players,
  activeNomination,
  nominatorId,
  nomineeId,
  onNominatorChange,
  onNomineeChange,
  onStartNomination,
  onClose,
}) => {
  if (!open) return null;
  const seatedPlayers = players.filter((p) => !p.isEmpty);
  const validNomineeId = seatedPlayers.some((p) => p.id === nomineeId)
    ? nomineeId
    : seatedPlayers[0]?.id || '';
  const validNominatorId =
    nominatorId && seatedPlayers.some((p) => p.id === nominatorId)
      ? nominatorId
      : '';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '420px', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="display-title" style={{ margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Gavel size={17} /> Start Nomination
        </h2>
        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          Select the nominator and the player being nominated. Only Storytellers can open nominations.
        </p>

        {activeNomination?.active && (
          <div
            style={{
              fontSize: '0.78rem',
              color: '#f2b8ad',
              background: 'var(--accent-wax-dim)',
              border: '1px solid var(--border-wax)',
              borderRadius: '8px',
              padding: '0.45rem 0.65rem',
            }}
          >
            A nomination on <strong>{activeNomination.nominee}</strong> is currently open. Starting a new one will replace it.
          </div>
        )}

        <div>
          <label
            htmlFor="st-nominator-select"
            style={{ display: 'block', fontSize: '0.76rem', color: '#e6be70', marginBottom: '0.3rem', fontWeight: 600 }}
          >
            Nominator (Player A)
          </label>
          <select
            id="st-nominator-select"
            className="input"
            value={validNominatorId}
            onChange={(e) => onNominatorChange(e.target.value)}
          >
            {seatedPlayers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (Seat {p.seat + 1}){p.isDead ? ' - Dead' : ''}
              </option>
            ))}
            <option value="">Storyteller (Special)</option>
          </select>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!validNominatorId || !validNomineeId || validNominatorId === validNomineeId}
            onClick={() => {
              if (!validNominatorId || !validNomineeId) return;
              onNominatorChange(validNomineeId);
              onNomineeChange(validNominatorId);
            }}
          >
            <ArrowUpDown size={12} /> Swap Nominator / Nominee
          </button>
        </div>

        <div>
          <label
            htmlFor="st-nominee-select"
            style={{ display: 'block', fontSize: '0.76rem', color: '#f08a84', marginBottom: '0.3rem', fontWeight: 600 }}
          >
            Nominee (Player B)
          </label>
          <select
            id="st-nominee-select"
            className="input"
            value={validNomineeId}
            onChange={(e) => onNomineeChange(e.target.value)}
          >
            {seatedPlayers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (Seat {p.seat + 1}){p.isDead ? ' - Dead' : ''}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.2rem' }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!validNomineeId}
            onClick={() => {
              if (!validNomineeId) return;
              onStartNomination(validNomineeId, validNominatorId || undefined);
              onClose();
            }}
          >
            <Gavel size={13} /> Start Nomination
          </button>
        </div>
      </div>
    </div>
  );
};

interface TableVisibilityModalProps {
  open: boolean;
  visibility: TableVisibility;
  onUpdate: (patch: Partial<TableVisibility>) => void;
  onClose: () => void;
}

export const TableVisibilityModal: React.FC<TableVisibilityModalProps> = ({
  open,
  visibility,
  onUpdate,
  onClose,
}) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '470px', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="display-title" style={{ margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Eye size={17} /> Player Visibility &amp; Night Info
        </h2>
        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          Control what players can see at your tables. Changes apply live and are saved to your account for future games. Storytellers and Grimoire-approved Spectators always keep full visibility.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <div style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
            Voting &amp; History
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.6rem',
              padding: '0.55rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(212, 195, 160, 0.045)',
              border: '1px solid rgba(212, 195, 160, 0.14)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={visibility.showVoteHistory}
              onChange={(e) => onUpdate({ showVoteHistory: e.target.checked })}
              style={{ marginTop: '0.18rem', accentColor: 'var(--accent-brass)' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Show Vote History to Players
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.15rem', lineHeight: 1.38 }}>
                Players can view past nominations and vote counts in the Votes tab. Uncheck to keep vote history Storyteller-only.
              </div>
            </div>
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.6rem',
              padding: '0.55rem 0.65rem',
              marginLeft: '1.15rem',
              borderRadius: '8px',
              background: 'rgba(212, 195, 160, 0.035)',
              border: '1px solid rgba(212, 195, 160, 0.11)',
              cursor: visibility.showVoteHistory ? 'pointer' : 'not-allowed',
              opacity: visibility.showVoteHistory ? 1 : 0.48,
            }}
          >
            <input
              type="checkbox"
              checked={visibility.showVoterNames}
              disabled={!visibility.showVoteHistory}
              onChange={(e) => onUpdate({ showVoterNames: e.target.checked })}
              style={{ marginTop: '0.18rem', accentColor: 'var(--accent-brass)' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Show Individual Voter Names
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.15rem', lineHeight: 1.38 }}>
                Lists who voted on each nomination. Uncheck to show vote totals only.
              </div>
            </div>
          </label>

          <div style={{ height: '1px', background: 'rgba(212, 195, 160, 0.12)', margin: '0.2rem 0' }} />

          <div style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
            Night Time Information
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.6rem',
              padding: '0.55rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(212, 195, 160, 0.045)',
              border: '1px solid rgba(212, 195, 160, 0.14)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={visibility.hideNightDeathsUntilDawn}
              onChange={(e) => onUpdate({ hideNightDeathsUntilDawn: e.target.checked })}
              style={{ marginTop: '0.18rem', accentColor: 'var(--accent-brass)' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Hide Night Deaths &amp; Changes Until Dawn
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.15rem', lineHeight: 1.38 }}>
                Masks Storyteller kills, revivals, and ghost-vote updates from players during Night until you click Dawn.
              </div>
            </div>
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.6rem',
              padding: '0.55rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(212, 195, 160, 0.045)',
              border: '1px solid rgba(212, 195, 160, 0.14)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={visibility.showNightOrder}
              onChange={(e) => onUpdate({ showNightOrder: e.target.checked })}
              style={{ marginTop: '0.18rem', accentColor: 'var(--accent-brass)' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Show Night Order Sheet to Players
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.15rem', lineHeight: 1.38 }}>
                Lets players open the First Night / Other Nights reference sheet from the top bar.
              </div>
            </div>
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.6rem',
              padding: '0.55rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(212, 195, 160, 0.045)',
              border: '1px solid rgba(212, 195, 160, 0.14)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={visibility.allowNightWhispers}
              onChange={(e) => onUpdate({ allowNightWhispers: e.target.checked })}
              style={{ marginTop: '0.18rem', accentColor: 'var(--accent-brass)' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Allow Private Whispers at Night
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.15rem', lineHeight: 1.38 }}>
                Allows neighbor whispers during Night. Uncheck to pause player whispers at Night (Storyteller DMs remain open).
              </div>
            </div>
          </label>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.6rem',
              padding: '0.55rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(212, 195, 160, 0.045)',
              border: '1px solid rgba(212, 195, 160, 0.14)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={visibility.blockSpoiledSeatClaim ?? true}
              onChange={(e) => onUpdate({ blockSpoiledSeatClaim: e.target.checked })}
              style={{ marginTop: '0.18rem', accentColor: 'var(--accent-brass)' }}
            />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Block Grimoire-Spoiled Spectators From Claiming Seats
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.15rem', lineHeight: 1.38 }}>
                Prevents spectators who have viewed the Grimoire this game from taking an open seat until you clear the Grimoire for the next game.
              </div>
            </div>
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onUpdate({
                showVoteHistory: false,
                showVoterNames: true,
                hideNightDeathsUntilDawn: true,
                showNightOrder: true,
                allowNightWhispers: true,
                blockSpoiledSeatClaim: true,
              })
            }
          >
            Reset Defaults
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

interface SeatWandererModalProps {
  target: { id: string; name: string } | null;
  availableWanderers: Role[];
  roleMap: Map<string, Role>;
  roleId: string;
  alignment: 'good' | 'evil';
  onRoleIdChange: (id: string) => void;
  onAlignmentChange: (alignment: 'good' | 'evil') => void;
  onConfirm: (targetId: string, role: Role, alignment: 'good' | 'evil') => void;
  onClose: () => void;
}

export const SeatWandererModal: React.FC<SeatWandererModalProps> = ({
  target,
  availableWanderers,
  roleMap,
  roleId,
  alignment,
  onRoleIdChange,
  onAlignmentChange,
  onConfirm,
  onClose,
}) => {
  if (!target) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '440px', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="display-title" style={{ margin: 0, fontSize: '1.2rem' }}>
          Seat {target.name} as Wanderer
        </h2>
        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
          Adds a new seat to the circle with a publicly revealed Wanderer role. Only you and{' '}
          <strong>{target.name}</strong> will see their secret alignment.
        </p>
        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
            Wanderer Role
          </label>
          <select
            className="input"
            value={roleId}
            onChange={(e) => onRoleIdChange(e.target.value)}
          >
            {availableWanderers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {roleId && roleMap.get(roleId) && (
            <div
              className="serif-body"
              style={{
                marginTop: '0.4rem',
                fontSize: '0.84rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.38,
                padding: '0.45rem 0.55rem',
                borderRadius: '6px',
                background: 'rgba(164, 132, 196, 0.1)',
                border: '1px solid rgba(164, 132, 196, 0.28)',
              }}
            >
              {roleMap.get(roleId)?.ability}
            </div>
          )}
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
            Secret Alignment
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${alignment === 'good' ? 'btn-primary' : ''}`}
              onClick={() => onAlignmentChange('good')}
            >
              Good
            </button>
            <button
              type="button"
              className={`btn btn-sm ${alignment === 'evil' ? 'btn-danger' : ''}`}
              onClick={() => onAlignmentChange('evil')}
            >
              Evil
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.2rem' }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!roleId}
            onClick={() => {
              const chosenRole = roleMap.get(roleId);
              if (!chosenRole) return;
              onConfirm(target.id, chosenRole, alignment);
              onClose();
            }}
          >
            <UserPlus size={13} /> Seat as Wanderer
          </button>
        </div>
      </div>
    </div>
  );
};
