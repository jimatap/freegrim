import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ExternalLink,
  Eye,
  Feather,
  Flame,
  KeyRound,
  Link2,
  LogOut,
  Mail,
  Menu,
  Pencil,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Unlink,
  Users,
} from 'lucide-react';
import { api, setStoredToken } from '../api/client';
import { isBaseAvatarUrl, loadLocalBaseAvatarUrl, saveLocalBaseAvatarUrl } from '../baseAvatars';
import { useAppConfig } from '../config/appConfig';
import { resolveKeybinds, saveLocalKeybinds } from '../keybinds';
import { applyTokenArtStyle, getTokenArtStyle } from '../tokenArt';
import type { PointerPreference, PointerStyle, UserSession, ViewAsMode } from '../types/game';
import { AdminUsersModal } from './AdminUsersModal';
import { ConfirmModal, type ConfirmConfig } from './ConfirmModal';
import { PersonalStatsModal } from './PersonalStatsModal';
import { SupporterBadge } from './SupporterBadge';
import { UserPreferencesModal, type UserPreferencesValues } from './UserPreferencesModal';
import { VIEW_AS_OPTIONS } from './ViewAsBanner';

export interface SiteUserStatusProps {
  user: UserSession;
  onOpenPreferences: () => void;
}

export const SiteUserStatus: React.FC<SiteUserStatusProps> = ({ user, onOpenPreferences }) => (
  <>
    <span
      className="badge"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.28rem',
        color: '#e6cfa3',
        background: 'var(--accent-brass-dim)',
        borderColor: 'var(--border-brass)',
      }}
    >
      {!user.isGuest && user.role !== 'admin' && user.effectiveTier === 'storyteller' && (
        <BookOpen size={11} color="#e6cfa3" />
      )}
      {!user.isGuest && user.role !== 'admin' && user.effectiveTier === 'player_pro' && (
        <Flame size={11} color="#d99a52" />
      )}
      {user.isGuest
        ? 'Guest'
        : user.role === 'admin'
        ? 'Admin'
        : user.effectiveTier === 'storyteller'
        ? 'Storyteller'
        : user.effectiveTier === 'player_pro'
        ? 'Supporter'
        : 'Player'}
    </span>
    {!user.isGuest ? (
      <button
        type="button"
        className="btn btn-sm"
        style={{ gap: '0.35rem', fontWeight: 500 }}
        title="Edit your display name and pronouns"
        onClick={onOpenPreferences}
      >
        <span>{user.displayName}</span>
        <Pencil size={12} style={{ opacity: 0.7 }} />
      </button>
    ) : (
      <span style={{ fontSize: '0.86rem', fontWeight: 500 }}>{user.displayName}</span>
    )}
  </>
);

export interface SiteMenuProps {
  user: UserSession | null;
  onUserChange: (user: UserSession | null) => void;
  onSetViewAs?: (mode: ViewAsMode) => Promise<void> | void;
  viewAsBusy?: boolean;
  patreonCampaignUrl?: string;
  busy?: boolean;
  onOpenJoin?: () => void;
  onOpenFeatures?: () => void;
  onOpenScriptEditor?: () => void;
  onOpenBuildingScripts?: () => void;
  onOpenContact?: () => void;
  onOpenAdmin?: () => void;
  onOpenSignIn?: () => void;
  onOpenPreferences?: () => void;
  preferencesOpen?: boolean;
  onPreferencesOpenChange?: (open: boolean) => void;
  onConnectPatreon?: () => void;
  onRefreshPatreon?: () => void;
  onUnlinkPatreon?: () => void;
  onSignOut?: () => void;
  onNotice?: (message: string) => void;
  onError?: (message: string) => void;
}

export const SiteMenu: React.FC<SiteMenuProps> = ({
  user,
  onUserChange,
  onSetViewAs,
  viewAsBusy = false,
  patreonCampaignUrl = '',
  busy = false,
  onOpenJoin,
  onOpenFeatures,
  onOpenScriptEditor,
  onOpenBuildingScripts,
  onOpenContact,
  onOpenAdmin,
  onOpenSignIn,
  onOpenPreferences,
  preferencesOpen,
  onPreferencesOpenChange,
  onConnectPatreon,
  onRefreshPatreon,
  onUnlinkPatreon,
  onSignOut,
  onNotice,
  onError,
}) => {
  const appConfig = useAppConfig();
  const [menuOpen, setMenuOpen] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [internalPrefsOpen, setInternalPrefsOpen] = useState(false);
  const [internalBusy, setInternalBusy] = useState(false);
  const [prefsError, setPrefsError] = useState('');
  const [confirmDialog, setConfirmDialog] = useState<ConfirmConfig | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isBusy = busy || internalBusy;
  const effectivePatreonUrl = patreonCampaignUrl || appConfig.patreonCampaignUrl;
  const isManagedPrefs = onOpenPreferences !== undefined;
  const isPrefsModalOpen = preferencesOpen !== undefined ? preferencesOpen : internalPrefsOpen;

  const setPrefsOpen = (next: boolean) => {
    if (onPreferencesOpenChange) {
      onPreferencesOpenChange(next);
    } else {
      setInternalPrefsOpen(next);
    }
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const handleOpenPreferences = () => {
    setMenuOpen(false);
    setPrefsError('');
    if (onOpenPreferences) {
      onOpenPreferences();
    } else {
      setPrefsOpen(true);
    }
  };

  const handleSavePreferences = async (values: UserPreferencesValues) => {
    setPrefsError('');
    setInternalBusy(true);
    try {
      const cleanedName = values.displayName.trim();
      const cleanedPronouns = values.pronouns.trim();
      const cleanedPttKey = values.pttKey && values.pttKey !== 'Space' ? values.pttKey : 'KeyV';

      if (user && !user.isGuest) {
        const res = await api.updateProfile({
          displayName: cleanedName,
          pronouns: cleanedPronouns,
          pttKey: cleanedPttKey,
          nominationPointer: values.nominationPointer,
          pointerPreference: values.pointerPreference,
          tableTheme: user.hasPro ? values.tableTheme : undefined,
          tokenArtStyle: values.tokenArtStyle,
          avatarUrl:
            user.hasPro || isBaseAvatarUrl(values.avatarUrl) || values.avatarUrl === ''
              ? values.avatarUrl
              : undefined,
          waxSealColor: user.hasPro ? values.waxSealColor : undefined,
          speakingColor: user.hasPro ? values.speakingColor : undefined,
          nameplateTheme: values.nameplateTheme,
          nameplateStyle: values.nameplateStyle,
          keybinds: values.keybinds,
        });
        onUserChange(res.user);
      } else if (cleanedName) {
        localStorage.setItem('wt_guest_name', cleanedName);
        if (user && user.isGuest) {
          onUserChange({ ...user, displayName: cleanedName });
        }
      }

      localStorage.setItem('wt_pronouns', cleanedPronouns);
      localStorage.setItem('wt_ptt_key', cleanedPttKey);
      localStorage.setItem('wt_nomination_pointer', values.nominationPointer);
      localStorage.setItem('wt_pointer_preference', values.pointerPreference);
      saveLocalBaseAvatarUrl(values.avatarUrl);
      applyTokenArtStyle(values.tokenArtStyle);
      saveLocalKeybinds(values.keybinds);
      setPrefsOpen(false);
      onNotice?.('Preferences updated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update preferences';
      setPrefsError(msg);
      onError?.(msg);
    } finally {
      setInternalBusy(false);
    }
  };

  const handleConnectPatreon = async () => {
    if (onConnectPatreon) {
      onConnectPatreon();
      return;
    }
    setInternalBusy(true);
    try {
      const res = await api.patreonLink();
      window.location.href = res.url;
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Could not start Patreon link');
      setInternalBusy(false);
    }
  };

  const handleRefreshPatreon = async () => {
    if (onRefreshPatreon) {
      onRefreshPatreon();
      return;
    }
    setInternalBusy(true);
    try {
      const res = await api.patreonRefresh();
      onUserChange(res.user);
      onNotice?.('Patreon membership status refreshed.');
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Failed to refresh Patreon status');
    } finally {
      setInternalBusy(false);
    }
  };

  const executeUnlinkPatreon = async () => {
    setInternalBusy(true);
    try {
      const res = await api.patreonUnlink();
      onUserChange(res.user);
      onNotice?.('Patreon disconnected.');
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Failed to unlink Patreon');
    } finally {
      setInternalBusy(false);
    }
  };

  const handleUnlinkPatreon = () => {
    if (onUnlinkPatreon) {
      onUnlinkPatreon();
      return;
    }
    setConfirmDialog({
      title: 'Disconnect Patreon?',
      message: `Disconnect Patreon from your ${appConfig.appName} account? You can link it again anytime.`,
      confirmLabel: 'Disconnect',
      tone: 'danger',
      onConfirm: () => void executeUnlinkPatreon(),
    });
  };

  const handleSignOut = () => {
    if (onSignOut) {
      onSignOut();
      return;
    }
    setStoredToken(null);
    onUserChange(null);
  };

  return (
    <>
      <div ref={menuRef} style={{ position: 'relative' }}>
        <button
          type="button"
          className={`btn btn-sm ${menuOpen ? 'btn-brass' : ''}`}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <Menu size={14} /> Menu <ChevronDown size={12} />
        </button>

        {menuOpen && (
          <div className="nav-popover" role="menu" style={{ minWidth: '240px' }}>
            <div className="nav-menu-label">Explore</div>
            {onOpenJoin && (
              <button
                type="button"
                className="nav-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenJoin();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={13} color="#c49852" /> Join / Host a Table
                </span>
              </button>
            )}
            {onOpenFeatures && (
              <button
                type="button"
                className="nav-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenFeatures();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Sparkles size={13} color="#c49852" /> Features
                </span>
              </button>
            )}
            {onOpenScriptEditor && (
              <button
                type="button"
                className="nav-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenScriptEditor();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Feather size={13} color="#c49852" /> Script Editor
                </span>
              </button>
            )}
            {onOpenBuildingScripts && (
              <button
                type="button"
                className="nav-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenBuildingScripts();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <BookOpen size={13} /> Building Scripts
                </span>
              </button>
            )}
            {onOpenContact && (
              <button
                type="button"
                className="nav-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenContact();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Mail size={13} /> Contact &amp; Feedback
                </span>
              </button>
            )}

            <div className="nav-menu-sep" />
            <div className="nav-menu-label">Account &amp; Settings</div>
            {(!user || user.isGuest) && onOpenSignIn && (
              <button
                type="button"
                className="nav-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSignIn();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <KeyRound size={13} color="#c49852" /> Sign In
                </span>
              </button>
            )}
            <button
              type="button"
              className="nav-menu-item"
              role="menuitem"
              onClick={handleOpenPreferences}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                <SlidersHorizontal size={13} /> Preferences
              </span>
            </button>

            {user && !user.isGuest && (
              <>
                <button
                  type="button"
                  className="nav-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setShowStatsModal(true);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <BarChart3 size={13} /> Stats
                  </span>
                  <SupporterBadge tier="inner_circle" locked={!user.hasPro} compact />
                </button>

                {!user.patreonLinked ? (
                  <button
                    type="button"
                    className="nav-menu-item"
                    role="menuitem"
                    disabled={isBusy}
                    onClick={() => {
                      setMenuOpen(false);
                      void handleConnectPatreon();
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Link2 size={13} /> Connect Patreon
                    </span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="nav-menu-item"
                      role="menuitem"
                      disabled={isBusy}
                      onClick={() => {
                        setMenuOpen(false);
                        void handleRefreshPatreon();
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <RefreshCw size={13} /> Refresh Patreon
                      </span>
                    </button>
                    <button
                      type="button"
                      className="nav-menu-item"
                      role="menuitem"
                      disabled={isBusy}
                      onClick={() => {
                        setMenuOpen(false);
                        handleUnlinkPatreon();
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Unlink size={13} /> Disconnect Patreon
                      </span>
                    </button>
                  </>
                )}
              </>
            )}

            {effectivePatreonUrl && (
              <a
                href={effectivePatreonUrl}
                target="_blank"
                rel="noreferrer"
                className="nav-menu-item"
                role="menuitem"
                style={{ textDecoration: 'none' }}
                onClick={() => setMenuOpen(false)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ExternalLink size={13} color="#c49852" /> Support on Patreon
                </span>
              </a>
            )}

            <a
              href={appConfig.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="nav-menu-item"
              role="menuitem"
              style={{ textDecoration: 'none' }}
              onClick={() => setMenuOpen(false)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                <ExternalLink size={13} /> View on GitHub
              </span>
            </a>

            {user?.role === 'admin' && (
              <>
                <div className="nav-menu-sep" />
                <div className="nav-menu-label">Admin</div>
                <button
                  type="button"
                  className="nav-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    if (onOpenAdmin) {
                      onOpenAdmin();
                    } else {
                      window.location.href = '/admin';
                    }
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Shield size={13} /> Admin Console
                  </span>
                </button>
                <button
                  type="button"
                  className="nav-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setShowAdminModal(true);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Users size={13} /> Quick Users Modal
                  </span>
                </button>
                {onSetViewAs && (
                  <label
                    className="nav-menu-item"
                    style={{ cursor: 'pointer' }}
                    title={`Preview ${appConfig.appName} as another account tier`}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Eye size={13} color="#c49852" /> View As
                    </span>
                    <select
                      aria-label="View as account type"
                      disabled={viewAsBusy}
                      value=""
                      onChange={(e) => {
                        const val = e.target.value as ViewAsMode;
                        if (val) {
                          setMenuOpen(false);
                          void onSetViewAs(val);
                        }
                      }}
                      style={{
                        background: 'var(--bg-elevated)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '5px',
                        color: 'var(--text-primary)',
                        fontSize: '0.72rem',
                        padding: '0.18rem 0.35rem',
                        outline: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="">Select...</option>
                      {VIEW_AS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value} style={{ background: '#1b1411', color: '#f2e6cf' }}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}

            {user && (
              <>
                <div className="nav-menu-sep" />
                <button
                  type="button"
                  className="nav-menu-item nav-menu-item-danger"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    handleSignOut();
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                    <LogOut size={13} /> Sign Out
                  </span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {!isManagedPrefs && (
        <UserPreferencesModal
          open={isPrefsModalOpen}
          title="Preferences"
          subtitle={
            user && !user.isGuest
              ? `Changes are saved to your ${appConfig.appName} account and synced across devices.`
              : 'Changes are saved in this browser and used when you join a table.'
          }
          initialValues={{
            displayName: user?.displayName || localStorage.getItem('wt_guest_name') || '',
            pronouns: user?.pronouns || localStorage.getItem('wt_pronouns') || '',
            pttKey: user?.pttKey || localStorage.getItem('wt_ptt_key') || 'KeyV',
            nominationPointer:
              (user && !user.isGuest ? user.nominationPointer : undefined) ||
              (localStorage.getItem('wt_nomination_pointer') as PointerStyle) ||
              'clock_hand',
            pointerPreference:
              (user && !user.isGuest ? user.pointerPreference : undefined) ||
              (localStorage.getItem('wt_pointer_preference') as PointerPreference) ||
              'storyteller',
            tableTheme: user?.tableTheme || 'parchment_wax',
            tokenArtStyle: (user && !user.isGuest ? user.tokenArtStyle : undefined) || getTokenArtStyle(),
            avatarUrl:
              (user && !user.isGuest ? user.avatarUrl : undefined) || loadLocalBaseAvatarUrl(),
            waxSealColor: user?.waxSealColor || 'crimson',
            speakingColor: user?.speakingColor || 'amber',
            nameplateTheme: user?.nameplateTheme || 'none',
            nameplateStyle: user?.nameplateStyle || 'halo',
            keybinds: resolveKeybinds(
              user && !user.isGuest ? user.keybinds : undefined,
              user?.pttKey || localStorage.getItem('wt_ptt_key') || 'KeyV'
            ),
          }}
          showPointerOption={!!user?.canHost}
          hasPro={!!user?.hasPro}
          isGuest={!user || user.isGuest}
          allowEmptyDisplayName={!user || user.isGuest}
          busy={isBusy}
          error={prefsError}
          onClose={() => setPrefsOpen(false)}
          onSave={handleSavePreferences}
        />
      )}

      {user && !user.isGuest && (
        <PersonalStatsModal
          open={showStatsModal}
          hasPro={!!user.hasPro}
          onClose={() => setShowStatsModal(false)}
        />
      )}

      {user?.role === 'admin' && (
        <AdminUsersModal
          open={showAdminModal}
          currentUserId={user.id}
          onSelfNameChange={(newName) => onUserChange({ ...user, displayName: newName })}
          onClose={() => setShowAdminModal(false)}
        />
      )}

      <ConfirmModal config={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </>
  );
};
