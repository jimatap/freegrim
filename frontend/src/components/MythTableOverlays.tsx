import React, { useEffect, useRef, useState } from 'react';
import { Bell, Eye, EyeOff, Hourglass, Pause, Play, Plus, Skull, Timer, X } from 'lucide-react';
import type { OpenGraveReveal, Role, TableTimer } from '../types/game';
import { RoleIcon } from './RoleIcon';

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

interface TimerBannerProps {
  timer: TableTimer;
  isStoryteller: boolean;
  rightOffset?: string;
  onPause: () => void;
  onResume: () => void;
  onAddSeconds: (seconds: number) => void;
  onTogglePublic?: () => void;
  onClear: () => void;
  onExpired?: (timer: TableTimer) => void;
}

export const TableTimerBanner: React.FC<TimerBannerProps> = ({
  timer,
  isStoryteller,
  rightOffset = '0.85rem',
  onPause,
  onResume,
  onAddSeconds,
  onTogglePublic,
  onClear,
  onExpired,
}) => {
  const syncRef = useRef<{ remainingMs: number; syncedAt: number }>({
    remainingMs: Math.max(0, timer.remainingMs),
    syncedAt: typeof performance !== 'undefined' ? performance.now() : 0,
  });
  const [remainingMs, setRemainingMs] = useState<number>(() => Math.max(0, timer.remainingMs));
  const expiredIdRef = useRef<string>('');

  const isExpired = remainingMs <= 0;
  const isUrgent = !isExpired && remainingMs <= 30_000 && timer.kind !== 'recess';

  useEffect(() => {
    const baseRemaining = Math.max(0, timer.remainingMs);
    const syncedAt = typeof performance !== 'undefined' ? performance.now() : 0;
    syncRef.current = { remainingMs: baseRemaining, syncedAt };
    setRemainingMs(baseRemaining);
    if (timer.paused) return;
    const interval = window.setInterval(() => {
      const nowPerf = typeof performance !== 'undefined' ? performance.now() : syncedAt;
      const elapsed = Math.max(0, nowPerf - syncRef.current.syncedAt);
      setRemainingMs(Math.max(0, syncRef.current.remainingMs - elapsed));
    }, 250);
    return () => window.clearInterval(interval);
  }, [timer.id, timer.paused, timer.startedAt, timer.remainingMs]);

  useEffect(() => {
    if (!isExpired) {
      if (expiredIdRef.current === timer.id) expiredIdRef.current = '';
      return;
    }
    if (timer.paused) return;
    if (expiredIdRef.current === timer.id) return;
    expiredIdRef.current = timer.id;
    onExpired?.(timer);
  }, [isExpired, timer, onExpired]);

  const icon =
    timer.kind === 'recess' ? (
      <Bell size={15} style={{ color: '#e6cfa3' }} />
    ) : timer.kind === 'debate' ? (
      <Timer size={15} style={{ color: isUrgent || isExpired ? '#f59c9c' : '#e6cfa3' }} />
    ) : (
      <Hourglass size={15} style={{ color: isUrgent || isExpired ? '#f59c9c' : '#e6cfa3' }} />
    );

  const expiredText =
    timer.kind === 'dusk'
      ? 'Dusk Called: Nominations Open'
      : timer.kind === 'recess'
        ? 'Recess Complete'
        : timer.kind === 'private'
          ? 'Time Up'
          : 'Debate Time Up';

  const borderColor =
    isExpired || isUrgent
      ? 'rgba(224, 92, 84, 0.78)'
      : timer.kind === 'recess'
        ? 'rgba(134, 184, 148, 0.65)'
        : 'var(--border-brass)';

  const background =
    isExpired || isUrgent
      ? 'linear-gradient(180deg, rgba(72, 22, 20, 0.95), rgba(40, 12, 12, 0.96))'
      : timer.kind === 'recess'
        ? 'linear-gradient(180deg, rgba(24, 46, 36, 0.95), rgba(15, 28, 22, 0.96))'
        : 'linear-gradient(180deg, rgba(46, 32, 20, 0.95), rgba(24, 17, 12, 0.96))';

  const progressPct =
    timer.durationMs > 0 ? Math.max(0, Math.min(100, (remainingMs / timer.durationMs) * 100)) : 0;

  return (
    <div
      data-testid="table-timer-banner"
      className="card wt-banner-enter-bottom"
      style={{
        position: 'absolute',
        bottom: '0.85rem',
        right: rightOffset,
        transition: 'right 0.28s var(--ease-spring)',
        zIndex: 29,
        padding: '0.48rem 0.8rem',
        borderRadius: '14px',
        borderColor,
        background,
        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.72)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.32rem',
        minWidth: '220px',
        maxWidth: 'min(290px, calc(100% - 1.7rem))',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        {icon}
        <span
          className="display-title"
          style={{
            fontSize: '0.74rem',
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: isExpired || isUrgent ? '#ffd8d4' : '#f3dfba',
          }}
        >
          {timer.label ||
            (timer.kind === 'recess'
              ? 'Table Recess'
              : timer.kind === 'debate'
                ? 'Debate Timer'
                : timer.kind === 'private'
                  ? 'Private Timer'
                  : 'Swift Dusk')}
        </span>

        {isStoryteller && timer.isPrivate && (
          <span
            className="badge"
            style={{ fontSize: '0.58rem', padding: '0.04rem 0.34rem', color: '#cbb9e8', borderColor: 'rgba(164, 132, 196, 0.55)' }}
            title="Only Storytellers can see this timer"
          >
            Private
          </span>
        )}

        <span
          className="display-title"
          style={{
            fontSize: '1.08rem',
            fontWeight: 800,
            fontVariantNumeric: 'tabular-nums',
            color: isExpired || isUrgent ? '#ff9d96' : '#fff0cf',
            letterSpacing: '0.04em',
          }}
        >
          {isExpired ? expiredText : formatClock(remainingMs)}
        </span>

        {timer.paused && !isExpired && (
          <span
            className="badge"
            style={{ fontSize: '0.6rem', padding: '0.05rem 0.34rem', color: '#f3dfba', borderColor: 'var(--border-brass)' }}
          >
            Paused
          </span>
        )}

        {isStoryteller && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.24rem', marginLeft: '0.2rem' }}>
            {!isExpired && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '0.12rem 0.36rem', fontSize: '0.66rem' }}
                onClick={timer.paused ? onResume : onPause}
                title={timer.paused ? 'Resume timer' : 'Pause timer'}
              >
                {timer.paused ? <Play size={11} /> : <Pause size={11} />}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '0.12rem 0.36rem', fontSize: '0.64rem', gap: '0.12rem' }}
              onClick={() => onAddSeconds(timer.kind === 'debate' ? 30 : 60)}
              title={timer.kind === 'debate' ? 'Add 30 seconds' : 'Add 1 minute'}
            >
              <Plus size={10} /> {timer.kind === 'debate' ? '30s' : '1m'}
            </button>
            {onTogglePublic && (
              <button
                type="button"
                className="btn btn-sm"
                data-testid="table-timer-visibility-toggle"
                style={{
                  padding: '0.12rem 0.38rem',
                  fontSize: '0.63rem',
                  gap: '0.16rem',
                  color: timer.isPrivate ? '#cbb9e8' : '#a5c79b',
                }}
                onClick={onTogglePublic}
                title={
                  timer.isPrivate
                    ? 'Make this timer visible to everyone at the table'
                    : 'Make this timer private (Storytellers only)'
                }
              >
                {timer.isPrivate ? <Eye size={10} /> : <EyeOff size={10} />}
                {timer.isPrivate ? 'Public' : 'Private'}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '0.12rem 0.34rem', fontSize: '0.66rem', color: '#f2b4ab' }}
              onClick={onClear}
              title={timer.isPrivate ? 'End private timer' : 'End timer for everyone'}
            >
              <X size={11} />
            </button>
          </div>
        )}
      </div>

      {/* Subtle progress bar */}
      <div
        style={{
          height: '3px',
          width: '100%',
          borderRadius: '999px',
          background: 'rgba(255, 255, 255, 0.1)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${progressPct}%`,
            background:
              isExpired || isUrgent
                ? '#e8675f'
                : timer.kind === 'recess'
                  ? '#76b98b'
                  : 'linear-gradient(90deg, #c69142, #f1cf88)',
            transition: 'width 240ms linear',
          }}
        />
      </div>
    </div>
  );
};

interface TimerPickerModalProps {
  kind: 'dusk' | 'recess' | 'debate' | 'private' | null;
  onClose: () => void;
  onStart: (kind: 'dusk' | 'recess' | 'debate' | 'private', durationSec: number, label: string) => void;
}

export const TableTimerPickerModal: React.FC<TimerPickerModalProps> = ({ kind, onClose, onStart }) => {
  const [minutes, setMinutes] = useState<string>('5');
  const [seconds, setSeconds] = useState<string>('0');
  const [label, setLabel] = useState<string>('');

  useEffect(() => {
    if (!kind) return;
    if (kind === 'debate') {
      setMinutes('1');
      setSeconds('0');
      setLabel('Debate Timer');
    } else if (kind === 'recess') {
      setMinutes('5');
      setSeconds('0');
      setLabel('Table Recess');
    } else if (kind === 'private') {
      setMinutes('5');
      setSeconds('0');
      setLabel('Private Timer');
    } else {
      setMinutes('5');
      setSeconds('0');
      setLabel('Swift Dusk');
    }
  }, [kind]);

  useEffect(() => {
    if (!kind) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [kind, onClose]);

  if (!kind) return null;

  const presets =
    kind === 'debate'
      ? [
          { label: '30s', sec: 30 },
          { label: '1m', sec: 60 },
          { label: '90s', sec: 90 },
          { label: '2m', sec: 120 },
        ]
      : kind === 'recess'
        ? [
            { label: '5m', sec: 300 },
            { label: '10m', sec: 600 },
            { label: '15m', sec: 900 },
            { label: '20m', sec: 1200 },
          ]
        : [
            { label: '3m', sec: 180 },
            { label: '5m', sec: 300 },
            { label: '7m', sec: 420 },
            { label: '10m', sec: 600 },
          ];

  const totalSec = Math.max(10, Math.min(3600, (Number(minutes) || 0) * 60 + (Number(seconds) || 0)));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStart(kind, totalSec, label.trim());
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 88,
        background: 'rgba(10, 7, 5, 0.72)',
        backdropFilter: 'blur(3px)',
        display: 'grid',
        placeItems: 'center',
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <form
        className="card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        style={{
          width: '100%',
          maxWidth: '390px',
          padding: '1rem 1.15rem',
          borderColor: 'var(--border-brass)',
          background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
          boxShadow: '0 18px 46px rgba(0, 0, 0, 0.78)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.8rem',
          animation: 'modalPanelIn 180ms ease-out',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <h3
            className="display-title"
            style={{ margin: 0, fontSize: '0.95rem', letterSpacing: '0.07em', textTransform: 'uppercase', color: '#f3dfba' }}
          >
            {kind === 'recess' ? 'Hearth Keeper · Call Recess' : kind === 'debate' ? 'Hearth Keeper · Debate Timer' : 'Swift Dusk · Day Timer'}
          </h3>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.35rem' }}>
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              className="btn btn-sm"
              style={{ justifyContent: 'center', fontWeight: 700 }}
              onClick={() => {
                setMinutes(String(Math.floor(p.sec / 60)));
                setSeconds(String(p.sec % 60));
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.55rem', alignItems: 'center' }}>
          <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#e6cfa3' }}>
            Minutes
            <input
              type="number"
              min={0}
              max={60}
              className="input"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
          <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', color: '#e6cfa3' }}>
            Seconds
            <input
              type="number"
              min={0}
              max={59}
              className="input"
              value={seconds}
              onChange={(e) => setSeconds(e.target.value)}
            />
          </label>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.72rem', color: '#e6cfa3' }}>
          Banner label
          <input
            type="text"
            className="input"
            maxLength={48}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </label>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.45rem' }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm">
            Start for All ({formatClock(totalSec * 1000)})
          </button>
        </div>
      </form>
    </div>
  );
};

interface OpenGraveProps {
  reveal: OpenGraveReveal | null;
  role?: Role;
  isStoryteller: boolean;
  onClose: () => void;
  onClearForTable: () => void;
}

export const OpenGraveOverlay: React.FC<OpenGraveProps> = ({
  reveal,
  role,
  isStoryteller,
  onClose,
  onClearForTable,
}) => {
  useEffect(() => {
    if (!reveal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reveal, onClose]);

  if (!reveal) return null;

  return (
    <div
      role="dialog"
      aria-label="Open Grave execution reveal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 81,
        background: 'rgba(10, 7, 5, 0.58)',
        backdropFilter: 'blur(2px)',
        display: 'grid',
        placeItems: 'center',
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '350px',
          padding: '1.15rem 1.25rem 1rem',
          borderColor: 'rgba(208, 128, 92, 0.72)',
          background: 'linear-gradient(180deg, rgba(44, 24, 20, 0.98), rgba(22, 13, 12, 0.98))',
          boxShadow: '0 22px 54px rgba(0, 0, 0, 0.84)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.65rem',
          textAlign: 'center',
          animation: 'modalPanelIn 180ms ease-out',
        }}
      >
        <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span
            className="display-title"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: '#f2b8a2',
            }}
          >
            <Skull size={13} /> Open Grave · Day {reveal.dayNumber}
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={13} />
          </button>
        </div>

        <div style={{ fontSize: '0.92rem', color: '#f3dfba' }}>
          <strong>{reveal.playerName}</strong> was executed and revealed as:
        </div>

        {role ? (
          <>
            <div style={{ margin: '0.2rem 0', animation: 'fairLotSettle 360ms ease-out forwards' }}>
              <RoleIcon role={role} diameter={82} />
            </div>
            <div
              className="display-title"
              style={{ fontSize: '1.22rem', fontWeight: 700, letterSpacing: '0.06em', color: '#fff0d2' }}
            >
              {role.name}
            </div>
            <p className="serif-body" style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.38 }}>
              {role.ability}
            </p>
          </>
        ) : (
          <div className="display-title" style={{ fontSize: '1.1rem', color: '#fff0d2' }}>
            {reveal.roleId}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: '0.4rem',
            width: '100%',
            paddingTop: '0.5rem',
            borderTop: '1px solid rgba(208, 128, 92, 0.25)',
          }}
        >
          {isStoryteller && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ color: '#f2b4ab' }}
              onClick={() => {
                onClearForTable();
                onClose();
              }}
            >
              Clear for All
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
