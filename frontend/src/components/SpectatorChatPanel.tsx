import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Send, ShieldAlert } from 'lucide-react';
import type { Spectator, SpectatorMessage } from '../types/game';

interface Props {
  youId: string;
  isStoryteller?: boolean;
  spectators: Spectator[];
  messages: SpectatorMessage[];
  canSeeGrim?: boolean;
  grimRequested?: boolean;
  onRequestGrim?: () => void;
  onSend: (body: string) => void;
}

export const SpectatorChatPanel: React.FC<Props> = ({
  youId,
  isStoryteller = false,
  spectators,
  messages,
  canSeeGrim = true,
  grimRequested = false,
  onRequestGrim,
  onSend,
}) => {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  const connectedSpectators = useMemo(
    () => spectators.filter((s) => s.connected),
    [spectators]
  );

  const unspoiledSpectators = useMemo(
    () => connectedSpectators.filter((s) => !s.grimApproved && !s.grimSeen),
    [connectedSpectators]
  );

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSend(text);
    setDraft('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
      {/* Warning banner at the top of the combined chat whenever unspoiled spectators are present */}
      {unspoiledSpectators.length > 0 && (
        <div
          role="status"
          data-testid="unspoiled-spec-warning"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.45rem',
            fontSize: '0.72rem',
            lineHeight: 1.38,
            padding: '0.5rem 0.62rem',
            borderRadius: '8px',
            background: 'rgba(196, 132, 42, 0.16)',
            border: '1px solid rgba(230, 178, 86, 0.55)',
            color: '#ffe4b2',
          }}
        >
          <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: '0.08rem', color: '#f3c669' }} />
          <div>
            <strong>Unspoiled spectators are present</strong> (
            {unspoiledSpectators.map((s) => s.name).join(', ')}) - avoid posting Grimoire spoilers in this chat.
          </div>
        </div>
      )}

      {/* Spectator Box roster with explicit Unspoiled (US) indicators */}
      <div
        style={{
          padding: '0.52rem 0.62rem',
          borderRadius: '8px',
          background: 'rgba(16, 12, 10, 0.68)',
          border: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.32rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.4rem',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.38rem',
              fontSize: '0.72rem',
              fontWeight: 600,
              color: '#e6cfa3',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            <Eye size={12} /> Spectator Box ({connectedSpectators.length})
          </span>
          <span
            title="US = Unspoiled Spectator (has not viewed the Grimoire)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.22rem',
              fontSize: '0.62rem',
              color: '#9ec4d8',
              padding: '0.06rem 0.34rem',
              borderRadius: '999px',
              background: 'rgba(72, 120, 148, 0.2)',
              border: '1px solid rgba(130, 184, 214, 0.35)',
            }}
          >
            <EyeOff size={10} /> US = Unspoiled
          </span>
        </div>

        {connectedSpectators.length > 0 ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem' }}>
            {connectedSpectators.map((s) => {
              const isUnspoiled = !s.grimApproved && !s.grimSeen;
              return (
                <span
                  key={s.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.24rem',
                    fontSize: '0.7rem',
                    padding: '0.1rem 0.4rem',
                    borderRadius: '999px',
                    background: isUnspoiled
                      ? 'rgba(72, 120, 148, 0.16)'
                      : 'rgba(196, 152, 82, 0.14)',
                    border: `1px solid ${
                      isUnspoiled
                        ? 'rgba(130, 184, 214, 0.36)'
                        : 'rgba(196, 152, 82, 0.34)'
                    }`,
                    color: '#efe5d1',
                  }}
                  title={
                    isUnspoiled
                      ? `${s.name} (Unspoiled - has not seen the Grimoire)`
                      : `${s.name} (Spoiled - Grimoire access)`
                  }
                >
                  <span>{s.name}</span>
                  {isUnspoiled ? (
                    <span
                      data-testid="unspoiled-spec-badge"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.14rem',
                        fontSize: '0.58rem',
                        fontWeight: 700,
                        letterSpacing: '0.04em',
                        padding: '0.02rem 0.28rem',
                        borderRadius: '999px',
                        background: 'rgba(72, 120, 148, 0.38)',
                        color: '#b9e0f5',
                      }}
                    >
                      <EyeOff size={9} /> US
                    </span>
                  ) : (
                    <Eye size={10} color="#e6cfa3" />
                  )}
                </span>
              );
            })}
          </div>
        ) : (
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            No spectators watching yet.
          </div>
        )}

        {!isStoryteller && !canSeeGrim && (
          <div style={{ marginTop: '0.2rem' }}>
            {grimRequested ? (
              <div
                className="badge"
                style={{ width: '100%', justifyContent: 'center', color: '#f3d89c', borderColor: 'var(--border-brass)' }}
              >
                <Eye size={12} /> Grimoire Request Pending
              </div>
            ) : onRequestGrim ? (
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={onRequestGrim}
              >
                <Eye size={13} /> Request to See Grimoire
              </button>
            ) : null}
          </div>
        )}
      </div>

      {/* Combined Spectator Chat Feed */}
      <div
        ref={listRef}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.42rem',
          maxHeight: '360px',
          minHeight: '160px',
          overflowY: 'auto',
          paddingRight: '0.15rem',
        }}
      >
        {messages.length === 0 ? (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem 0.5rem' }}>
            No spectator messages yet.
          </div>
        ) : (
          messages.map((m) => {
            const mine = m.senderId === youId;
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: mine ? 'flex-end' : 'flex-start',
                  maxWidth: '88%',
                  padding: '0.42rem 0.58rem',
                  borderRadius: '7px',
                  background: mine ? 'rgba(153, 38, 38, 0.28)' : 'rgba(212, 195, 160, 0.08)',
                  border: `1px solid ${mine ? 'var(--border-wax)' : 'var(--border-subtle)'}`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    fontSize: '0.66rem',
                    color: '#bfa980',
                    marginBottom: '0.12rem',
                  }}
                >
                  <span>{m.senderName}</span>
                  {m.senderUnspoiled && (
                    <span
                      title="Unspoiled Spectator"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.12rem',
                        fontSize: '0.56rem',
                        fontWeight: 700,
                        padding: '0.01rem 0.26rem',
                        borderRadius: '999px',
                        background: 'rgba(72, 120, 148, 0.35)',
                        color: '#b9e0f5',
                      }}
                    >
                      <EyeOff size={8} /> US
                    </span>
                  )}
                </div>
                <div className="serif-body" style={{ fontSize: '0.88rem', lineHeight: 1.32, color: '#efe5d1' }}>
                  {m.body}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.35rem' }}>
        <input
          className="input"
          style={{ padding: '0.42rem 0.58rem', fontSize: '0.82rem' }}
          placeholder={
            unspoiledSpectators.length > 0
              ? 'Message spectator box (unspoiled present - avoid spoilers)...'
              : 'Message spectator box...'
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <button
          className="btn btn-primary btn-sm"
          onClick={submit}
          title="Send to Spectator Chat"
        >
          <Send size={13} />
        </button>
      </div>
    </div>
  );
};
