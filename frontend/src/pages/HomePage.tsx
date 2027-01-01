import React, { useEffect, useState } from 'react';
import { BookOpen, Crown, ExternalLink, Eye, Feather, KeyRound, Link2, Mail, Pencil, Play, RefreshCw, Shield, SlidersHorizontal, Sparkles, Trash2, Upload, UserPlus, Users } from 'lucide-react';
import { MAX_SCRIPT_BYTES, api, setStoredToken } from '../api/client';
import { isBaseAvatarUrl, loadLocalBaseAvatarUrl, saveLocalBaseAvatarUrl } from '../baseAvatars';
import { ConfirmModal, type ConfirmConfig } from '../components/ConfirmModal';
import { FossNotice } from '../components/FossNotice';
import { SiteMenu, SiteUserStatus } from '../components/SiteMenu';
import { SupporterBadge } from '../components/SupporterBadge';
import { useAppConfig } from '../config/appConfig';
import {
  UserPreferencesModal,
  type UserPreferencesValues,
} from '../components/UserPreferencesModal';
import {
  AuthModal,
  OAuthOnboardingModal,
  PTT_KEY_PRESETS,
  type AuthProvidersStatus,
  type OAuthOnboardingState,
  type OAuthPopupPayload,
  type OAuthProviderKey,
} from '../components/AuthModals';
import { applyTokenArtStyle, getTokenArtStyle } from '../tokenArt';
import { resolveKeybinds, saveLocalKeybinds } from '../keybinds';
import {
  extractAndStripSecretKnockFromUrl,
  generateRandomSecretKnock,
  getStoredSecretKnock,
  saveStoredSecretKnock,
} from '../utils/secretKnock';
import type { PointerPreference, PointerStyle, Script, ScriptSummary, UserSession, ViewAsMode } from '../types/game';

interface Props {
  user: UserSession | null;
  initialJoinCode?: string;
  initialCoHostToken?: string;
  initialAuthModal?: 'login' | 'register' | null;
  onConsumeInitialAuthModal?: () => void;
  onUserChange: (u: UserSession | null) => void;
  onSetViewAs?: (mode: ViewAsMode) => Promise<void> | void;
  viewAsBusy?: boolean;
  onEnterGame: (
    code: string,
    name: string,
    asHost: boolean,
    playerId?: string,
    pronouns?: string,
    asSpectator?: boolean,
    coHostToken?: string
  ) => void;
  onOpenLegal?: (doc: 'privacy' | 'terms') => void;
  onOpenScriptEditor?: (scriptId?: string) => void;
  onOpenFeatures?: () => void;
  onOpenBuildingScripts?: () => void;
  onOpenContact?: () => void;
  onOpenAdmin?: () => void;
}

export const HomePage: React.FC<Props> = ({ user, initialJoinCode = '', initialCoHostToken = '', initialAuthModal = null, onConsumeInitialAuthModal, onUserChange, onSetViewAs, viewAsBusy = false, onEnterGame, onOpenLegal, onOpenScriptEditor, onOpenFeatures, onOpenBuildingScripts, onOpenContact, onOpenAdmin }) => {
  const appConfig = useAppConfig();
  const [scripts, setScripts] = useState<ScriptSummary[]>([]);
  const [selectedScript, setSelectedScript] = useState('');
  const [uploadedScript, setUploadedScript] = useState<Script | null>(null);
  const [showScriptUrlForm, setShowScriptUrlForm] = useState(false);
  const [scriptUrl, setScriptUrl] = useState('');
  const [gameName, setGameName] = useState('');
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [guestName, setGuestName] = useState(
    () => user?.displayName || localStorage.getItem('wt_guest_name') || ''
  );
  const [pronouns, setPronouns] = useState(() => localStorage.getItem('wt_pronouns') || '');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [patreonInfo, setPatreonInfo] = useState<{ configured: boolean; campaignUrl: string }>({
    configured: false,
    campaignUrl: '',
  });
  const [authProviders, setAuthProviders] = useState<AuthProvidersStatus>({
    discord: false,
    google: false,
    patreon: false,
    twitch: false,
    apple: false,
    magicLink: true,
  });
  const [oauthOnboarding, setOauthOnboarding] = useState<OAuthOnboardingState | null>(null);

  const [authModal, setAuthModal] = useState<'login' | 'register' | null>(initialAuthModal);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmConfig | null>(null);
  const [showPreferencesModal, setShowPreferencesModal] = useState(false);
  const [createSecretKnock, setCreateSecretKnock] = useState('');
  const [createSecretKnockScope, setCreateSecretKnockScope] = useState<'all' | 'players'>('all');
  const [joinSecretKnock, setJoinSecretKnock] = useState(() =>
    initialJoinCode
      ? extractAndStripSecretKnockFromUrl(initialJoinCode) || getStoredSecretKnock(initialJoinCode)
      : ''
  );
  const [joinKnockError, setJoinKnockError] = useState('');
  const [joinRoomKnockInfo, setJoinRoomKnockInfo] = useState<{
    hasSecretKnock: boolean;
    scope: 'all' | 'players' | '';
    knockValid: boolean;
  } | null>(null);

  useEffect(() => {
    const trimmed = joinCode.trim().toUpperCase();
    if (trimmed.length !== 6) {
      setJoinRoomKnockInfo(null);
      setJoinKnockError('');
      return;
    }
    let cancelled = false;
    const stored = joinSecretKnock.trim() || getStoredSecretKnock(trimmed);
    const timer = window.setTimeout(() => {
      api
        .getGame(trimmed, stored, false)
        .then((res) => {
          if (cancelled) return;
          setJoinRoomKnockInfo({
            hasSecretKnock: Boolean(res.hasSecretKnock),
            scope: res.secretKnockScope || '',
            knockValid: res.knockValid !== false,
          });
        })
        .catch(() => {
          if (!cancelled) setJoinRoomKnockInfo(null);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [joinCode, joinSecretKnock]);

  useEffect(() => {
    if (initialAuthModal) {
      setAuthModal(initialAuthModal);
      onConsumeInitialAuthModal?.();
    }
  }, [initialAuthModal, onConsumeInitialAuthModal]);
  const [inviteModal, setInviteModal] = useState<{
    token: string;
    email: string;
    gratisTier: string;
  } | null>(null);
  const [inviteDisplayName, setInviteDisplayName] = useState('');
  const [invitePronouns, setInvitePronouns] = useState('');
  const [invitePttKey, setInvitePttKey] = useState('KeyV');
  const [invitePassword, setInvitePassword] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [registerPttKey, setRegisterPttKey] = useState('KeyV');

  const applyOAuthPayload = (payload: OAuthPopupPayload) => {
    setBusy(false);
    if (payload.mode === 'error') {
      setError(payload.error || 'Sign-in could not be completed.');
      return;
    }
    if (payload.mode === 'signed_in' && payload.token && payload.user) {
      setStoredToken(payload.token);
      onUserChange(payload.user);
      setAuthModal(null);
      setOauthOnboarding(null);
      setError('');
      setNotice(`Welcome back, ${payload.user.displayName}!`);
      return;
    }
    if (payload.mode === 'needs_onboarding' && payload.pendingToken) {
      setAuthModal(null);
      setError('');
      setOauthOnboarding({
        pendingToken: payload.pendingToken,
        provider: payload.provider || 'oauth',
        email: payload.email || '',
        suggestedHandle: payload.suggestedHandle,
      });
    }
  };

  useEffect(() => {
    api
      .patreonInfo()
      .then((info) => setPatreonInfo(info))
      .catch(() => {});

    api
      .authProviders()
      .then((p) => setAuthProviders(p))
      .catch(() => {});

    // Handle OAuth popout callback messages (strict origin check to prevent Login CSRF).
    const allowedPopupOrigins = new Set<string>([window.location.origin]);
    if (import.meta.env.DEV) {
      allowedPopupOrigins.add('http://localhost:8080');
      allowedPopupOrigins.add('http://127.0.0.1:8080');
    }
    const onMessage = (event: MessageEvent) => {
      if (!allowedPopupOrigins.has(event.origin)) return;
      if (!event.data || event.data.type !== 'grimcircle_oauth' || !event.data.payload) return;
      applyOAuthPayload(event.data.payload as OAuthPopupPayload);
    };
    window.addEventListener('message', onMessage);

    // Handle redirect-fallback hash (#oauth=...) if popups were blocked.
    if (window.location.hash.startsWith('#oauth=')) {
      const encoded = window.location.hash.slice('#oauth='.length);
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
      try {
        const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
        const jsonStr = atob(b64);
        const parsed = JSON.parse(jsonStr) as OAuthPopupPayload;
        applyOAuthPayload(parsed);
      } catch {
        setError('Could not read sign-in response. Please try again.');
      }
    }

    const params = new URLSearchParams(window.location.search);
    const magicToken = params.get('magic');
    if (magicToken) {
      setBusy(true);
      api
        .verifyMagicLink(magicToken)
        .then((res) => {
          if (res.mode === 'signed_in') {
            onUserChange(res.user);
            setNotice(`Welcome back, ${res.user.displayName}!`);
          } else {
            setOauthOnboarding({
              pendingToken: res.pendingToken,
              provider: res.provider || 'email',
              email: res.email || '',
            });
          }
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Sign-in link is invalid or has expired.');
        })
        .finally(() => setBusy(false));
      params.delete('magic');
      const qs = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }

    const inviteToken = params.get('invite');
    if (inviteToken) {
      api
        .getInviteInfo(inviteToken)
        .then((info) => {
          setInviteModal({ token: inviteToken, email: info.email, gratisTier: info.gratisTier });
          setInviteDisplayName(info.displayName || '');
          setInvitePronouns('');
          setInvitePassword('');
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Invitation link is invalid or has expired.');
        });
      params.delete('invite');
      const qs = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }

    const verifyToken = params.get('verify');
    if (verifyToken) {
      api
        .verifyEmail(verifyToken)
        .then(() => {
          setNotice(`Email verified! Your ${appConfig.appName} account is confirmed.`);
          return api.me().then((res) => onUserChange(res.user)).catch(() => {});
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Email verification link is invalid or expired.');
        });
      params.delete('verify');
      const qs = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }

    const patreonStatus = params.get('patreon');
    if (patreonStatus) {
      if (patreonStatus === 'linked') {
        setNotice('Patreon account linked! Your membership tier has been synced.');
        api
          .me()
          .then((res) => onUserChange(res.user))
          .catch(() => {});
      } else if (patreonStatus === 'error') {
        setError(`Patreon link failed: ${params.get('reason') || 'unknown error'}`);
      }
      params.delete('patreon');
      params.delete('reason');
      const qs = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : ''));
    }
    const onPageShow = () => setBusy(false);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    if (!user || user.isGuest) {
      setScripts([]);
      setSelectedScript('');
      return;
    }
    api
      .listScripts()
      .then((res) => {
        setScripts(res.scripts);
        if (res.scripts.length > 0) {
          setSelectedScript((prev) =>
            res.scripts.some((s) => s.id === prev) ? prev : res.scripts[0].id
          );
        } else {
          setSelectedScript('');
        }
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (user?.displayName) setGuestName(user.displayName);
    if (user?.pronouns) {
      setPronouns(user.pronouns);
      localStorage.setItem('wt_pronouns', user.pronouns);
    }
    if (user?.pttKey) {
      localStorage.setItem('wt_ptt_key', user.pttKey);
    }
  }, [user]);

  useEffect(() => {
    if (initialJoinCode) setJoinCode(initialJoinCode.toUpperCase());
  }, [initialJoinCode]);

  const handleUploadScriptFile = async (file?: File) => {
    if (!file) return;
    setError('');
    setNotice('');
    if (file.size > MAX_SCRIPT_BYTES) {
      setError('Script file exceeds maximum allowed size of 512 KB.');
      return;
    }
    setBusy(true);
    try {
      const raw = await file.text();
      const res = await api.uploadScript(raw);
      if (res.saved) {
        const listRes = await api.listScripts();
        setScripts(listRes.scripts);
        setSelectedScript(res.script.id);
        setUploadedScript(null);
      } else {
        setUploadedScript(res.script);
        setSelectedScript('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid script JSON');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadScriptFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const trimmed = scriptUrl.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        setError('Script URL must use https://');
        return;
      }
    } catch {
      setError('Enter a valid https:// URL to a JSON script.');
      return;
    }

    setBusy(true);
    try {
      const res = await api.loadScriptFromUrl(trimmed);
      if (res.saved) {
        const listRes = await api.listScripts();
        setScripts(listRes.scripts);
        setSelectedScript(res.script.id);
        setUploadedScript(null);
      } else {
        setUploadedScript(res.script);
        setSelectedScript('');
      }
      setScriptUrl('');
      setShowScriptUrlForm(false);
      setNotice(`Loaded "${res.script.name}" from HTTPS URL.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load script from URL');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteScript = async (id: string) => {
    setError('');
    try {
      await api.deleteScript(id);
      setScripts((prev) => {
        const next = prev.filter((s) => s.id !== id);
        if (selectedScript === id) {
          setSelectedScript(next[0]?.id || '');
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete script');
    }
  };

  const hasScript = Boolean(selectedScript || uploadedScript);

  const handleCreateGame = async () => {
    if (!hasScript) {
      setError('Upload or select a script before opening a Grimoire.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const hostName = user?.displayName || guestName.trim() || 'Storyteller';
      const cleanedKnock = createSecretKnock.trim();
      const res = await api.createGame({
        name: gameName.trim() || undefined,
        scriptId: selectedScript || undefined,
        script: uploadedScript || undefined,
        hostName,
        secretKnock: cleanedKnock || undefined,
        secretKnockScope: cleanedKnock ? createSecretKnockScope : undefined,
      });
      if (cleanedKnock) {
        saveStoredSecretKnock(res.code, cleanedKnock);
      }
      onEnterGame(res.code, hostName, true, res.hostId, pronouns.trim() || user?.pronouns?.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create game');
    } finally {
      setBusy(false);
    }
  };

  const joinRoom = async (asSpectator: boolean) => {
    setError('');
    const code = joinCode.trim().toUpperCase();
    const name = guestName.trim() || user?.displayName || '';
    if (!code) {
      setError('Enter a 6-character room code.');
      return;
    }
    if (!name) {
      setError('Enter a display name to join.');
      return;
    }
    setBusy(true);
    setJoinKnockError('');
    try {
      const effectiveKnock = joinSecretKnock.trim() || getStoredSecretKnock(code);
      const gameInfo = await api.getGame(code, effectiveKnock, asSpectator);
      setJoinRoomKnockInfo({
        hasSecretKnock: Boolean(gameInfo.hasSecretKnock),
        scope: gameInfo.secretKnockScope || '',
        knockValid: gameInfo.knockValid !== false,
      });
      if (gameInfo.hasSecretKnock && gameInfo.knockValid === false) {
        const msg = effectiveKnock
          ? 'That Secret Knock did not match. Please check with the Storyteller.'
          : gameInfo.secretKnockScope === 'players'
          ? 'This table requires a Secret Knock to join as a player (or watch as a spectator below).'
          : 'This table requires a Secret Knock from the Storyteller to enter.';
        setJoinKnockError(msg);
        setError(msg);
        return;
      }
      if (effectiveKnock) {
        saveStoredSecretKnock(code, effectiveKnock);
      }
      const useCoHostToken =
        initialCoHostToken && code === initialJoinCode.trim().toUpperCase()
          ? initialCoHostToken
          : undefined;
      if (!user) {
        const g = await api.guest(name);
        onUserChange(g.user);
        onEnterGame(code, g.user.displayName, false, g.user.id, pronouns.trim(), asSpectator, useCoHostToken);
      } else {
        onEnterGame(code, name, false, user.id, pronouns.trim(), asSpectator, useCoHostToken);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join game room');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinGame = async (e: React.FormEvent) => {
    e.preventDefault();
    await joinRoom(false);
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteModal) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const cleanedPronouns = invitePronouns.trim();
      const res = await api.acceptInvite(
        inviteModal.token,
        inviteDisplayName.trim(),
        invitePassword,
        cleanedPronouns,
        invitePttKey
      );
      if (cleanedPronouns) {
        localStorage.setItem('wt_pronouns', cleanedPronouns);
        setPronouns(cleanedPronouns);
      }
      localStorage.setItem('wt_ptt_key', invitePttKey);
      onUserChange(res.user);
      setInviteModal(null);
      setInvitePronouns('');
      setInvitePassword('');
      setNotice(`Welcome to ${appConfig.appName}, ${res.user.displayName}! Your account is verified and ready.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete account setup');
    } finally {
      setBusy(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (authModal === 'register') {
        const res = await api.register(email, password, displayName, registerPttKey);
        localStorage.setItem('wt_ptt_key', registerPttKey);
        onUserChange(res.user);
      } else {
        const res = await api.login(email, password);
        onUserChange(res.user);
      }
      setAuthModal(null);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const handleStartOAuth = (provider: OAuthProviderKey) => {
    setError('');
    setNotice('');
    const width = 500;
    const height = 660;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
    const popup = window.open(
      `/api/auth/oauth/${encodeURIComponent(provider)}/start?popup=1`,
      'grimcircle_oauth_popup',
      `width=${width},height=${height},left=${left},top=${top},popup=yes,resizable=yes,scrollbars=yes`
    );
    if (!popup) {
      // Browser blocked popups; fall back gracefully to full-page redirect.
      window.location.href = `/api/auth/oauth/${encodeURIComponent(provider)}/start`;
      return;
    }
    popup.focus();
  };

  const handleRequestMagicLink = async (targetEmail: string) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await api.requestMagicLink(targetEmail.trim());
      setAuthModal(null);
      setNotice(
        res.devMode
          ? 'Sign-in link generated! Check the server terminal logs (RESEND_API_KEY is unset in local dev).'
          : `We sent a one-time sign-in link to ${targetEmail.trim()}. Check your inbox!`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send sign-in link');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOAuthOnboarding = async (chosenName: string, chosenPronouns: string) => {
    if (!oauthOnboarding) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await api.completeOAuthSignup(oauthOnboarding.pendingToken, chosenName, chosenPronouns);
      if (chosenPronouns) {
        localStorage.setItem('wt_pronouns', chosenPronouns);
        setPronouns(chosenPronouns);
      }
      onUserChange(res.user);
      setOauthOnboarding(null);
      setNotice(`Welcome to ${appConfig.appName}, ${res.user.displayName}! Your account is ready.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finish account setup');
    } finally {
      setBusy(false);
    }
  };

  const handleConnectPatreon = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await api.patreonLink();
      window.location.href = res.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Patreon link');
      setBusy(false);
    }
  };

  const handleRefreshPatreon = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await api.patreonRefresh();
      onUserChange(res.user);
      setNotice('Patreon membership status refreshed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh Patreon status');
    } finally {
      setBusy(false);
    }
  };

  const executeUnlinkPatreon = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await api.patreonUnlink();
      onUserChange(res.user);
      setNotice('Patreon disconnected.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlink Patreon');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlinkPatreon = () => {
    setConfirmDialog({
      title: 'Disconnect Patreon?',
      message: `Disconnect Patreon from your ${appConfig.appName} account? You can link it again anytime.`,
      confirmLabel: 'Disconnect',
      tone: 'danger',
      onConfirm: () => void executeUnlinkPatreon(),
    });
  };

  const handleResendVerification = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await api.resendVerification();
      if (res.alreadyVerified) {
        setNotice('Your email is already verified.');
        api.me().then((me) => onUserChange(me.user)).catch(() => {});
      } else {
        setNotice('Verification email sent! Check your inbox.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend verification email');
    } finally {
      setBusy(false);
    }
  };

  const openPreferencesModal = () => {
    setError('');
    setShowPreferencesModal(true);
  };

  const handleSavePreferences = async (values: UserPreferencesValues) => {
    setError('');
    setNotice('');
    setBusy(true);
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
      } else {
        if (cleanedName) {
          localStorage.setItem('wt_guest_name', cleanedName);
          setGuestName(cleanedName);
          if (user && user.isGuest) {
            onUserChange({ ...user, displayName: cleanedName });
          }
        }
      }

      localStorage.setItem('wt_pronouns', cleanedPronouns);
      localStorage.setItem('wt_ptt_key', cleanedPttKey);
      localStorage.setItem('wt_nomination_pointer', values.nominationPointer);
      localStorage.setItem('wt_pointer_preference', values.pointerPreference);
      saveLocalBaseAvatarUrl(values.avatarUrl);
      applyTokenArtStyle(values.tokenArtStyle);
      saveLocalKeybinds(values.keybinds);
      setPronouns(cleanedPronouns);
      setShowPreferencesModal(false);
      setNotice('Preferences updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update preferences');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = () => {
    setStoredToken(null);
    onUserChange(null);
  };

  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '1.75rem 1.25rem 3rem' }}>
      {/* Top Bar */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '2.5rem',
        }}
      >
        <a
          href="/"
          onClick={(e) => {
            if (onOpenFeatures) {
              e.preventDefault();
              onOpenFeatures();
            }
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            textDecoration: 'none',
            color: 'inherit',
          }}
        >
          <div
            className="wt-wax-seal"
            style={{
              width: 40,
              height: 40,
              borderRadius: '999px',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Shield size={19} strokeWidth={2.1} />
          </div>
          <div>
            <div className="display-title" style={{ fontSize: '1.25rem', fontWeight: 700, lineHeight: 1 }}>
              {appConfig.appName}
              <span className="wt-beta-tag">Beta</span>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Social Deduction Grimoire
            </div>
          </div>
        </a>

        <div
          style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}
        >
          {user ? (
            <SiteUserStatus user={user} onOpenPreferences={openPreferencesModal} />
          ) : (
            <>
              <button className="btn btn-sm" onClick={() => setAuthModal('login')}>
                <KeyRound size={14} /> Sign In
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => setAuthModal('register')}>
                <UserPlus size={14} /> Create Free Account
              </button>
            </>
          )}

          <button
            type="button"
            className="btn btn-sm"
            onClick={openPreferencesModal}
            aria-label="Preferences"
            title="Update your display name, pronouns, appearance, and shortcuts"
          >
            <SlidersHorizontal size={13} /> Preferences
          </button>

          <SiteMenu
            user={user}
            onUserChange={onUserChange}
            onSetViewAs={onSetViewAs}
            viewAsBusy={viewAsBusy}
            patreonCampaignUrl={patreonInfo.campaignUrl}
            busy={busy}
            onOpenFeatures={onOpenFeatures}
            onOpenScriptEditor={onOpenScriptEditor}
            onOpenBuildingScripts={onOpenBuildingScripts}
            onOpenContact={onOpenContact}
            onOpenAdmin={onOpenAdmin}
            onOpenPreferences={openPreferencesModal}
            onConnectPatreon={() => void handleConnectPatreon()}
            onRefreshPatreon={() => void handleRefreshPatreon()}
            onUnlinkPatreon={handleUnlinkPatreon}
            onSignOut={handleSignOut}
          />
        </div>
      </header>

      {/* Hero */}
      <section className="card-enter" style={{ textAlign: 'center', maxWidth: '720px', margin: '0 auto 2.5rem' }}>
        <span className="badge" style={{ marginBottom: '0.9rem', color: '#e6cfa3', background: 'var(--accent-brass-dim)', borderColor: 'var(--border-brass)' }}>
          <Sparkles size={12} /> Real-Time Grimoire &amp; Voting
        </span>
        <h1 className="display-title" style={{ fontSize: 'clamp(2rem, 4.8vw, 3.2rem)', margin: '0 0 0.75rem', lineHeight: 1.12, color: '#f4e8d2' }}>
          Gather the Circle.
          <br />
          Keep Your Secrets.
        </h1>
        <p className="serif-body" style={{ color: 'var(--text-secondary)', fontSize: '1.16rem', lineHeight: 1.5, margin: 0 }}>
          Host social deduction nights with a real-time Storyteller Grimoire, private whisper chat,
          live voting clocks, and your own saved script library.
        </p>
      </section>

      {initialJoinCode && (
        <div
          className="card-enter"
          style={{
            maxWidth: '640px',
            margin: '0 auto 1.25rem',
            padding: '0.7rem 1rem',
            borderRadius: '8px',
            background: 'var(--accent-brass-dim)',
            border: '1px solid var(--border-brass)',
            color: '#efe0c2',
            fontSize: '0.86rem',
            textAlign: 'center',
          }}
        >
          {initialCoHostToken ? (
            <>
              You were invited to join table <strong>{initialJoinCode}</strong> as a <strong>Storyteller</strong>. Enter
              your display name below and click <strong>Join as Storyteller</strong>.
            </>
          ) : (
            <>
              You were invited to table <strong>{initialJoinCode}</strong>. Enter your display name below and click{' '}
              <strong>Join Table</strong>.
            </>
          )}
        </div>
      )}

      {user && !user.isGuest && !user.emailVerified && (
        <div
          className="card-enter"
          style={{
            maxWidth: '640px',
            margin: '0 auto 1.25rem',
            padding: '0.65rem 0.9rem',
            borderRadius: '8px',
            background: 'var(--accent-brass-dim)',
            border: '1px solid var(--border-brass)',
            color: '#efe0c2',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <Mail size={15} color="#c49852" />
            Please verify your email{user.email ? ` (${user.email})` : ''}; check your inbox.
          </span>
          <button className="btn btn-sm" disabled={busy} onClick={() => void handleResendVerification()}>
            Resend Verification
          </button>
        </div>
      )}

      {notice && (
        <div
          style={{
            maxWidth: '640px',
            margin: '0 auto 1.25rem',
            padding: '0.65rem 0.9rem',
            borderRadius: '8px',
            background: 'var(--accent-sage-dim)',
            border: '1px solid rgba(126, 168, 116, 0.35)',
            color: '#a5c79b',
            fontSize: '0.86rem',
            textAlign: 'center',
          }}
        >
          {notice}
        </div>
      )}

      {error && (
        <div
          style={{
            maxWidth: '640px',
            margin: '0 auto 1.25rem',
            padding: '0.65rem 0.9rem',
            borderRadius: '8px',
            background: 'var(--accent-wax-dim)',
            border: '1px solid var(--border-wax)',
            color: '#f2b8ad',
            fontSize: '0.86rem',
            textAlign: 'center',
          }}
        >
          {error}
        </div>
      )}

      {/* Main Action Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '1.25rem' }}>
        {/* Host a Table */}
        <div
          className="card card-enter"
          style={{ padding: '1.4rem', display: 'flex', flexDirection: 'column', gap: '1rem', animationDelay: '90ms' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.55rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <BookOpen size={18} color="#c49852" />
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.2rem' }}>
                Host a Table
              </h2>
            </div>
            <SupporterBadge tier="storyteller" locked={!user?.canHost} />
          </div>

          {!user || user.isGuest ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', flex: 1, justifyContent: 'space-between' }}>
              <p className="serif-body" style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Hosting requires a signed-in <strong>Supporter ($4/mo)</strong> Patreon membership.
                You can still create a free Player account to join any table and connect Patreon anytime later.
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => setAuthModal('login')}>
                  <KeyRound size={15} /> Sign In
                </button>
                <button className="btn" style={{ flex: 1 }} onClick={() => setAuthModal('register')}>
                  <UserPlus size={15} /> Create Free Account
                </button>
                {patreonInfo.campaignUrl && (
                  <a
                    href={patreonInfo.campaignUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn"
                    style={{ textDecoration: 'none' }}
                  >
                    <ExternalLink size={14} /> View Patreon
                  </a>
                )}
              </div>
            </div>
          ) : !user.canHost ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', flex: 1, justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <p className="serif-body" style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  Your account is currently on the <strong>Free Player</strong> tier.
                  Join the <strong>Supporter ($4/mo)</strong> tier on Patreon to host tables, save scripts, and unlock all cosmetic perks.
                </p>
                {user.patreonLinked && (
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    Patreon is linked ({user.patreonTier}). If you just pledged, click <strong>Refresh Patreon</strong> below.
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {!user.patreonLinked ? (
                  <button
                    className="btn btn-primary"
                    style={{ flex: 1 }}
                    disabled={busy}
                    onClick={() => void handleConnectPatreon()}
                  >
                    <Link2 size={15} /> Connect Patreon
                  </button>
                ) : (
                  <button className="btn btn-primary" style={{ flex: 1 }} disabled={busy} onClick={() => void handleRefreshPatreon()}>
                    <RefreshCw size={15} /> Refresh Patreon Status
                  </button>
                )}
                {patreonInfo.campaignUrl && (
                  <a
                    href={patreonInfo.campaignUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn"
                    style={{ textDecoration: 'none' }}
                  >
                    <ExternalLink size={14} /> View Patreon
                  </a>
                )}
              </div>
            </div>
          ) : (
            <>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                  Table Name (optional)
                </label>
                <input
                  className="input"
                  placeholder="Friday Night Lanterns"
                  value={gameName}
                  onChange={(e) => setGameName(e.target.value)}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    Your Saved Scripts
                    <SupporterBadge tier="inner_circle" locked={!user.hasPro} />
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {onOpenScriptEditor && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: '0.72rem', padding: '0.24rem 0.52rem' }}
                        onClick={() => onOpenScriptEditor()}
                      >
                        <Feather size={12} /> Create
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ fontSize: '0.72rem', padding: '0.24rem 0.52rem' }}
                      onClick={() => setShowScriptUrlForm((v) => !v)}
                    >
                      <Link2 size={12} /> From URL
                    </button>
                    <label
                      className="btn btn-sm"
                      style={{ cursor: 'pointer', fontSize: '0.72rem', padding: '0.24rem 0.52rem' }}
                    >
                      <Upload size={12} /> Upload .json
                      <input
                        type="file"
                        accept=".json,application/json"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          void handleUploadScriptFile(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>

                {showScriptUrlForm && (
                  <form
                    onSubmit={(e) => void handleLoadScriptFromUrl(e)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      padding: '0.6rem',
                      marginBottom: '0.55rem',
                      borderRadius: '7px',
                      border: '1px solid var(--border-brass)',
                      background: 'rgba(20, 15, 12, 0.72)',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <input
                        type="url"
                        className="input"
                        placeholder="https://example.com/script.json"
                        value={scriptUrl}
                        onChange={(e) => setScriptUrl(e.target.value)}
                        disabled={busy}
                        style={{ flex: 1, fontSize: '0.78rem', padding: '0.42rem 0.6rem' }}
                      />
                      <button
                        type="submit"
                        className="btn btn-primary btn-sm"
                        disabled={busy || !scriptUrl.trim()}
                        style={{ fontSize: '0.74rem', padding: '0.42rem 0.68rem', whiteSpace: 'nowrap' }}
                      >
                        {busy ? 'Loading...' : 'Load'}
                      </button>
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      HTTPS JSON URLs only · max 512 KB
                    </div>
                  </form>
                )}

                {scripts.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {scripts.map((sc) => {
                      const active = sc.id === selectedScript && !uploadedScript;
                      return (
                        <div
                          key={sc.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedScript(sc.id);
                              setUploadedScript(null);
                            }}
                            style={{
                              flex: 1,
                              textAlign: 'left',
                              padding: '0.6rem 0.78rem',
                              borderRadius: '7px',
                              border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                              background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{sc.name}</div>
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                                {sc.difficulty ? `${sc.difficulty} • ` : ''}{sc.roleCount} roles
                              </div>
                            </div>
                            <span
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: '999px',
                                background: sc.accentColor || '#c49852',
                              }}
                            />
                          </button>
                          {onOpenScriptEditor && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '0.52rem 0.5rem', color: 'var(--text-secondary)' }}
                              title="Edit in Script Editor"
                              onClick={() => onOpenScriptEditor(sc.id)}
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '0.52rem 0.5rem', color: 'var(--text-muted)' }}
                            title="Remove from your account"
                            onClick={() => void handleDeleteScript(sc.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '0.7rem 0.8rem',
                      borderRadius: '7px',
                      border: '1px dashed var(--border-subtle)',
                      background: 'rgba(16, 12, 10, 0.5)',
                      fontSize: '0.76rem',
                      color: 'var(--text-muted)',
                      lineHeight: 1.45,
                    }}
                  >
                    No scripts saved in your account yet. Upload a .json file or load one from an HTTPS URL above and it will stay in your account whenever you sign in.
                  </div>
                )}
              </div>

              {/* Secret Knock (Streaming Protection) */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                  padding: '0.7rem 0.8rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-subtle)',
                  background: 'rgba(16, 12, 10, 0.45)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                    Secret Knock (optional)
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '0.2rem 0.5rem', fontSize: '0.7rem' }}
                    onClick={() => setCreateSecretKnock(generateRandomSecretKnock())}
                  >
                    Generate
                  </button>
                </div>
                <input
                  className="input"
                  data-testid="create-secret-knock-input"
                  maxLength={40}
                  placeholder="Optional passcode for streaming (e.g. candle42)"
                  value={createSecretKnock}
                  onChange={(e) => setCreateSecretKnock(e.target.value)}
                />
                {createSecretKnock.trim() && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', marginTop: '0.1rem' }}>
                    {(
                      [
                        { id: 'all', label: 'Players & Spectators', desc: 'Everyone needs the knock' },
                        { id: 'players', label: 'Players Only', desc: 'Spectators may watch freely' },
                      ] as const
                    ).map((opt) => {
                      const active = createSecretKnockScope === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          data-testid={`create-secret-knock-scope-${opt.id}`}
                          onClick={() => setCreateSecretKnockScope(opt.id)}
                          style={{
                            padding: '0.4rem 0.45rem',
                            borderRadius: '6px',
                            textAlign: 'left',
                            cursor: 'pointer',
                            border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                            background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                            color: active ? '#f2e6cf' : 'var(--text-secondary)',
                          }}
                        >
                          <div style={{ fontSize: '0.73rem', fontWeight: 600 }}>{opt.label}</div>
                          <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                )}
                <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                  Copy Invite embeds the Secret Knock in a one-click link and strips it from the address bar on load.
                </div>
              </div>

              <button
                className="btn btn-primary"
                disabled={busy || !hasScript}
                title={!hasScript ? 'Upload or select a script first' : undefined}
                onClick={() => void handleCreateGame()}
              >
                <Play size={16} /> {hasScript ? 'Open Grimoire' : 'Upload a Script to Open Grimoire'}
              </button>
            </>
          )}
        </div>

        {/* Join as Guest or Player */}
        <form
          onSubmit={(e) => void handleJoinGame(e)}
          className="card card-enter"
          style={{
            padding: '1.4rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            justifyContent: 'space-between',
            animationDelay: '170ms',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <Users size={18} color="#c49852" />
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.2rem' }}>
                Join a Game
              </h2>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Room Code
              </label>
              <input
                className="input"
                placeholder="K7M9QP"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                style={{ letterSpacing: '0.14em', fontWeight: 700, textTransform: 'uppercase' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Display Name / Handle
              </label>
              <input
                className="input"
                autoComplete="nickname"
                placeholder="e.g. Archivist, Clara"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
              />
              <div style={{ marginTop: '0.3rem', fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                Shown to other players at the table.
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Pronouns (optional)
              </label>
              <input
                className="input"
                maxLength={32}
                placeholder="e.g. she/her, he/him, they/them"
                value={pronouns}
                onChange={(e) => setPronouns(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
                {['she/her', 'he/him', 'they/them', 'she/they', 'he/they'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="badge"
                    style={{
                      cursor: 'pointer',
                      textTransform: 'none',
                      letterSpacing: '0.02em',
                      borderColor: pronouns === preset ? 'var(--border-brass)' : undefined,
                      background: pronouns === preset ? 'var(--accent-brass-dim)' : undefined,
                      color: pronouns === preset ? '#efe5d1' : undefined,
                    }}
                    onClick={() => setPronouns(pronouns === preset ? '' : preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {(joinRoomKnockInfo?.hasSecretKnock || joinSecretKnock.trim() || joinKnockError) && (
              <div
                data-testid="join-secret-knock-box"
                style={{
                  padding: '0.65rem 0.75rem',
                  borderRadius: '8px',
                  border: `1px solid ${
                    joinKnockError
                      ? 'var(--border-wax)'
                      : joinRoomKnockInfo?.hasSecretKnock && !joinRoomKnockInfo.knockValid
                      ? 'var(--border-brass)'
                      : 'var(--border-subtle)'
                  }`,
                  background:
                    joinRoomKnockInfo?.hasSecretKnock && !joinRoomKnockInfo.knockValid
                      ? 'rgba(196, 152, 82, 0.1)'
                      : 'rgba(16, 12, 10, 0.45)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.38rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                  <label style={{ fontSize: '0.78rem', color: '#f2e6cf', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <KeyRound size={13} color="#c49852" />
                    Secret Knock Required
                  </label>
                  {joinRoomKnockInfo?.knockValid && (
                    <span style={{ fontSize: '0.68rem', color: '#a5c79b', fontWeight: 600 }}>
                      Verified
                    </span>
                  )}
                </div>
                <input
                  className="input"
                  data-testid="join-secret-knock-input"
                  type="password"
                  maxLength={40}
                  required={Boolean(joinRoomKnockInfo?.hasSecretKnock && !joinRoomKnockInfo.knockValid && joinRoomKnockInfo.scope !== 'players')}
                  placeholder="Enter the Storyteller's Secret Knock..."
                  value={joinSecretKnock}
                  onChange={(e) => {
                    setJoinSecretKnock(e.target.value);
                    if (joinKnockError) setJoinKnockError('');
                  }}
                />
                {joinKnockError ? (
                  <div style={{ fontSize: '0.73rem', color: '#f08a80', lineHeight: 1.35 }}>
                    {joinKnockError}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
                    {joinRoomKnockInfo?.scope === 'players'
                      ? 'Required to join as a player. Spectators can watch without a Secret Knock.'
                      : 'Enter the Secret Knock from your Storyteller, or open their direct invite link.'}
                  </div>
                )}
              </div>
            )}

            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Everyone enters as a spectator with no account required. Claim a seat at the table to play, or watch from the sidelines.
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={busy}>
              {initialCoHostToken && joinCode.trim().toUpperCase() === initialJoinCode.trim().toUpperCase() ? (
                <>
                  <Crown size={16} /> Join as Storyteller
                </>
              ) : (
                <>
                  <Users size={16} /> Join Table
                </>
              )}
            </button>
            {joinRoomKnockInfo?.hasSecretKnock && joinRoomKnockInfo.scope === 'players' && !joinRoomKnockInfo.knockValid && (
              <button
                type="button"
                className="btn"
                data-testid="join-as-spectator-btn"
                disabled={busy}
                onClick={() => void joinRoom(true)}
              >
                <Eye size={15} /> Watch as Spectator
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Sign In / Create Account Modal */}
      {authModal && (
        <AuthModal
          mode={authModal}
          providers={authProviders}
          busy={busy}
          email={email}
          password={password}
          displayName={displayName}
          pttKey={registerPttKey}
          onEmailChange={setEmail}
          onPasswordChange={setPassword}
          onDisplayNameChange={setDisplayName}
          onPttKeyChange={setRegisterPttKey}
          onModeChange={setAuthModal}
          onClose={() => setAuthModal(null)}
          onSubmitPassword={(e) => void handleAuthSubmit(e)}
          onStartOAuth={handleStartOAuth}
          onRequestMagicLink={handleRequestMagicLink}
        />
      )}

      {/* OAuth / Magic Link Display Name Onboarding Modal */}
      {oauthOnboarding && (
        <OAuthOnboardingModal
          onboarding={oauthOnboarding}
          busy={busy}
          onCancel={() => setOauthOnboarding(null)}
          onComplete={handleCompleteOAuthOnboarding}
        />
      )}
      {/* Complete Invited Account Modal */}
      {inviteModal && (
        <div className="modal-backdrop" onClick={() => setInviteModal(null)}>
          <form
            className="modal-panel"
            style={{ maxWidth: '430px', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleAcceptInvite(e)}
          >
            <div>
              <h2 className="display-title" style={{ margin: 0, fontSize: '1.3rem', color: '#f2e6cf' }}>
                Complete Your Account
              </h2>
              {inviteModal.gratisTier !== 'none' && (
                <p className="serif-body" style={{ margin: '0.25rem 0 0', fontSize: '0.92rem', color: '#e6cfa3' }}>
                  {inviteModal.gratisTier === 'storyteller'
                    ? 'Includes Storyteller hosting access'
                    : 'Includes Supporter access'}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="invite-email"
                style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}
              >
                Email
              </label>
              <input
                id="invite-email"
                name="username"
                type="email"
                autoComplete="username"
                readOnly
                className="input"
                value={inviteModal.email}
                style={{ opacity: 0.85, cursor: 'default' }}
              />
            </div>

            <div>
              <label
                htmlFor="invite-display-name"
                style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}
              >
                Display Name / Handle
              </label>
              <input
                id="invite-display-name"
                name="nickname"
                autoComplete="nickname"
                className="input"
                required
                minLength={2}
                maxLength={40}
                value={inviteDisplayName}
                onChange={(e) => setInviteDisplayName(e.target.value)}
                placeholder="e.g. Archivist, Elena"
              />
              <div style={{ marginTop: '0.3rem', fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                Shown to other players at the table. No real name required, and you can change it anytime.
              </div>
            </div>

            <div>
              <label
                htmlFor="invite-pronouns"
                style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}
              >
                Pronouns (optional)
              </label>
              <input
                id="invite-pronouns"
                name="pronouns"
                className="input"
                maxLength={32}
                value={invitePronouns}
                onChange={(e) => setInvitePronouns(e.target.value)}
                placeholder="e.g. she/her, he/him, they/them"
              />
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.38rem' }}>
                {['she/her', 'he/him', 'they/them', 'she/they', 'he/they'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="badge"
                    style={{
                      cursor: 'pointer',
                      textTransform: 'none',
                      letterSpacing: '0.02em',
                      borderColor: invitePronouns === preset ? 'var(--border-brass)' : undefined,
                      background: invitePronouns === preset ? 'var(--accent-brass-dim)' : undefined,
                      color: invitePronouns === preset ? '#efe5d1' : undefined,
                    }}
                    onClick={() => setInvitePronouns(invitePronouns === preset ? '' : preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="invite-password"
                style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}
              >
                Password
              </label>
              <input
                id="invite-password"
                name="new-password"
                type="password"
                autoComplete="new-password"
                className="input"
                required
                minLength={8}
                value={invitePassword}
                onChange={(e) => setInvitePassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                Push-to-Talk Key <span style={{ color: 'var(--text-muted)' }}>(Space raises hand)</span>
              </label>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {PTT_KEY_PRESETS.map((preset) => (
                  <button
                    key={preset.code}
                    type="button"
                    className="badge"
                    style={{
                      cursor: 'pointer',
                      textTransform: 'none',
                      borderColor: invitePttKey === preset.code ? 'var(--border-brass)' : undefined,
                      background: invitePttKey === preset.code ? 'var(--accent-brass-dim)' : undefined,
                      color: invitePttKey === preset.code ? '#efe5d1' : undefined,
                    }}
                    onClick={() => setInvitePttKey(preset.code)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <button className="btn btn-primary" type="submit" disabled={busy}>
              Activate &amp; Sign In
            </button>
          </form>
        </div>
      )}

      {/* Lobby Preferences Modal (Profile, Appearance, Shortcuts) */}
      <UserPreferencesModal
        open={showPreferencesModal}
        title="Preferences"
        subtitle={
          user && !user.isGuest
            ? `Changes are saved to your ${appConfig.appName} account and synced across devices.`
            : 'Changes are saved in this browser and used when you join a table.'
        }
        initialValues={{
          displayName: user?.displayName || guestName || '',
          pronouns: user?.pronouns || pronouns || localStorage.getItem('wt_pronouns') || '',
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
        busy={busy}
        error={error}
        onClose={() => setShowPreferencesModal(false)}
        onSave={handleSavePreferences}
      />

      <ConfirmModal config={confirmDialog} onClose={() => setConfirmDialog(null)} />

      <footer
        style={{
          marginTop: '3rem',
          paddingTop: '1.25rem',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.6rem',
          fontSize: '0.78rem',
          color: 'var(--text-muted)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: '0.85rem',
            flexWrap: 'wrap',
          }}
        >
        <span>{appConfig.appName} Beta · v{__APP_VERSION__}</span>
        <span aria-hidden="true">·</span>
        <a
          href="/"
          style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
          onClick={(e) => {
            if (onOpenFeatures) {
              e.preventDefault();
              onOpenFeatures();
            }
          }}
        >
          Features
        </a>
        {onOpenBuildingScripts && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href="/building-scripts"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onOpenBuildingScripts();
              }}
            >
              Building Scripts
            </a>
          </>
        )}
        <span aria-hidden="true">·</span>
        <a
          href="/editor"
          style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
          onClick={(e) => {
            if (onOpenScriptEditor) {
              e.preventDefault();
              onOpenScriptEditor();
            }
          }}
        >
          Script Editor
        </a>
        {patreonInfo.campaignUrl && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href={patreonInfo.campaignUrl}
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
            >
              Patreon
            </a>
          </>
        )}
        {onOpenLegal && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href="/privacy"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onOpenLegal('privacy');
              }}
            >
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/terms"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onOpenLegal('terms');
              }}
            >
              Terms of Service
            </a>
          </>
        )}
        {onOpenContact && (
          <>
            <span aria-hidden="true">·</span>
            <a
              href="/contact"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none' }}
              onClick={(e) => {
                e.preventDefault();
                onOpenContact();
              }}
            >
              Contact &amp; Feedback
            </a>
          </>
        )}
        </div>
        <FossNotice />
      </footer>
    </div>
  );
};
