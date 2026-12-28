import React, { useState } from 'react';
import { ArrowLeft, Bug, CheckCircle2, Mail, MessageSquareHeart, Send, Shield } from 'lucide-react';
import { useAppConfig } from '../config/appConfig';
import type { UserSession } from '../types/game';

type ContactTopic = 'Feedback' | 'Bug Report' | 'Account & Privacy' | 'Other';

const TOPICS: { id: ContactTopic; label: string; hint: string }[] = [
  {
    id: 'Feedback',
    label: 'Feedback & Ideas',
    hint: 'Suggestions, feature requests, or thoughts from your table nights',
  },
  {
    id: 'Bug Report',
    label: 'Bug Report',
    hint: 'Something broke or behaved strangely (include browser & steps if you can)',
  },
  {
    id: 'Account & Privacy',
    label: 'Account & Privacy',
    hint: 'Account deletion requests, Patreon linking, or privacy questions',
  },
  {
    id: 'Other',
    label: 'General Question',
    hint: 'Anything else on your mind',
  },
];

interface Props {
  user: UserSession | null;
  onBack: () => void;
  onOpenLegal?: (doc: 'privacy' | 'terms') => void;
}

export const ContactPage: React.FC<Props> = ({ user, onBack, onOpenLegal }) => {
  const appConfig = useAppConfig();
  const contactFormUrl = appConfig.contactFormUrl?.trim() || '';
  const [topic, setTopic] = useState<ContactTopic>('Feedback');
  const [name, setName] = useState(() => (!user?.isGuest ? user?.displayName || '' : ''));
  const [email, setEmail] = useState(() => (!user?.isGuest ? user?.email || '' : ''));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const activeTopic = TOPICS.find((t) => t.id === topic) || TOPICS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactFormUrl) {
      setError('Contact form is not configured on this server.');
      return;
    }
    const trimmedEmail = email.trim();
    const trimmedMsg = message.trim();
    if (!trimmedEmail || !trimmedMsg) return;

    setBusy(true);
    setError('');
    try {
      const res = await fetch(contactFormUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          topic,
          name: name.trim() || 'Anonymous Traveler',
          email: trimmedEmail,
          message: trimmedMsg,
          _subject: `[${appConfig.appName} ${topic}] from ${name.trim() || trimmedEmail}`,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          errors?: { message?: string }[];
        };
        const msg =
          data.errors?.map((item) => item.message).filter(Boolean).join(', ') ||
          data.error ||
          'Could not send your message. Please try again.';
        throw new Error(msg);
      }
      setSubmitted(true);
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your message. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', padding: '1.75rem 1.25rem 3.5rem' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '2rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            className="wt-wax-seal"
            style={{
              width: 38,
              height: 38,
              borderRadius: '999px',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Shield size={18} strokeWidth={2.1} />
          </div>
          <div>
            <div className="display-title" style={{ fontSize: '1.2rem', fontWeight: 700, lineHeight: 1 }}>
              {appConfig.appName}
              <span className="wt-beta-tag">Beta</span>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Social Deduction Grimoire
            </div>
          </div>
        </div>

        <button type="button" className="btn btn-primary btn-sm" onClick={onBack}>
          <ArrowLeft size={14} /> Back to {appConfig.appName}
        </button>
      </header>

      <div
        className="card card-enter"
        style={{
          padding: '1.85rem 1.95rem 2.1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        <div>
          <span
            className="badge"
            style={{
              marginBottom: '0.65rem',
              color: '#e6cfa3',
              background: 'var(--accent-brass-dim)',
              borderColor: 'var(--border-brass)',
            }}
          >
            <Mail size={12} /> Contact &amp; Feedback
          </span>
          <h1 className="display-title" style={{ margin: 0, fontSize: '1.8rem', color: '#f4e8d2' }}>
            Contact {appConfig.appName}
          </h1>
          <p
            className="serif-body"
            style={{
              margin: '0.4rem 0 0',
              fontSize: '1.02rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
            }}
          >
            Share feedback, report a bug, or send account and privacy requests directly from here.
          </p>
        </div>

        {!contactFormUrl ? (
          <div
            style={{
              padding: '1.1rem 1.2rem',
              borderRadius: '10px',
              background: 'rgba(18, 13, 10, 0.72)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
              fontSize: '0.92rem',
              lineHeight: 1.55,
            }}
          >
            Direct contact submissions are not configured on this instance. Set{' '}
            <code>CONTACT_FORM_URL</code> in your server environment to enable this form.
          </div>
        ) : submitted ? (
          <div
            style={{
              padding: '1.35rem',
              borderRadius: '10px',
              background: 'var(--accent-sage-dim)',
              border: '1px solid rgba(126, 168, 116, 0.4)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '0.7rem',
            }}
          >
            <CheckCircle2 size={30} color="#a5c79b" />
            <div className="display-title" style={{ fontSize: '1.15rem', color: '#f2e6cf' }}>
              Message Received
            </div>
            <p
              className="serif-body"
              style={{
                margin: 0,
                fontSize: '0.96rem',
                color: '#cfe3c9',
                maxWidth: '420px',
                lineHeight: 1.48,
              }}
            >
              Thank you for reaching out. We read every note and will reply to{' '}
              <strong>{email}</strong> if a follow-up is needed.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSubmitted(false)}
              >
                Send Another Message
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={onBack}>
                Return to Lobby
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
          >
            {error && (
              <div
                style={{
                  padding: '0.6rem 0.8rem',
                  borderRadius: '7px',
                  background: 'var(--accent-wax-dim)',
                  border: '1px solid var(--border-wax)',
                  color: '#f2b8ad',
                  fontSize: '0.84rem',
                }}
              >
                {error}
              </div>
            )}

            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                  marginBottom: '0.4rem',
                }}
              >
                What is this about?
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.45rem' }}>
                {TOPICS.map((item) => {
                  const selected = topic === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`btn btn-sm ${selected ? 'btn-primary' : ''}`}
                      style={{
                        justifyContent: 'center',
                        padding: '0.5rem 0.65rem',
                        fontSize: '0.78rem',
                      }}
                      onClick={() => setTopic(item.id)}
                    >
                      {item.id === 'Bug Report' ? (
                        <Bug size={13} />
                      ) : item.id === 'Feedback' ? (
                        <MessageSquareHeart size={13} />
                      ) : null}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                {activeTopic.hint}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label
                  htmlFor="contact-name"
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    marginBottom: '0.3rem',
                  }}
                >
                  Display Name (optional)
                </label>
                <input
                  id="contact-name"
                  name="name"
                  type="text"
                  maxLength={60}
                  className="input"
                  placeholder="e.g. Clara"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="contact-email"
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    marginBottom: '0.3rem',
                  }}
                >
                  Email (required)
                </label>
                <input
                  id="contact-email"
                  name="email"
                  type="email"
                  required
                  className="input"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="contact-message"
                style={{
                  display: 'block',
                  fontSize: '0.78rem',
                  color: 'var(--text-secondary)',
                  marginBottom: '0.3rem',
                }}
              >
                Message (required)
              </label>
              <textarea
                id="contact-message"
                name="message"
                required
                rows={6}
                className="input"
                style={{ resize: 'vertical', minHeight: '130px', lineHeight: 1.5 }}
                placeholder={
                  topic === 'Bug Report'
                    ? 'What happened, what did you expect, and which browser/device were you using?'
                    : 'Tell us what is on your mind...'
                }
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Delivered securely via Formspree.
              </span>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={busy || !email.trim() || !message.trim()}
              >
                <Send size={14} /> {busy ? 'Sending...' : 'Send Message'}
              </button>
            </div>
          </form>
        )}

        {onOpenLegal && (
          <div
            style={{
              paddingTop: '0.9rem',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              gap: '0.85rem',
              fontSize: '0.78rem',
              color: 'var(--text-muted)',
              flexWrap: 'wrap',
            }}
          >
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
          </div>
        )}
      </div>
    </div>
  );
};
