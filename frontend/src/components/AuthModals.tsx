import React, { useState } from 'react';
import { Mail, Sparkles } from 'lucide-react';
import { useAppConfig } from '../config/appConfig';
import type { UserSession } from '../types/game';

export type OAuthProviderKey = 'discord' | 'google' | 'patreon' | 'twitch' | 'apple';

export interface AuthProvidersStatus {
  discord: boolean;
  google: boolean;
  patreon: boolean;
  twitch: boolean;
  apple: boolean;
  magicLink: boolean;
}

export interface OAuthOnboardingState {
  pendingToken: string;
  provider: string;
  email: string;
  suggestedHandle?: string;
}

export interface OAuthPopupPayload {
  mode: 'signed_in' | 'needs_onboarding' | 'error';
  provider?: string;
  token?: string;
  user?: UserSession;
  pendingToken?: string;
  email?: string;
  suggestedHandle?: string;
  error?: string;
}

const PRONOUN_PRESETS = ['she/her', 'he/him', 'they/them', 'she/they', 'he/they'];

function providerLabel(provider: string): string {
  switch (provider) {
    case 'discord':
      return 'Discord';
    case 'google':
      return 'Google';
    case 'patreon':
      return 'Patreon';
    case 'twitch':
      return 'Twitch';
    case 'apple':
      return 'Apple';
    case 'email':
      return 'Email';
    default:
      return provider;
  }
}

function ProviderIcon({ provider }: { provider: OAuthProviderKey }) {
  switch (provider) {
    case 'discord':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
        </svg>
      );
    case 'google':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.94 3.71-8.7z" />
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.71-2.88c-.98.66-2.23 1.06-3.57 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
        </svg>
      );
    case 'patreon':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M15.386 2c-3.652 0-6.614 2.963-6.614 6.614 0 3.64 2.962 6.594 6.614 6.594 3.64 0 6.614-2.954 6.614-6.594C22 4.963 19.026 2 15.386 2zM2 22h3.226V2H2v20z" />
        </svg>
      );
    case 'twitch':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M4.265 3 3 6.236v13.223h4.502V22l2.531-2.541h3.659L21 12.14V3H4.265zm15.046 8.292-2.813 2.812h-4.502l-2.25 2.25v-2.25H5.953V4.688h13.358v6.604zM16.5 7.5h-1.688v4.5H16.5V7.5zm-4.5 0h-1.688v4.5H12V7.5z" />
        </svg>
      );
    case 'apple':
      return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
        </svg>
      );
  }
}

export const PTT_KEY_PRESETS: { code: string; label: string }[] = [
  { code: 'KeyV', label: 'V' },
  { code: 'KeyT', label: 'T' },
  { code: 'Backquote', label: '` (Backtick)' },
  { code: 'AltLeft', label: 'Left Alt' },
  { code: 'ControlLeft', label: 'Left Ctrl' },
];

export function formatKeyCode(code: string): string {
  if (!code || code === 'Space') return 'V';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Backquote') return '`';
  if (code === 'AltLeft') return 'Left Alt';
  if (code === 'AltRight') return 'Right Alt';
  if (code === 'ControlLeft') return 'Left Ctrl';
  if (code === 'ControlRight') return 'Right Ctrl';
  if (code === 'ShiftLeft') return 'Left Shift';
  if (code === 'ShiftRight') return 'Right Shift';
  return code;
}

interface AuthModalProps {
  mode: 'login' | 'register';
  providers: AuthProvidersStatus;
  busy: boolean;
  error?: string;
  notice?: string;
  email: string;
  password: string;
  displayName: string;
  pttKey: string;
  onEmailChange: (v: string) => void;
  onPasswordChange: (v: string) => void;
  onDisplayNameChange: (v: string) => void;
  onPttKeyChange: (v: string) => void;
  onModeChange: (m: 'login' | 'register') => void;
  onClose: () => void;
  onSubmitPassword: (e: React.FormEvent) => void;
  onStartOAuth: (provider: OAuthProviderKey) => void;
  onRequestMagicLink: (email: string) => Promise<void>;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  mode,
  providers,
  busy,
  error,
  notice,
  email,
  password,
  displayName,
  pttKey,
  onEmailChange,
  onPasswordChange,
  onDisplayNameChange,
  onPttKeyChange,
  onModeChange,
  onClose,
  onSubmitPassword,
  onStartOAuth,
  onRequestMagicLink,
}) => {
  const [useMagicLink, setUseMagicLink] = useState(false);
  const [capturingPtt, setCapturingPtt] = useState(false);

  const { appName } = useAppConfig();
  const activeOAuthProviders: OAuthProviderKey[] = (
    ['discord', 'google', 'patreon', 'twitch', 'apple'] as OAuthProviderKey[]
  ).filter((p) => providers[p]);

  const handleMagicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onRequestMagicLink(email);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '430px', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h2 className="display-title" style={{ margin: 0, fontSize: '1.3rem', color: '#f2e6cf' }}>
            {useMagicLink
              ? 'Email Sign-In Link'
              : mode === 'register'
              ? 'Create Free Account'
              : `Sign In to ${appName}`}
          </h2>
          {mode === 'register' && activeOAuthProviders.length > 0 && !useMagicLink && (
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              You&apos;ll choose your own display name/handle shown to other players; no real name required.
            </p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            style={{
              padding: '0.55rem 0.72rem',
              borderRadius: '7px',
              background: 'rgba(138, 35, 35, 0.25)',
              border: '1px solid var(--border-wax)',
              color: '#f2b8ad',
              fontSize: '0.8rem',
              lineHeight: 1.4,
            }}
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            style={{
              padding: '0.55rem 0.72rem',
              borderRadius: '7px',
              background: 'rgba(63, 138, 92, 0.2)',
              border: '1px solid rgba(118, 185, 139, 0.5)',
              color: '#c8f0d2',
              fontSize: '0.8rem',
              lineHeight: 1.4,
            }}
          >
            {notice}
          </div>
        )}

        {activeOAuthProviders.length > 0 && !useMagicLink && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {activeOAuthProviders.map((prov) => (
                <button
                  key={prov}
                  type="button"
                  className="btn"
                  disabled={busy}
                  style={{
                    justifyContent: 'center',
                    gap: '0.55rem',
                    fontWeight: 600,
                    fontSize: '0.86rem',
                  }}
                  onClick={() => onStartOAuth(prov)}
                >
                  <ProviderIcon provider={prov} />
                  <span>Continue with {providerLabel(prov)}</span>
                </button>
              ))}
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.65rem',
                color: 'var(--text-muted)',
                fontSize: '0.74rem',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
              }}
            >
              <span style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
              <span>or</span>
              <span style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
            </div>
          </>
        )}

        {useMagicLink ? (
          <form onSubmit={(e) => void handleMagicSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <p className="serif-body" style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
              Enter your email and we&apos;ll send a one-time sign-in link, no password needed.
              New accounts will pick the display name/handle shown to other players after clicking the link.
            </p>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                Email
              </label>
              <input
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => onEmailChange(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <button className="btn btn-primary" type="submit" disabled={busy}>
              <Mail size={15} /> Send Sign-In Link
            </button>

            <button type="button" className="btn btn-sm" onClick={() => setUseMagicLink(false)}>
              Back to all sign-in options
            </button>
          </form>
        ) : (
          <form onSubmit={onSubmitPassword} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {mode === 'register' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Display Name / Handle
                </label>
                <input
                  className="input"
                  autoComplete="nickname"
                  required
                  minLength={2}
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => onDisplayNameChange(e.target.value)}
                  placeholder="e.g. Archivist, Clara, Midnight"
                />
                <div style={{ marginTop: '0.3rem', fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  Shown to other players at the table. No real name required, and you can change it anytime.
                </div>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                Email
              </label>
              <input
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => onEmailChange(e.target.value)}
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                Password
              </label>
              <input
                className="input"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => onPasswordChange(e.target.value)}
                placeholder="At least 8 characters"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Push-to-Talk Key <span style={{ color: 'var(--text-muted)' }}>(Space is reserved for Raise Hand)</span>
                </label>
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {PTT_KEY_PRESETS.map((preset) => (
                    <button
                      key={preset.code}
                      type="button"
                      className="badge"
                      style={{
                        cursor: 'pointer',
                        textTransform: 'none',
                        borderColor: pttKey === preset.code ? 'var(--border-brass)' : undefined,
                        background: pttKey === preset.code ? 'var(--accent-brass-dim)' : undefined,
                        color: pttKey === preset.code ? '#efe5d1' : undefined,
                      }}
                      onClick={() => {
                        setCapturingPtt(false);
                        onPttKeyChange(preset.code);
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`btn btn-sm ${capturingPtt ? 'btn-primary' : ''}`}
                    style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
                    onClick={() => setCapturingPtt(true)}
                    onKeyDown={(e) => {
                      if (!capturingPtt) return;
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.code === 'Escape') {
                        setCapturingPtt(false);
                        return;
                      }
                      if (e.code === 'Space') return;
                      onPttKeyChange(e.code);
                      setCapturingPtt(false);
                    }}
                  >
                    {capturingPtt ? 'Press any key…' : `Custom (${formatKeyCode(pttKey)})`}
                  </button>
                </div>
              </div>
            )}

            <button className="btn btn-primary" type="submit" disabled={busy}>
              {mode === 'register' ? 'Create Account' : 'Sign In'}
            </button>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {providers.magicLink && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => setUseMagicLink(true)}
                >
                  <Sparkles size={13} /> Email me a passwordless sign-in link
                </button>
              )}

              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onModeChange(mode === 'register' ? 'login' : 'register')}
              >
                {mode === 'register' ? 'Already have an account? Sign in' : 'Need an account? Register'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

interface OnboardingModalProps {
  onboarding: OAuthOnboardingState;
  busy: boolean;
  onCancel: () => void;
  onComplete: (displayName: string, pronouns: string) => Promise<void>;
}

export const OAuthOnboardingModal: React.FC<OnboardingModalProps> = ({
  onboarding,
  busy,
  onCancel,
  onComplete,
}) => {
  // Always start blank so users intentionally choose what other players see at the table.
  const [name, setName] = useState('');
  const [pronouns, setPronouns] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onComplete(name.trim(), pronouns.trim());
  };

  const label = providerLabel(onboarding.provider);

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <form
        className="modal-panel"
        style={{ maxWidth: '440px', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div>
          <h2 className="display-title" style={{ margin: 0, fontSize: '1.3rem', color: '#f2e6cf' }}>
            Choose Your Table Name
          </h2>
          <p className="serif-body" style={{ margin: '0.3rem 0 0', fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            Pick the display name other players will see around the circle. You don&apos;t have to use
            your real name, and you can change it anytime.
          </p>
        </div>

        {onboarding.email && (
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
              Signed in via {label}
            </label>
            <input
              className="input"
              readOnly
              value={onboarding.email}
              style={{ opacity: 0.85, cursor: 'default' }}
            />
          </div>
        )}

        <div>
          <label
            htmlFor="oauth-display-name"
            style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}
          >
            Display Name / Handle
          </label>
          <input
            id="oauth-display-name"
            className="input"
            autoComplete="nickname"
            autoFocus
            required
            minLength={2}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Archivist, Clara, Midnight"
          />
          {onboarding.suggestedHandle && (
            <div style={{ marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Or use your {label} handle:</span>
              <button
                type="button"
                className="badge"
                style={{ cursor: 'pointer', textTransform: 'none', letterSpacing: '0.01em' }}
                onClick={() => setName(onboarding.suggestedHandle!.slice(0, 40))}
              >
                {onboarding.suggestedHandle}
              </button>
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="oauth-pronouns"
            style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}
          >
            Pronouns (optional)
          </label>
          <input
            id="oauth-pronouns"
            className="input"
            maxLength={32}
            value={pronouns}
            onChange={(e) => setPronouns(e.target.value)}
            placeholder="e.g. she/her, he/him, they/them"
          />
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.38rem' }}>
            {PRONOUN_PRESETS.map((preset) => (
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

        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-sm" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary btn-sm" type="submit" disabled={busy || name.trim().length < 2}>
            Create Account &amp; Sign In
          </button>
        </div>
      </form>
    </div>
  );
};
