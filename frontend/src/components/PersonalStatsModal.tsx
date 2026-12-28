import React, { useEffect, useState } from 'react';
import { BarChart3, Lock, Shield, Skull, Trophy, X } from 'lucide-react';
import { api } from '../api/client';
import { useAppConfig } from '../config/appConfig';
import { SupporterBadge } from './SupporterBadge';
import { TEAM_COLORS, TEAM_LABELS } from './RoleIcon';
import type { PersonalStats, StatsTimeRange } from '../types/game';

const TIME_RANGES: { id: StatsTimeRange; label: string; emptyPhrase: string }[] = [
  { id: 'today', label: 'Today', emptyPhrase: 'today' },
  { id: '7d', label: '7 Days', emptyPhrase: 'in the last 7 days' },
  { id: '30d', label: '30 Days', emptyPhrase: 'in the last 30 days' },
  { id: 'all', label: 'All Time', emptyPhrase: 'yet' },
];

interface Props {
  open: boolean;
  hasPro: boolean;
  onClose: () => void;
}

export const PersonalStatsModal: React.FC<Props> = ({ open, hasPro, onClose }) => {
  const { appName } = useAppConfig();
  const [stats, setStats] = useState<PersonalStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [timeRange, setTimeRange] = useState<StatsTimeRange>('all');
  const [filter, setFilter] = useState<'all' | 'good' | 'evil'>('all');

  useEffect(() => {
    if (!open) return;
    setTimeRange('all');
    setFilter('all');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (!hasPro) {
      setStats({
        unlocked: false,
        range: timeRange,
        overall: { games: 0, wins: 0, losses: 0, winRate: 0 },
        alignment: {
          good: { games: 0, wins: 0, losses: 0, winRate: 0 },
          evil: { games: 0, wins: 0, losses: 0, winRate: 0 },
        },
        roles: [],
      });
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .myStats(timeRange)
      .then((res) => {
        if (!cancelled) setStats(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load stats');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, hasPro, timeRange]);

  if (!open) return null;

  const filteredRoles = (stats?.roles || []).filter((r) =>
    filter === 'all' ? true : r.alignment === filter
  );

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '580px', display: 'flex', flexDirection: 'column', gap: '1rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
          <div>
            <h2
              className="display-title"
              style={{
                margin: 0,
                fontSize: '1.25rem',
                color: 'var(--text-primary)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
              }}
            >
              <BarChart3 size={18} style={{ color: 'var(--accent-brass)' }} />
              Personal Win/Loss Stats
              <SupporterBadge tier="inner_circle" locked={!hasPro} />
            </h2>
            <p style={{ margin: '0.22rem 0 0', fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
              Your recorded outcomes by alignment and role across {appName} tables.
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close stats">
            <X size={15} />
          </button>
        </div>

        {error && (
          <div
            style={{
              padding: '0.55rem 0.72rem',
              borderRadius: '7px',
              background: 'var(--accent-wax-dim)',
              border: '1px solid var(--border-wax)',
              color: '#f2b8ad',
              fontSize: '0.8rem',
            }}
          >
            {error}
          </div>
        )}

        {loading && !stats && (
          <div style={{ padding: '2rem 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            Loading your chronicle…
          </div>
        )}

        {stats && !stats.unlocked && (
          <div
            className="card"
            style={{
              padding: '1.25rem',
              borderColor: 'var(--border-brass)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '0.65rem',
            }}
          >
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: '999px',
                background: 'var(--accent-brass-dim)',
                border: '1px solid var(--border-brass)',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--accent-brass)',
              }}
            >
              <Lock size={19} />
            </div>
            <div className="display-title" style={{ fontSize: '1.05rem', color: 'var(--text-primary)' }}>
              Supporter Perk
            </div>
            <p className="serif-body" style={{ margin: 0, fontSize: '0.94rem', color: 'var(--text-secondary)', maxWidth: '420px', lineHeight: 1.45 }}>
              Personal win/loss statistics by alignment and role unlock with the <strong>Supporter ($4/mo)</strong> Patreon tier.
            </p>
            <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)', maxWidth: '400px', lineHeight: 1.4 }}>
              Games you finish while signed in are recorded automatically, so your history will be waiting as soon as you connect Patreon.
            </p>
          </div>
        )}

        {stats && stats.unlocked && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', opacity: loading ? 0.65 : 1, transition: 'opacity 0.15s ease' }}>
            {/* Timeframe Selector */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.35rem' }}>
              {TIME_RANGES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={timeRange === opt.id}
                  className={`btn btn-sm ${timeRange === opt.id ? 'btn-primary' : ''}`}
                  style={{ fontSize: '0.74rem', padding: '0.32rem 0.45rem' }}
                  onClick={() => setTimeRange(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.6rem' }}>
              <div className="card" style={{ padding: '0.78rem 0.85rem' }}>
                <div style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Trophy size={12} style={{ color: 'var(--accent-brass)' }} /> Overall
                </div>
                <div className="display-title" style={{ fontSize: '1.45rem', fontWeight: 700, marginTop: '0.2rem', color: 'var(--text-primary)' }}>
                  {stats.overall.winRate}%
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.12rem' }}>
                  {stats.overall.wins}W – {stats.overall.losses}L ({stats.overall.games} {stats.overall.games === 1 ? 'game' : 'games'})
                </div>
              </div>

              <div className="card" style={{ padding: '0.78rem 0.85rem', borderColor: 'rgba(79, 150, 214, 0.35)' }}>
                <div style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: '#6d9bc3', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Shield size={12} /> Good
                </div>
                <div className="display-title" style={{ fontSize: '1.45rem', fontWeight: 700, marginTop: '0.2rem', color: '#8abce8' }}>
                  {stats.alignment.good.games > 0 ? `${stats.alignment.good.winRate}%` : '-'}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.12rem' }}>
                  {stats.alignment.good.wins}W – {stats.alignment.good.losses}L ({stats.alignment.good.games})
                </div>
              </div>

              <div className="card" style={{ padding: '0.78rem 0.85rem', borderColor: 'rgba(224, 72, 80, 0.35)' }}>
                <div style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: '#cf595f', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Skull size={12} /> Evil
                </div>
                <div className="display-title" style={{ fontSize: '1.45rem', fontWeight: 700, marginTop: '0.2rem', color: '#eb8388' }}>
                  {stats.alignment.evil.games > 0 ? `${stats.alignment.evil.winRate}%` : '-'}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '0.12rem' }}>
                  {stats.alignment.evil.wins}W – {stats.alignment.evil.losses}L ({stats.alignment.evil.games})
                </div>
              </div>
            </div>

            {/* Role Breakdown */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div className="display-title" style={{ fontSize: '0.84rem', letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>
                  By Role
                </div>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  {(['all', 'good', 'evil'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`btn btn-sm ${filter === f ? 'btn-primary' : ''}`}
                      style={{ fontSize: '0.7rem', padding: '0.2rem 0.52rem', textTransform: 'capitalize' }}
                      onClick={() => setFilter(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {filteredRoles.length === 0 ? (
                <div
                  className="card"
                  style={{
                    padding: '1.15rem',
                    textAlign: 'center',
                    fontSize: '0.82rem',
                    color: 'var(--text-muted)',
                    lineHeight: 1.45,
                  }}
                >
                  {stats.overall.games === 0
                    ? timeRange === 'all'
                      ? 'No completed games recorded yet. When a Storyteller declares Good or Evil victorious at the end of a game, your role win/loss stats will appear here automatically.'
                      : `No completed games recorded ${TIME_RANGES.find((r) => r.id === timeRange)?.emptyPhrase || 'in this period'}.`
                    : `No ${filter} games recorded ${TIME_RANGES.find((r) => r.id === timeRange)?.emptyPhrase || 'yet'}.`}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '300px', overflowY: 'auto', paddingRight: '0.15rem' }}>
                  {filteredRoles.map((r) => {
                    const teamColor = TEAM_COLORS[r.team] || '#c49852';
                    return (
                      <div
                        key={`${r.roleId}-${r.alignment}`}
                        className="card"
                        style={{
                          padding: '0.55rem 0.75rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                            <span className="team-dot" style={{ background: teamColor, flexShrink: 0 }} />
                            <span style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {r.roleName}
                            </span>
                            <span
                              className="badge"
                              style={{
                                fontSize: '0.6rem',
                                padding: '0.08rem 0.36rem',
                                color: teamColor,
                                borderColor: `${teamColor}44`,
                              }}
                            >
                              {TEAM_LABELS[r.team] || r.team}
                            </span>
                          </div>
                          {/* Win-rate bar */}
                          <div
                            style={{
                              marginTop: '0.35rem',
                              height: '5px',
                              borderRadius: '999px',
                              background: 'rgba(255, 255, 255, 0.08)',
                              overflow: 'hidden',
                            }}
                          >
                            <div
                              style={{
                                width: `${r.winRate}%`,
                                height: '100%',
                                borderRadius: '999px',
                                background: r.alignment === 'evil' ? '#cf595f' : '#4f96d6',
                                transition: 'width 0.35s var(--ease-spring)',
                              }}
                            />
                          </div>
                        </div>

                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div className="display-title" style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                            {r.winRate}%
                          </div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                            {r.wins}W – {r.losses}L
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
