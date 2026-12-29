import React, { useEffect, useState } from 'react';
import { api, setStoredToken } from '../api/client';
import type { UserSession } from '../types/game';
import {
  AuthModal,
  OAuthOnboardingModal,
  type AuthProvidersStatus,
  type OAuthOnboardingState,
  type OAuthPopupPayload,
  type OAuthProviderKey,
} from './AuthModals';

interface GlobalAuthModalProps {
  mode: 'login' | 'register' | null;
  onModeChange: (mode: 'login' | 'register' | null) => void;
  onSignedIn: (user: UserSession) => void;
}

export const GlobalAuthModal: React.FC<GlobalAuthModalProps> = ({
  mode,
  onModeChange,
  onSignedIn,
}) => {
  const [providers, setProviders] = useState<AuthProvidersStatus>({
    discord: false,
    google: false,
    patreon: false,
    twitch: false,
    apple: false,
    magicLink: false,
  });
  const [providersLoaded, setProvidersLoaded] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [pttKey, setPttKey] = useState('KeyV');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [oauthOnboarding, setOauthOnboarding] = useState<OAuthOnboardingState | null>(null);

  useEffect(() => {
    if (!mode || providersLoaded) return;
    api
      .authProviders()
      .then((res) => {
        setProviders(res);
        setProvidersLoaded(true);
      })
      .catch(() => {});
  }, [mode, providersLoaded]);

  useEffect(() => {
    if (!mode && !oauthOnboarding) return;

    const allowedPopupOrigins = new Set<string>([window.location.origin]);
    if (import.meta.env.DEV) {
      allowedPopupOrigins.add('http://localhost:8080');
      allowedPopupOrigins.add('http://127.0.0.1:8080');
    }

    const onMessage = (event: MessageEvent) => {
      if (!allowedPopupOrigins.has(event.origin)) return;
      if (!event.data || event.data.type !== 'grimcircle_oauth' || !event.data.payload) return;
      const payload = event.data.payload as OAuthPopupPayload;
      setBusy(false);
      if (payload.mode === 'error') {
        setError(payload.error || 'Sign-in could not be completed.');
        return;
      }
      if (payload.mode === 'signed_in' && payload.token && payload.user) {
        setStoredToken(payload.token);
        onSignedIn(payload.user);
        onModeChange(null);
        setOauthOnboarding(null);
        setError('');
        setNotice('');
        return;
      }
      if (payload.mode === 'needs_onboarding' && payload.pendingToken) {
        onModeChange(null);
        setError('');
        setNotice('');
        setOauthOnboarding({
          pendingToken: payload.pendingToken,
          provider: payload.provider || 'oauth',
          email: payload.email || '',
          suggestedHandle: payload.suggestedHandle,
        });
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [mode, oauthOnboarding, onModeChange, onSignedIn]);

  const handleClose = () => {
    setError('');
    setNotice('');
    onModeChange(null);
  };

  const handleSubmitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'register') {
        const res = await api.register(email, password, displayName, pttKey);
        localStorage.setItem('wt_ptt_key', pttKey);
        onSignedIn(res.user);
      } else {
        const res = await api.login(email, password);
        onSignedIn(res.user);
      }
      setPassword('');
      onModeChange(null);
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
      }
      onSignedIn(res.user);
      setOauthOnboarding(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finish account setup');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {mode && (
        <AuthModal
          mode={mode}
          providers={providers}
          busy={busy}
          error={error}
          notice={notice}
          email={email}
          password={password}
          displayName={displayName}
          pttKey={pttKey}
          onEmailChange={setEmail}
          onPasswordChange={setPassword}
          onDisplayNameChange={setDisplayName}
          onPttKeyChange={setPttKey}
          onModeChange={(next) => {
            setError('');
            setNotice('');
            onModeChange(next);
          }}
          onClose={handleClose}
          onSubmitPassword={handleSubmitPassword}
          onStartOAuth={handleStartOAuth}
          onRequestMagicLink={handleRequestMagicLink}
        />
      )}

      {oauthOnboarding && (
        <OAuthOnboardingModal
          onboarding={oauthOnboarding}
          busy={busy}
          onCancel={() => setOauthOnboarding(null)}
          onComplete={handleCompleteOAuthOnboarding}
        />
      )}
    </>
  );
};
