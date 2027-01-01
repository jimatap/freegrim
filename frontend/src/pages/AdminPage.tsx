import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Cpu,
  Database,
  Headphones,
  KeyRound,
  RefreshCw,
  Server,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { AdminUsersPanel } from '../components/AdminUsersPanel';
import { SiteMenu } from '../components/SiteMenu';
import { useAppConfig } from '../config/appConfig';
import type { AdminOverview, UserSession, ViewAsMode } from '../types/game';

interface Props {
  user: UserSession | null;
  onUserChange: (user: UserSession | null) => void;
  onSetViewAs?: (mode: ViewAsMode) => Promise<void> | void;
  viewAsBusy?: boolean;
  onBack: () => void;
  onOpenJoin: () => void;
  onOpenSignIn?: () => void;
  onOpenFeatures?: () => void;
  onOpenScriptEditor: () => void;
  onOpenBuildingScripts: () => void;
  onOpenContact: () => void;
  onSignOut: () => void;
}

function formatUptime(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m ${s % 60}s`;
}

function formatUSD(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return '-';
  if (amount > 0 && amount < 0.01) return `$${amount.toFixed(4)}`;
  return `$${amount.toFixed(2)}`;
}

export const AdminPage: React.FC<Props> = ({
  user,
  onUserChange,
  onSetViewAs,
  viewAsBusy = false,
  onBack,
  onOpenJoin,
  onOpenSignIn,
  onOpenFeatures,
  onOpenScriptEditor,
  onOpenBuildingScripts,
  onOpenContact,
  onSignOut,
}) => {
  const appConfig = useAppConfig();
  const isAdmin = Boolean(user && !user.isGuest && user.role === 'admin' && !user.viewAs);

  const [activeTab, setActiveTab] = useState<'overview' | 'users'>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [userCount, setUserCount] = useState<number | null>(null);
  const [usersRefreshSignal, setUsersRefreshSignal] = useState(0);

  const loadOverview = useCallback(async () => {
    if (!isAdmin) return;
    setOverviewLoading(true);
    setOverviewError('');
    try {
      const data = await api.adminOverview();
      setOverview(data);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadOverview();
  }, [isAdmin, loadOverview]);

  useEffect(() => {
    if (!isAdmin || !autoRefresh || activeTab !== 'overview') return;
    const id = window.setInterval(() => {
      void loadOverview();
    }, 15_000);
    return () => window.clearInterval(id);
  }, [isAdmin, autoRefresh, activeTab, loadOverview]);

  const refreshAll = () => {
    void loadOverview();
    setUsersRefreshSignal((n) => n + 1);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-canvas)' }}>
      {/* Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          padding: '0.85rem 1.4rem',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'rgba(17, 13, 10, 0.92)',
          backdropFilter: 'blur(8px)',
          position: 'sticky',
          top: 0,
          zIndex: 40,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Back
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Shield size={18} style={{ color: '#e6cfa3' }} />
            <span className="display-title" style={{ fontSize: '1.05rem', fontWeight: 700, letterSpacing: '0.07em', color: '#f3dfba' }}>
              {appConfig.appName} Admin Console
            </span>
          </div>
          {overview?.runtime.version && (
            <span className="badge" style={{ fontSize: '0.68rem', color: '#e6cfa3', borderColor: 'var(--border-brass)' }}>
              v{overview.runtime.version}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {isAdmin && (
            <>
              <button
                type="button"
                className={`btn btn-sm ${autoRefresh ? 'btn-primary' : ''}`}
                onClick={() => setAutoRefresh((v) => !v)}
                title="Automatically refresh overview stats every 15 seconds"
              >
                <Activity size={13} /> Auto 15s: {autoRefresh ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={refreshAll}
                disabled={overviewLoading}
              >
                <RefreshCw size={13} /> Refresh
              </button>
            </>
          )}
          {(!user || user.isGuest) && onOpenSignIn && (
            <button type="button" className="btn btn-sm" onClick={onOpenSignIn}>
              <KeyRound size={13} /> Sign In
            </button>
          )}
          <SiteMenu
            user={user}
            onUserChange={onUserChange}
            onSetViewAs={onSetViewAs}
            viewAsBusy={viewAsBusy}
            patreonCampaignUrl={appConfig.patreonCampaignUrl}
            onOpenJoin={onOpenJoin}
            onOpenSignIn={onOpenSignIn}
            onOpenFeatures={onOpenFeatures}
            onOpenScriptEditor={onOpenScriptEditor}
            onOpenBuildingScripts={onOpenBuildingScripts}
            onOpenContact={onOpenContact}
            onSignOut={onSignOut}
          />
        </div>
      </header>

      <main style={{ width: '100%', maxWidth: '1240px', margin: '0 auto', padding: '1.4rem 1.25rem 3rem', flex: 1 }}>
        {!isAdmin ? (
          <div
            className="card"
            style={{
              maxWidth: '520px',
              margin: '3rem auto',
              padding: '1.5rem',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.8rem',
            }}
          >
            <Shield size={30} style={{ color: '#e6cfa3' }} />
            <h1 className="display-title" style={{ margin: 0, fontSize: '1.3rem', color: '#f3dfba' }}>
              Admin Access Required
            </h1>
            <p className="serif-body" style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.94rem', lineHeight: 1.5 }}>
              {user?.viewAs
                ? 'Exit Admin Preview mode in the top banner to access the Admin Console.'
                : 'Sign in with an administrator account to view usage telemetry and manage users.'}
            </p>
            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              {!user?.viewAs && (!user || user.isGuest) && onOpenSignIn && (
                <button type="button" className="btn btn-primary" onClick={onOpenSignIn}>
                  <KeyRound size={14} /> Sign In
                </button>
              )}
              <button type="button" className={`btn ${!user?.viewAs && (!user || user.isGuest) && onOpenSignIn ? '' : 'btn-primary'}`} onClick={onBack}>
                Return to {appConfig.appName}
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            {/* Top Tabs */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <button
                  type="button"
                  className={`btn ${activeTab === 'overview' ? 'btn-primary' : ''}`}
                  onClick={() => setActiveTab('overview')}
                >
                  <Activity size={15} /> Overview &amp; Usage
                </button>
                <button
                  type="button"
                  className={`btn ${activeTab === 'users' ? 'btn-primary' : ''}`}
                  onClick={() => setActiveTab('users')}
                >
                  <Users size={15} /> Users ({userCount ?? overview?.users.total ?? 0})
                </button>
              </div>
              {overview?.generatedAt && (
                <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Last updated {new Date(overview.generatedAt).toLocaleTimeString()}
                </span>
              )}
            </div>

            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {overviewError && (
                  <div
                    className="card"
                    style={{
                      padding: '0.75rem 1rem',
                      borderColor: 'var(--border-wax)',
                      background: 'rgba(153, 38, 38, 0.2)',
                      color: '#ffd6cc',
                      fontSize: '0.86rem',
                    }}
                  >
                    {overviewError}
                  </div>
                )}

                {/* KPI Cards */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: '0.85rem',
                  }}
                >
                  <div className="card" style={{ padding: '0.95rem 1.05rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#e6cfa3', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700 }}>
                      <span>Active Online</span>
                      <Activity size={15} />
                    </div>
                    <div className="display-title" style={{ fontSize: '1.9rem', fontWeight: 800, color: '#fff2d6', lineHeight: 1.1 }}>
                      {overview ? overview.live.activeConnections : '-'}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {overview
                        ? `${overview.live.activePlayers} players · ${overview.live.activeStorytellers} STs · ${overview.live.activeSpectators} specs`
                        : 'Loading...'}
                    </div>
                  </div>

                  <div className="card" style={{ padding: '0.95rem 1.05rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#e6cfa3', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700 }}>
                      <span>Active Tables</span>
                      <Server size={15} />
                    </div>
                    <div className="display-title" style={{ fontSize: '1.9rem', fontWeight: 800, color: '#fff2d6', lineHeight: 1.1 }}>
                      {overview ? overview.live.activeRooms : '-'}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {overview
                        ? `${overview.live.loadedRooms} in memory · ${overview.games.createdLast24h} created (24h)`
                        : 'Loading...'}
                    </div>
                  </div>

                  <div className="card" style={{ padding: '0.95rem 1.05rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#e6cfa3', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700 }}>
                      <span>Registered Users</span>
                      <Users size={15} />
                    </div>
                    <div className="display-title" style={{ fontSize: '1.9rem', fontWeight: 800, color: '#fff2d6', lineHeight: 1.1 }}>
                      {overview ? overview.users.total : '-'}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {overview
                        ? `+${overview.users.newLast7d} (7d) · ${overview.users.supporters} supporters`
                        : 'Loading...'}
                    </div>
                  </div>

                  <div className="card" style={{ padding: '0.95rem 1.05rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#e6cfa3', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700 }}>
                      <span>LiveKit Voice</span>
                      <Headphones size={15} />
                    </div>
                    <div className="display-title" style={{ fontSize: '1.9rem', fontWeight: 800, color: '#fff2d6', lineHeight: 1.1 }}>
                      {overview
                        ? overview.livekit.configured
                          ? overview.livekit.reachable
                            ? overview.livekit.totalParticipants
                            : 'Err'
                          : 'Off'
                        : '-'}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {overview
                        ? overview.livekit.configured
                          ? overview.livekit.reachable
                            ? `${overview.livekit.activeRooms} rooms · ${overview.livekit.totalPublishers} publishing`
                            : 'Unreachable'
                          : 'Not configured'
                        : 'Loading...'}
                    </div>
                  </div>

                  <div className="card" style={{ padding: '0.95rem 1.05rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#e6cfa3', fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.07em', fontWeight: 700 }}>
                      <span>OpenRouter Usage</span>
                      <Sparkles size={15} />
                    </div>
                    <div className="display-title" style={{ fontSize: '1.9rem', fontWeight: 800, color: '#fff2d6', lineHeight: 1.1 }}>
                      {overview
                        ? overview.openRouter.configured
                          ? overview.openRouter.reachable
                            ? formatUSD(overview.openRouter.usageMonthly)
                            : 'Err'
                          : 'Off'
                        : '-'}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      {overview
                        ? overview.openRouter.configured
                          ? overview.openRouter.reachable
                            ? `This month · Today ${formatUSD(overview.openRouter.usageDaily)}`
                            : 'Unreachable'
                          : 'Not configured'
                        : 'Loading...'}
                    </div>
                  </div>
                </div>

                {/* Live Tables */}
                <section className="card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <h2 className="display-title" style={{ margin: 0, fontSize: '0.95rem', letterSpacing: '0.07em', textTransform: 'uppercase', color: '#f3dfba' }}>
                      Live Tables ({overview?.live.rooms.length ?? 0})
                    </h2>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Active WebSocket rooms right now
                    </span>
                  </div>

                  {!overview || overview.live.rooms.length === 0 ? (
                    <div className="serif-body" style={{ fontSize: '0.88rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      No active tables with connected players right now.
                    </div>
                  ) : (
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
                        <thead>
                          <tr style={{ textAlign: 'left', color: '#e6cfa3', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Code</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Table / Script</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Host</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Phase</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Connected</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Seated</th>
                            <th style={{ padding: '0.45rem 0.5rem' }}>Voice</th>
                          </tr>
                        </thead>
                        <tbody>
                          {overview.live.rooms.map((rm) => (
                            <tr key={rm.code} style={{ borderBottom: '1px solid rgba(212, 195, 160, 0.08)' }}>
                              <td style={{ padding: '0.5rem', fontFamily: 'monospace', fontWeight: 700, color: '#f5d99b' }}>
                                {rm.code}
                              </td>
                              <td style={{ padding: '0.5rem' }}>
                                <div style={{ fontWeight: 600, color: '#f2e6cf' }}>{rm.name}</div>
                                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{rm.scriptName}</div>
                              </td>
                              <td style={{ padding: '0.5rem', color: 'var(--text-secondary)' }}>{rm.hostName}</td>
                              <td style={{ padding: '0.5rem', color: 'var(--text-secondary)', textTransform: 'capitalize' }}>
                                {rm.phase} {rm.dayNumber}
                              </td>
                              <td style={{ padding: '0.5rem' }}>
                                <strong>{rm.connectedClients}</strong>{' '}
                                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                                  ({rm.storytellers} ST, {rm.connectedPlayers} P, {rm.spectators} S)
                                </span>
                              </td>
                              <td style={{ padding: '0.5rem', color: 'var(--text-secondary)' }}>{rm.seatedPlayers}</td>
                              <td style={{ padding: '0.5rem', color: 'var(--text-secondary)' }}>{rm.voiceParticipants}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* LiveKit + OpenRouter 2-column grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
                  {/* LiveKit Card */}
                  <section className="card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <Headphones size={16} style={{ color: '#e6cfa3' }} />
                        <h2 className="display-title" style={{ margin: 0, fontSize: '0.92rem', letterSpacing: '0.07em', textTransform: 'uppercase', color: '#f3dfba' }}>
                          LiveKit Voice &amp; Video
                        </h2>
                      </div>
                      <span
                        className="badge"
                        style={{
                          fontSize: '0.68rem',
                          color: overview?.livekit.reachable ? '#bfe8c8' : '#f3c4b8',
                          borderColor: overview?.livekit.reachable ? 'rgba(118, 185, 139, 0.55)' : 'var(--border-subtle)',
                        }}
                      >
                        {!overview?.livekit.configured
                          ? 'Not Configured'
                          : overview.livekit.reachable
                            ? 'Connected'
                            : 'Error'}
                      </span>
                    </div>

                    {overview?.livekit.url && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace', wordBreak: 'break-all' }}>
                        {overview.livekit.url}
                      </div>
                    )}

                    {overview?.livekit.error && (
                      <div style={{ fontSize: '0.8rem', color: '#f2b4ab' }}>{overview.livekit.error}</div>
                    )}

                    {overview?.livekit.reachable && (
                      <>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
                          <div style={{ padding: '0.55rem', borderRadius: '8px', background: 'rgba(212, 195, 160, 0.05)', border: '1px solid var(--border-subtle)' }}>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Rooms</div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#fff0d2' }}>{overview.livekit.activeRooms}</div>
                          </div>
                          <div style={{ padding: '0.55rem', borderRadius: '8px', background: 'rgba(212, 195, 160, 0.05)', border: '1px solid var(--border-subtle)' }}>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Participants</div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#fff0d2' }}>{overview.livekit.totalParticipants}</div>
                          </div>
                          <div style={{ padding: '0.55rem', borderRadius: '8px', background: 'rgba(212, 195, 160, 0.05)', border: '1px solid var(--border-subtle)' }}>
                            <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Publishers</div>
                            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#fff0d2' }}>{overview.livekit.totalPublishers}</div>
                          </div>
                        </div>

                        {overview.livekit.rooms.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', maxHeight: '200px', overflowY: 'auto' }}>
                            {overview.livekit.rooms.map((rm) => (
                              <div
                                key={rm.name}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '0.5rem',
                                  padding: '0.4rem 0.55rem',
                                  borderRadius: '6px',
                                  background: 'rgba(212, 195, 160, 0.04)',
                                  border: '1px solid var(--border-subtle)',
                                  fontSize: '0.78rem',
                                }}
                              >
                                <span style={{ fontFamily: 'monospace', color: '#f2e6cf', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {rm.name}
                                </span>
                                <span style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                                  {rm.numParticipants} in room ({rm.numPublishers} pub)
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="serif-body" style={{ fontSize: '0.84rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                            No active LiveKit voice rooms at the moment.
                          </div>
                        )}
                      </>
                    )}
                  </section>

                  {/* OpenRouter Card */}
                  <section className="card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <Sparkles size={16} style={{ color: '#e6cfa3' }} />
                        <h2 className="display-title" style={{ margin: 0, fontSize: '0.92rem', letterSpacing: '0.07em', textTransform: 'uppercase', color: '#f3dfba' }}>
                          OpenRouter Usage
                        </h2>
                      </div>
                      <span
                        className="badge"
                        style={{
                          fontSize: '0.68rem',
                          color: overview?.openRouter.reachable ? '#bfe8c8' : '#f3c4b8',
                          borderColor: overview?.openRouter.reachable ? 'rgba(118, 185, 139, 0.55)' : 'var(--border-subtle)',
                        }}
                      >
                        {!overview?.openRouter.configured
                          ? 'Not Configured'
                          : overview.openRouter.reachable
                            ? overview.openRouter.isFreeTier
                              ? 'Free Tier'
                              : 'Active'
                            : 'Error'}
                      </span>
                    </div>

                    {overview?.openRouter.model && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                        Model: <code style={{ color: '#f5d99b' }}>{overview.openRouter.model}</code>
                        {overview.openRouter.label ? ` · Key: ${overview.openRouter.label}` : ''}
                      </div>
                    )}

                    {overview?.openRouter.error && (
                      <div style={{ fontSize: '0.8rem', color: '#f2b4ab' }}>{overview.openRouter.error}</div>
                    )}

                    {overview?.openRouter.reachable && (
                      <>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.45rem' }}>
                          {[
                            { label: 'Today', val: overview.openRouter.usageDaily },
                            { label: '7 Days', val: overview.openRouter.usageWeekly },
                            { label: 'Month', val: overview.openRouter.usageMonthly },
                            { label: 'All-Time', val: overview.openRouter.usage },
                          ].map((item) => (
                            <div
                              key={item.label}
                              style={{ padding: '0.5rem', borderRadius: '8px', background: 'rgba(212, 195, 160, 0.05)', border: '1px solid var(--border-subtle)' }}
                            >
                              <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{item.label}</div>
                              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#fff0d2', fontVariantNumeric: 'tabular-nums' }}>
                                {formatUSD(item.val)}
                              </div>
                            </div>
                          ))}
                        </div>

                        {(overview.openRouter.limit != null || overview.openRouter.totalCredits != null) && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            {overview.openRouter.limit != null && (
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>Key Limit</span>
                                <span>
                                  <strong>{formatUSD(overview.openRouter.limitRemaining)}</strong> remaining of{' '}
                                  {formatUSD(overview.openRouter.limit)}
                                </span>
                              </div>
                            )}
                            {overview.openRouter.totalCredits != null && (
                              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>Account Credits</span>
                                <span>
                                  <strong>
                                    {formatUSD(
                                      Math.max(0, overview.openRouter.totalCredits - (overview.openRouter.totalUsage || 0))
                                    )}
                                  </strong>{' '}
                                  remaining ({formatUSD(overview.openRouter.totalUsage)} / {formatUSD(overview.openRouter.totalCredits)})
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </section>
                </div>

                {/* Database + Runtime & Integrations */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
                  <section className="card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <Database size={16} style={{ color: '#e6cfa3' }} />
                      <h2 className="display-title" style={{ margin: 0, fontSize: '0.92rem', letterSpacing: '0.07em', textTransform: 'uppercase', color: '#f3dfba' }}>
                        Platform &amp; Database Stats
                      </h2>
                    </div>

                    {overview && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem', fontSize: '0.82rem' }}>
                        <div style={{ padding: '0.48rem 0.6rem', borderRadius: '7px', background: 'rgba(212, 195, 160, 0.04)', border: '1px solid var(--border-subtle)' }}>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Games Created</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff0d2' }}>
                            {overview.games.totalCreated}{' '}
                            <span style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--text-muted)' }}>
                              (+{overview.games.createdLast7d} 7d)
                            </span>
                          </div>
                        </div>
                        <div style={{ padding: '0.48rem 0.6rem', borderRadius: '7px', background: 'rgba(212, 195, 160, 0.04)', border: '1px solid var(--border-subtle)' }}>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Completed Rounds</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff0d2' }}>
                            {overview.games.completedRounds}{' '}
                            <span style={{ fontSize: '0.72rem', fontWeight: 400, color: 'var(--text-muted)' }}>
                              ({overview.games.statRecords} records)
                            </span>
                          </div>
                        </div>
                        <div style={{ padding: '0.48rem 0.6rem', borderRadius: '7px', background: 'rgba(212, 195, 160, 0.04)', border: '1px solid var(--border-subtle)' }}>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Custom Scripts Saved</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff0d2' }}>{overview.games.customScripts}</div>
                        </div>
                        <div style={{ padding: '0.48rem 0.6rem', borderRadius: '7px', background: 'rgba(212, 195, 160, 0.04)', border: '1px solid var(--border-subtle)' }}>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>Verified / Patreon Users</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#fff0d2' }}>
                            {overview.users.verified} / {overview.users.patreonLinked}
                          </div>
                        </div>
                      </div>
                    )}
                  </section>

                  <section className="card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <Cpu size={16} style={{ color: '#e6cfa3' }} />
                      <h2 className="display-title" style={{ margin: 0, fontSize: '0.92rem', letterSpacing: '0.07em', textTransform: 'uppercase', color: '#f3dfba' }}>
                        Server Runtime &amp; Integrations
                      </h2>
                    </div>

                    {overview && (
                      <>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem 1.1rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          <span>Uptime: <strong style={{ color: '#f2e6cf' }}>{formatUptime(overview.runtime.uptimeSeconds)}</strong></span>
                          <span>Go: <strong style={{ color: '#f2e6cf' }}>{overview.runtime.goVersion}</strong></span>
                          <span>Goroutines: <strong style={{ color: '#f2e6cf' }}>{overview.runtime.goroutines}</strong></span>
                          <span>Memory: <strong style={{ color: '#f2e6cf' }}>{overview.runtime.memAllocMB} MB</strong></span>
                          {overview.runtime.dbPool && (
                            <span>
                              DB Pool:{' '}
                              <strong style={{ color: '#f2e6cf' }}>
                                {overview.runtime.dbPool.acquiredConns}/{overview.runtime.dbPool.totalConns} (max {overview.runtime.dbPool.maxConns})
                              </strong>
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.15rem' }}>
                          {([
                            { label: 'PostgreSQL', on: overview.runtime.dbConnected },
                            { label: 'LiveKit', on: overview.runtime.integrations.livekit },
                            { label: 'OpenRouter', on: overview.runtime.integrations.openRouter },
                            { label: 'Patreon', on: overview.runtime.integrations.patreon },
                            { label: 'Resend Email', on: overview.runtime.integrations.resendEmail },
                            { label: 'Google OAuth', on: overview.runtime.integrations.googleOAuth },
                            { label: 'Discord OAuth', on: overview.runtime.integrations.discordOAuth },
                            { label: 'Twitch OAuth', on: overview.runtime.integrations.twitchOAuth },
                            { label: 'Apple OAuth', on: overview.runtime.integrations.appleOAuth },
                          ]).map((item) => (
                            <span
                              key={item.label}
                              className="badge"
                              style={{
                                fontSize: '0.68rem',
                                padding: '0.14rem 0.45rem',
                                color: item.on ? '#bfe8c8' : 'var(--text-muted)',
                                borderColor: item.on ? 'rgba(118, 185, 139, 0.55)' : 'var(--border-subtle)',
                                background: item.on ? 'rgba(42, 92, 58, 0.22)' : 'transparent',
                              }}
                            >
                              {item.on ? '●' : '○'} {item.label}
                            </span>
                          ))}
                        </div>
                      </>
                    )}
                  </section>
                </div>
              </div>
            )}

            {/* USERS TAB */}
            {activeTab === 'users' && user && (
              <AdminUsersPanel
                variant="embedded"
                currentUserId={user.id}
                refreshSignal={usersRefreshSignal}
                onUserCountChange={setUserCount}
                onSelfNameChange={(displayName) => onUserChange({ ...user, displayName })}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
};
