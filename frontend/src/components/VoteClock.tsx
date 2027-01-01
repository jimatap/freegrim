import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpDown, Check, Clock, EyeOff, Hand, Lock, Pause, Play, RotateCcw, XCircle } from 'lucide-react';
import type { ExecutionBlock, Nomination, Player } from '../types/game';

const VOTE_STEP_PRESETS_MS = [250, 500, 750, 1000, 1500];

interface Props {
  nomination: Nomination;
  onTheBlock?: ExecutionBlock;
  seatCount: number;
  eligibleVoterCount?: number;
  roomVoteStepMs?: number;
  you?: Player;
  isStoryteller: boolean;
  canSeeGrim?: boolean;
  canSwap?: boolean;
  onVote: () => void;
  onSwap?: () => void;
  onToggleSecretVote?: () => void;
  onSetVoteStepMs: (stepMs: number) => void;
  onStartVote: () => void;
  onPauseVote: () => void;
  onResetVote: () => void;
  onLock: () => void;
  onEnd: () => void;
}

function formatSeconds(ms: number): string {
  const sec = ms / 1000;
  return Number.isInteger(sec) ? `${sec}s` : `${Number(sec.toFixed(2))}s`;
}

export const VoteClock: React.FC<Props> = ({
  nomination,
  onTheBlock,
  seatCount,
  eligibleVoterCount,
  roomVoteStepMs,
  you,
  isStoryteller,
  canSeeGrim = false,
  canSwap = false,
  onVote,
  onSwap,
  onToggleSecretVote,
  onSetVoteStepMs,
  onStartVote,
  onPauseVote,
  onResetVote,
  onLock,
  onEnd,
}) => {
  const voteStatus = nomination.voteStatus || (nomination.locked ? 'locked' : 'ready');
  const isRunning = voteStatus === 'running';
  const isPaused = voteStatus === 'paused';
  const isSweep = isRunning || isPaused;
  const activeStepMs = nomination.voteStepMs || roomVoteStepMs || 1000;
  const totalMs = nomination.voteTotalMs || Math.max(seatCount, 1) * activeStepMs;
  const countedSeats = nomination.countedSeats || 0;
  const serverElapsedMs = nomination.voteElapsedMs || 0;

  const syncRef = useRef<{ elapsedMs: number; syncedAt: number }>({
    elapsedMs: serverElapsedMs,
    syncedAt: typeof performance !== 'undefined' ? performance.now() : 0,
  });
  const [remainingMs, setRemainingMs] = useState<number>(Math.max(0, totalMs - serverElapsedMs));

  useEffect(() => {
    syncRef.current = {
      elapsedMs: serverElapsedMs,
      syncedAt: performance.now(),
    };
    if (!isRunning) {
      setRemainingMs(Math.max(0, totalMs - serverElapsedMs));
      return;
    }
    let timerId = 0;
    const update = () => {
      const elapsed = syncRef.current.elapsedMs + (performance.now() - syncRef.current.syncedAt);
      setRemainingMs(Math.max(0, totalMs - elapsed));
      timerId = window.setTimeout(update, 100);
    };
    update();
    return () => window.clearTimeout(timerId);
  }, [isRunning, serverElapsedMs, totalMs, countedSeats]);

  const yourCounted = you ? !!nomination.counted?.[you.id] : false;
  const yourVote = you ? !!nomination.votes[you.id] : false;
  const yourHandUp = you ? (isSweep ? !!you.handRaised : yourVote || !!you.handRaised) : false;
  const canVote =
    !!you &&
    (Boolean(nomination.isExile) || !you.isDead || you.hasGhostVote) &&
    !nomination.locked &&
    !(isSweep && yourCounted);
  const hideTally = Boolean(nomination.isSecret && !canSeeGrim);
  const passing = !hideTally && nomination.voteCount >= nomination.threshold;
  const tiedBlock = Boolean(
    !nomination.isExile &&
      nomination.tieThreshold &&
      nomination.tieThreshold > 0 &&
      nomination.voteCount === nomination.tieThreshold
  );
  const maxVoters = Math.max(eligibleVoterCount ?? seatCount, nomination.threshold, nomination.voteCount, 1);
  const neededPct = Math.min(100, (nomination.threshold / maxVoters) * 100);
  const votePct = Math.min(100, (nomination.voteCount / maxVoters) * 100);
  const votesRemaining = Math.max(0, nomination.threshold - nomination.voteCount);
  const votesOver = Math.max(0, nomination.voteCount - nomination.threshold);

  const statusLabel = nomination.isExile
    ? nomination.locked
      ? 'Exile Locked'
      : isRunning
      ? 'Exile Live'
      : isPaused
      ? 'Exile Paused'
      : 'Exile Vote'
    : nomination.locked
    ? 'Vote Locked'
    : isRunning
    ? 'Voting Live'
    : isPaused
    ? 'Vote Paused'
    : 'Nomination';

  return (
    <div
      className="card wt-vote-clock"
      style={{
        padding: '0.72rem 0.9rem',
        borderColor: isRunning ? 'var(--accent-brass)' : 'var(--border-wax)',
        background: 'linear-gradient(180deg, rgba(38, 26, 22, 0.96), rgba(24, 17, 14, 0.97))',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
        maxWidth: '305px',
        width: '100%',
        boxShadow: isRunning
          ? '0 10px 28px rgba(0, 0, 0, 0.7), 0 0 18px rgba(212, 170, 90, 0.25)'
          : '0 10px 28px rgba(0, 0, 0, 0.65)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.32rem', flexWrap: 'wrap' }}>
          <span
            className="badge"
            style={{
              color: isRunning ? '#f5dfa4' : '#f2b8ad',
              background: isRunning ? 'rgba(196, 152, 82, 0.2)' : 'var(--accent-wax-dim)',
              borderColor: isRunning ? 'var(--border-brass)' : 'var(--border-wax)',
            }}
          >
            {statusLabel}
          </span>
          {nomination.isSecret && (
            <span
              data-testid="vote-clock-secret-badge"
              className="badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.2rem',
                color: '#e7d2f8',
                background: 'rgba(110, 64, 148, 0.3)',
                borderColor: 'rgba(176, 130, 210, 0.65)',
              }}
            >
              <EyeOff size={10} /> Secret
            </span>
          )}
        </div>
        <span
          style={{
            fontSize: '0.76rem',
            fontWeight: 600,
            color: hideTally ? '#dfc7f5' : passing ? '#a5c79b' : 'var(--text-secondary)',
          }}
        >
          {hideTally ? 'Tally hidden' : `${nomination.voteCount} / ${nomination.threshold} needed`}
        </span>
      </div>

      <div
        style={{
          padding: '0.45rem 0.55rem',
          borderRadius: '8px',
          background: 'rgba(16, 11, 9, 0.58)',
          border: '1px solid rgba(212, 195, 160, 0.14)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.28rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: '0.62rem',
                fontWeight: 700,
                letterSpacing: '0.09em',
                textTransform: 'uppercase',
                color: '#d4aa5a',
              }}
            >
              Nominator
            </div>
            <div
              className="serif-body"
              style={{
                fontSize: '0.9rem',
                fontWeight: 600,
                color: 'var(--text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {nomination.nominator}
            </div>
          </div>
          {isStoryteller && !nomination.locked && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
              {onToggleSecretVote && (
                <button
                  type="button"
                  className="btn btn-sm"
                  data-testid="vote-clock-toggle-secret-btn"
                  style={{
                    padding: '0.18rem 0.42rem',
                    fontSize: '0.66rem',
                    borderColor: nomination.isSecret ? 'rgba(176, 130, 210, 0.7)' : undefined,
                    background: nomination.isSecret ? 'rgba(110, 64, 148, 0.28)' : undefined,
                    color: nomination.isSecret ? '#e7d2f8' : undefined,
                  }}
                  title="Toggle Secret Voting (hides raised hands and live tally from players)"
                  onClick={onToggleSecretVote}
                >
                  <EyeOff size={11} /> {nomination.isSecret ? 'Secret On' : 'Secret'}
                </button>
              )}
              {voteStatus === 'ready' && canSwap && onSwap && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: '0.18rem 0.45rem', fontSize: '0.68rem' }}
                  title="Swap nominator and nominee"
                  onClick={onSwap}
                >
                  <ArrowUpDown size={11} /> Swap
                </button>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            fontSize: '0.68rem',
            fontStyle: 'italic',
            color: 'var(--text-secondary)',
          }}
        >
          <span style={{ flex: 1, height: '1px', background: 'rgba(212, 195, 160, 0.16)' }} />
          <span>nominated</span>
          <span style={{ flex: 1, height: '1px', background: 'rgba(212, 195, 160, 0.16)' }} />
        </div>

        <div>
          <div
            style={{
              fontSize: '0.62rem',
              fontWeight: 700,
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: nomination.isExile ? '#d4aa5a' : '#e67e78',
            }}
          >
            {nomination.isExile ? 'Exile Nominee (Wanderer)' : 'Nominee'}
          </div>
          <div className="display-title" style={{ fontSize: '1.14rem', fontWeight: 700, color: '#f2e4c9' }}>
            {nomination.nominee}
          </div>
        </div>
        {!nomination.isExile && onTheBlock && (
          <div
            data-testid="vote-clock-block-context"
            style={{
              marginTop: '0.12rem',
              paddingTop: '0.26rem',
              borderTop: '1px solid rgba(212, 195, 160, 0.14)',
              fontSize: '0.68rem',
              color: '#f2c89b',
              display: 'flex',
              justifyContent: 'space-between',
              gap: '0.35rem',
            }}
          >
            <span>
              {onTheBlock.tied || !onTheBlock.playerName
                ? `Tied at ${onTheBlock.votes} (nobody on block)`
                : `On block: ${onTheBlock.playerName} (${onTheBlock.votes})`}
            </span>
            <span style={{ color: 'var(--text-secondary)', flexShrink: 0 }}>
              {nomination.tieThreshold ? `${nomination.tieThreshold} tie / ${nomination.threshold} beat` : `${nomination.threshold} to take`}
            </span>
          </div>
        )}
        {nomination.isExile && (
          <div
            style={{
              marginTop: '0.12rem',
              paddingTop: '0.24rem',
              borderTop: '1px solid rgba(212, 195, 160, 0.14)',
              fontSize: '0.66rem',
              color: 'var(--text-secondary)',
            }}
          >
            All players (including dead without ghost votes) may vote. Does not spend ghost votes.
          </div>
        )}
      </div>

      {/* Live sweep countdown and seat progress */}
      {isSweep && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.72rem',
            color: '#e6cfa3',
            padding: '0.24rem 0.5rem',
            borderRadius: '6px',
            background: 'rgba(18, 13, 10, 0.6)',
            border: '1px solid rgba(196, 152, 82, 0.28)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <Clock size={12} />
            {isPaused ? 'Paused' : `${(remainingMs / 1000).toFixed(1)}s left`}
          </span>
          <span style={{ color: 'var(--text-secondary)' }}>
            {countedSeats} / {Math.max(seatCount, 1)} seats
          </span>
        </div>
      )}

      {/* Vote threshold progress bar (hidden from players during Secret Voting) */}
      {hideTally ? (
        <div
          data-testid="vote-clock-secret-notice"
          style={{
            padding: '0.38rem 0.55rem',
            borderRadius: '7px',
            background: 'rgba(110, 64, 148, 0.18)',
            border: '1px solid rgba(176, 130, 210, 0.42)',
            color: '#e7d2f8',
            fontSize: '0.7rem',
            textAlign: 'center',
            lineHeight: 1.35,
          }}
        >
          Secret Vote active: raised hands and live vote counts are hidden from town.
        </div>
      ) : (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.24rem' }}>
        <div
          style={{
            position: 'relative',
            height: '9px',
            width: '100%',
            borderRadius: '999px',
            background: 'rgba(212, 195, 160, 0.1)',
            overflow: 'hidden',
          }}
        >
          {/* Prefilled striped threshold zone */}
          <div
            style={{
              position: 'absolute',
              inset: '0 auto 0 0',
              width: `${neededPct}%`,
              background:
                'repeating-linear-gradient(-45deg, rgba(196, 152, 82, 0.42), rgba(196, 152, 82, 0.42) 5px, rgba(196, 152, 82, 0.18) 5px, rgba(196, 152, 82, 0.18) 10px)',
              borderRight: neededPct < 100 ? '2px solid #e6cfa3' : undefined,
              transition: 'width 0.25s ease',
            }}
          />
          {/* Live votes fill */}
          <div
            className="wt-vote-bar"
            style={{
              position: 'absolute',
              inset: '0 auto 0 0',
              height: '100%',
              width: `${votePct}%`,
              borderRadius: '999px',
              background: passing
                ? 'linear-gradient(90deg, #5e8455, #8db582)'
                : 'linear-gradient(90deg, #7a1c1d, #c44a45)',
            }}
          />
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.67rem',
            color: passing ? '#a5c79b' : 'var(--text-secondary)',
          }}
        >
          <span>{passing ? 'Threshold met' : `${votesRemaining} more needed`}</span>
          <span style={{ color: 'var(--text-muted)' }}>
            {votesOver > 0 ? `+${votesOver} over threshold` : `${nomination.threshold} / ${maxVoters} eligible`}
          </span>
        </div>
      </div>
      )}

      {/* Storyteller configurable timer speed selector (before starting sweep) */}
      {isStoryteller && !nomination.locked && voteStatus === 'ready' && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.28rem',
            padding: '0.32rem 0.42rem',
            borderRadius: '6px',
            background: 'rgba(18, 13, 10, 0.52)',
            border: '1px solid rgba(196, 152, 82, 0.2)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.68rem',
              color: 'var(--text-secondary)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              <Clock size={11} /> Dial Speed
            </span>
            <span style={{ color: '#e6cfa3' }}>
              {formatSeconds(activeStepMs)}/seat ({formatSeconds(totalMs)})
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.22rem', justifyContent: 'space-between' }}>
            {VOTE_STEP_PRESETS_MS.map((ms) => {
              const selected = activeStepMs === ms;
              return (
                <button
                  key={ms}
                  type="button"
                  onClick={() => onSetVoteStepMs(ms)}
                  style={{
                    flex: 1,
                    padding: '0.16rem 0.2rem',
                    fontSize: '0.66rem',
                    fontWeight: selected ? 700 : 500,
                    borderRadius: '4px',
                    border: `1px solid ${selected ? 'var(--accent-brass)' : 'var(--border-subtle)'}`,
                    background: selected ? 'rgba(196, 152, 82, 0.24)' : 'rgba(28, 20, 16, 0.7)',
                    color: selected ? '#f5dfa4' : 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  {formatSeconds(ms)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.38rem', justifyContent: 'center', flexWrap: 'wrap' }}>
        {!nomination.locked && !isStoryteller && (
          isSweep && yourCounted ? (
            <span
              className="badge"
              style={{
                padding: '0.28rem 0.65rem',
                fontSize: '0.74rem',
                color: yourVote ? '#d8f0cf' : 'var(--text-secondary)',
                background: yourVote ? 'rgba(94, 132, 85, 0.28)' : 'rgba(30, 22, 18, 0.75)',
                borderColor: yourVote ? 'rgba(141, 181, 130, 0.6)' : 'var(--border-subtle)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}
            >
              <Check size={13} /> {yourVote ? 'Vote Counted' : 'Dial Passed'}
            </span>
          ) : (
            <button
              className={`btn btn-sm ${yourHandUp ? 'btn-primary' : ''}`}
              disabled={!canVote}
              onClick={onVote}
            >
              <Hand size={14} /> {yourHandUp ? 'Lower Hand (Space)' : 'Raise Hand (Space)'}
            </button>
          )
        )}

        {isStoryteller && !nomination.locked && voteStatus === 'ready' && (
          <>
            <button className="btn btn-primary btn-sm" onClick={onStartVote}>
              <Play size={13} /> Spin &amp; Vote
            </button>
            <button className="btn btn-sm" onClick={onLock}>
              <Lock size={13} /> Lock Vote
            </button>
          </>
        )}

        {isStoryteller && isRunning && (
          <>
            <button className="btn btn-sm" onClick={onPauseVote}>
              <Pause size={13} /> Pause
            </button>
            <button className="btn btn-sm" onClick={onLock}>
              <Lock size={13} /> Lock Vote
            </button>
          </>
        )}

        {isStoryteller && isPaused && (
          <>
            <button className="btn btn-primary btn-sm" onClick={onStartVote}>
              <Play size={13} /> Resume
            </button>
            <button className="btn btn-sm" onClick={onResetVote} title="Reset sweep to start">
              <RotateCcw size={13} /> Reset
            </button>
            <button className="btn btn-sm" onClick={onLock}>
              <Lock size={13} /> Lock Vote
            </button>
          </>
        )}

        {isStoryteller && (
          <button className="btn btn-danger btn-sm" onClick={onEnd}>
            <XCircle size={13} /> Close
          </button>
        )}
      </div>

      {nomination.locked && (
        <div style={{ textAlign: 'center', fontSize: '0.78rem', color: passing ? '#a5c79b' : tiedBlock ? '#f5d284' : 'var(--text-secondary)' }}>
          <Check size={13} style={{ verticalAlign: 'middle' }} />{' '}
          {nomination.isExile
            ? passing
              ? 'Exile threshold reached.'
              : 'Not enough votes to exile.'
            : passing
            ? 'Threshold reached: now on the block.'
            : tiedBlock
            ? 'Tied! Nobody is on the block.'
            : 'Not enough votes.'}
        </div>
      )}
    </div>
  );
};
