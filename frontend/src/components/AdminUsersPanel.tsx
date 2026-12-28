import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Mail,
  Pencil,
  Search,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { api } from '../api/client';
import type { AdminUser, MembershipTier } from '../types/game';
import { ConfirmModal, type ConfirmConfig } from './ConfirmModal';

interface Props {
  currentUserId: string;
  onSelfNameChange?: (newName: string) => void;
  onUserCountChange?: (count: number) => void;
  refreshSignal?: number;
  headerActions?: React.ReactNode;
  variant?: 'modal' | 'embedded';
}

type UserFilter = 'all' | 'admins' | 'supporters' | 'patreon' | 'unverified';

export const AdminUsersPanel: React.FC<Props> = ({
  currentUserId,
  onSelfNameChange,
  onUserCountChange,
  refreshSignal = 0,
  headerActions,
  variant = 'embedded',
}) => {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [lastInviteUrl, setLastInviteUrl] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Invite / create user form
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'player' | 'admin'>('player');
  const [newGratis, setNewGratis] = useState<MembershipTier>('storyteller');
  const [creating, setCreating] = useState(false);

  // Inline password reset & rename state
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmConfig | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.adminListUsers();
      setUsers(res.users);
      onUserCountChange?.(res.users.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [onUserCountChange]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers, refreshSignal]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (userFilter === 'admins' && u.role !== 'admin') return false;
      if (userFilter === 'supporters' && u.effectiveTier === 'none') return false;
      if (userFilter === 'patreon' && !u.patreonLinked) return false;
      if (userFilter === 'unverified' && u.emailVerified) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, search, userFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLastInviteUrl('');
    setCreating(true);
    try {
      const res = await api.adminCreateUser({
        displayName: newName.trim() || undefined,
        email: newEmail.trim(),
        password: newPassword.trim() || undefined,
        role: newRole,
        gratisTier: newGratis,
      });
      setUsers((prev) => {
        const next = [res.user, ...prev];
        onUserCountChange?.(next.length);
        return next;
      });
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setShowCreate(false);
      if (res.inviteUrl) {
        setLastInviteUrl(res.inviteUrl);
        setNotice(
          res.emailSent
            ? `Invited ${res.user.email}. An invite email was sent so they can finish setup.`
            : `Invited ${res.user.email}. Copy and send them the invite link below (email delivery is not configured).`
        );
      } else {
        setNotice(`Created account for ${res.user.email}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite user.');
    } finally {
      setCreating(false);
    }
  };

  const handleResendInvite = async (u: AdminUser) => {
    setBusyUserId(u.id);
    setError('');
    setNotice('');
    setLastInviteUrl('');
    try {
      const res = await api.adminResendInvite(u.id);
      setLastInviteUrl(res.inviteUrl);
      setNotice(
        res.emailSent
          ? `Fresh invite email sent to ${u.email}.`
          : `Generated fresh invite link for ${u.email} (copy below).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend invite.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleUpdate = async (
    id: string,
    patch: {
      displayName?: string;
      role?: 'player' | 'storyteller' | 'admin';
      gratisTier?: MembershipTier;
      password?: string;
    }
  ) => {
    setBusyUserId(id);
    setError('');
    setNotice('');
    try {
      const res = await api.adminUpdateUser(id, patch);
      setUsers((prev) => prev.map((u) => (u.id === id ? res.user : u)));
      if (patch.displayName) {
        setRenameTargetId(null);
        setRenameDraft('');
        setNotice(`Renamed user to ${res.user.displayName}.`);
        if (id === currentUserId && onSelfNameChange) {
          onSelfNameChange(res.user.displayName);
        }
      } else if (patch.password) {
        setResetTargetId(null);
        setResetPassword('');
        setNotice(`Password updated for ${res.user.displayName}.`);
      } else {
        setNotice(`Updated ${res.user.displayName}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setBusyUserId(null);
    }
  };

  const executeDelete = async (u: AdminUser) => {
    setBusyUserId(u.id);
    setError('');
    setNotice('');
    try {
      await api.adminDeleteUser(u.id);
      setUsers((prev) => {
        const next = prev.filter((item) => item.id !== u.id);
        onUserCountChange?.(next.length);
        return next;
      });
      setNotice(`Deleted ${u.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleDelete = (u: AdminUser) => {
    setConfirmDialog({
      title: `Delete ${u.displayName}?`,
      message: `Permanently delete account "${u.displayName}" (${u.email})? This also deletes all of their saved scripts.`,
      confirmLabel: 'Delete Account',
      tone: 'danger',
      onConfirm: () => void executeDelete(u),
    });
  };

  const handleCopyInvite = async () => {
    if (!lastInviteUrl) return;
    try {
      await navigator.clipboard.writeText(lastInviteUrl);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const adminCount = users.filter((u) => u.role === 'admin').length;
  const hostCount = users.filter((u) => u.canHost).length;
  const totalScripts = users.reduce((sum, u) => sum + u.scriptCount, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
          {variant === 'modal' && <Shield size={19} color="#c49852" />}
          <div>
            {variant === 'modal' && (
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.3rem', color: '#f2e6cf' }}>
                User Management
              </h2>
            )}
            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              {users.length} accounts · {adminCount} admin · {hostCount} can host · {totalScripts} saved scripts
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setShowCreate((v) => !v)}
          >
            <UserPlus size={13} /> {showCreate ? 'Cancel' : 'Invite User'}
          </button>
          {headerActions}
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: '0.55rem 0.75rem',
            borderRadius: '6px',
            background: 'var(--accent-wax-dim)',
            border: '1px solid var(--border-wax)',
            color: '#f2b8ad',
            fontSize: '0.8rem',
          }}
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          style={{
            padding: '0.6rem 0.8rem',
            borderRadius: '6px',
            background: 'var(--accent-sage-dim)',
            border: '1px solid rgba(126, 168, 116, 0.35)',
            color: '#a5c79b',
            fontSize: '0.8rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
        >
          <span>{notice}</span>
          {lastInviteUrl && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
              <code style={{ fontSize: '0.74rem', color: '#f7e1a8', wordBreak: 'break-all' }}>{lastInviteUrl}</code>
              <button type="button" className="btn btn-sm" onClick={() => void handleCopyInvite()}>
                {copiedInvite ? <Check size={12} /> : <Copy size={12} />}
                {copiedInvite ? 'Copied!' : 'Copy Invite Link'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Invite / Create User Inline Form */}
      {showCreate && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          style={{
            padding: '0.9rem',
            borderRadius: '8px',
            background: 'rgba(16, 12, 10, 0.72)',
            border: '1px solid var(--border-brass)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: '0.65rem',
            alignItems: 'end',
          }}
        >
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Email (required)
            </label>
            <input
              className="input"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="elena@example.com"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Initial Name (optional)
            </label>
            <input
              className="input"
              maxLength={40}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="They can change this"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Password (optional)
            </label>
            <input
              className="input"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Blank = send invite"
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Role
            </label>
            <select
              className="input"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as 'player' | 'admin')}
            >
              <option value="player">Member</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
              Gratis Access (Tester Override)
            </label>
            <select
              className="input"
              value={newGratis}
              onChange={(e) => setNewGratis(e.target.value as MembershipTier)}
            >
              <option value="none">None (Patreon only)</option>
              <option value="storyteller">Gratis Supporter ($4)</option>
            </select>
          </div>
          <button
            className="btn btn-primary"
            type="submit"
            disabled={creating || !newEmail.trim()}
          >
            <Mail size={14} /> {creating ? 'Saving...' : newPassword.trim() ? 'Create User' : 'Send Invite'}
          </button>
        </form>
      )}

      {/* Search & Filter Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', minWidth: '220px', flex: '1 1 240px' }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: '0.6rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="input"
            style={{ paddingLeft: '1.9rem', width: '100%' }}
            placeholder="Search users by name, email, or role..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {([
          { id: 'all', label: `All (${users.length})` },
          { id: 'admins', label: 'Admins' },
          { id: 'supporters', label: 'Supporters' },
          { id: 'patreon', label: 'Patreon' },
          { id: 'unverified', label: 'Unverified' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`btn btn-sm ${userFilter === tab.id ? 'btn-primary' : ''}`}
            onClick={() => setUserFilter(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Users List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {loading ? (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', padding: '0.5rem 0' }}>
            Loading accounts...
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', padding: '0.5rem 0' }}>
            No matching accounts found.
          </div>
        ) : (
          filtered.map((u) => {
            const isSelf = u.id === currentUserId;
            const busy = busyUserId === u.id;
            const isResetting = resetTargetId === u.id;
            const isRenaming = renameTargetId === u.id;
            return (
              <div
                key={u.id}
                style={{
                  padding: '0.7rem 0.8rem',
                  borderRadius: '8px',
                  background: 'var(--bg-elevated)',
                  border: `1px solid ${isSelf ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.55rem',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem' }}>
                  <div style={{ minWidth: '180px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600, fontSize: '0.9rem' }}>
                      <span>{u.displayName}</span>
                      <button
                        type="button"
                        title="Edit display name"
                        disabled={busy}
                        onClick={() => {
                          setRenameTargetId(isRenaming ? null : u.id);
                          setRenameDraft(u.displayName);
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--text-muted)',
                          padding: '0.1rem 0.2rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                      {isSelf && (
                        <span
                          className="badge"
                          style={{ color: '#e6cfa3', background: 'var(--accent-brass-dim)', borderColor: 'var(--border-brass)' }}
                        >
                          You
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
                      <span>{u.email || '(no email)'}</span>
                      {!u.emailVerified && (
                        <span
                          className="badge"
                          style={{ color: '#e6cfa3', background: 'var(--accent-brass-dim)', borderColor: 'var(--border-brass)' }}
                        >
                          Unverified
                        </span>
                      )}
                      <span>· {u.scriptCount} {u.scriptCount === 1 ? 'script' : 'scripts'}</span>
                      <span>· Joined {new Date(u.createdAt).toLocaleDateString()}</span>
                      {u.role === 'admin' ? (
                        <span
                          className="badge"
                          style={{ color: '#e6cfa3', background: 'var(--accent-brass-dim)', borderColor: 'var(--border-brass)' }}
                        >
                          Admin
                        </span>
                      ) : u.effectiveTier === 'storyteller' || u.effectiveTier === 'player_pro' ? (
                        <span
                          className="badge"
                          style={{ color: '#a5c79b', background: 'var(--accent-sage-dim)', borderColor: 'rgba(126, 168, 116, 0.4)' }}
                        >
                          Supporter{u.patreonTier === 'storyteller' || u.patreonTier === 'player_pro' ? ' (Patreon)' : ' (Gratis)'}
                        </span>
                      ) : u.patreonLinked ? (
                        <span
                          className="badge"
                          style={{ color: 'var(--text-secondary)', background: 'rgba(255,255,255,0.04)', borderColor: 'var(--border-subtle)' }}
                        >
                          Patreon: Free
                        </span>
                      ) : null}
                      {u.patreonLinked && u.effectiveTier !== 'none' && u.patreonTier !== u.effectiveTier && (
                        <span
                          className="badge"
                          style={{ color: 'var(--text-muted)', background: 'rgba(255,255,255,0.03)', borderColor: 'var(--border-subtle)' }}
                        >
                          Patreon linked
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
                    <select
                      className="input"
                      style={{ width: 'auto', padding: '0.32rem 0.5rem', fontSize: '0.78rem' }}
                      disabled={busy}
                      value={u.role === 'admin' ? 'admin' : 'player'}
                      onChange={(e) =>
                        void handleUpdate(u.id, { role: e.target.value as 'player' | 'admin' })
                      }
                      title="Account role (Member or site Admin)"
                    >
                      <option value="player">Member</option>
                      <option value="admin">Admin</option>
                    </select>

                    <select
                      className="input"
                      style={{ width: 'auto', padding: '0.32rem 0.5rem', fontSize: '0.78rem' }}
                      disabled={busy}
                      value={u.gratisTier}
                      onChange={(e) => {
                        const nextGratis = e.target.value as MembershipTier;
                        const patch: { gratisTier: MembershipTier; role?: 'player' } = { gratisTier: nextGratis };
                        if (u.role === 'storyteller') {
                          patch.role = 'player';
                        }
                        void handleUpdate(u.id, patch);
                      }}
                      title="Access tier override (takes precedence over Patreon)"
                    >
                      <option value="none">Access: Patreon / Free</option>
                      {u.gratisTier === 'player_pro' && (
                        <option value="player_pro">Gratis: Supporter (Pro)</option>
                      )}
                      <option value="storyteller">Gratis: Supporter</option>
                    </select>

                    {!u.emailVerified && u.email && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        title="Resend invite email & get fresh link"
                        onClick={() => void handleResendInvite(u)}
                      >
                        <Mail size={13} />
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      title="Reset password"
                      onClick={() => {
                        setResetTargetId(isResetting ? null : u.id);
                        setResetPassword('');
                      }}
                    >
                      <KeyRound size={13} />
                    </button>

                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={isSelf || busy}
                      title={isSelf ? 'Cannot delete your own account' : 'Delete user'}
                      onClick={() => handleDelete(u)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {isRenaming && (
                  <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', paddingTop: '0.2rem' }}>
                    <input
                      className="input"
                      minLength={2}
                      maxLength={40}
                      placeholder="New display name (2-40 chars)"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && renameDraft.trim().length >= 2) {
                          void handleUpdate(u.id, { displayName: renameDraft.trim() });
                        }
                      }}
                      style={{ padding: '0.38rem 0.6rem', fontSize: '0.8rem' }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy || renameDraft.trim().length < 2}
                      onClick={() => void handleUpdate(u.id, { displayName: renameDraft.trim() })}
                    >
                      Save Name
                    </button>
                  </div>
                )}

                {isResetting && (
                  <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', paddingTop: '0.2rem' }}>
                    <input
                      className="input"
                      type="password"
                      minLength={8}
                      placeholder="New password (at least 8 characters)"
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      style={{ padding: '0.38rem 0.6rem', fontSize: '0.8rem' }}
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy || resetPassword.length < 8}
                      onClick={() => void handleUpdate(u.id, { password: resetPassword })}
                    >
                      Set Password
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <ConfirmModal config={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </div>
  );
};
