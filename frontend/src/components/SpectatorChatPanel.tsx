import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, Send, ShieldAlert } from 'lucide-react';
import type { Spectator, SpectatorMessage } from '../types/game';

export type SpectatorChannel = 'unspoiled' | 'spoiled';

interface Props {
  youId: string;
  isStoryteller?: boolean;
  spectators: Spectator[];
  messages: SpectatorMessage[];
  canSeeGrim?: boolean;
  spoiledChatOptIn?: boolean;
  grimRequested?: boolean;
  onRequestGrim?: () => void;
  onToggleSpoiledChatOptIn?: (optIn: boolean) => void;
  onSend: (body: string, channel: SpectatorChannel) => void;
}

export const SpectatorChatPanel: React.FC<Props> = ({
  youId,
  isStoryteller = false,
  spectators,
  messages,
  canSeeGrim = true,
  spoiledChatOptIn = false,
  grimRequested = false,
  onRequestGrim,
  onToggleSpoiledChatOptIn,
  onSend,
}) => {
  const canAccessSpoiled = isStoryteller || canSeeGrim || spoiledChatOptIn;
  const [activeChannel, setActiveChannel] = useState<SpectatorChannel>(
    canAccessSpoiled ? 'spoiled' : 'unspoiled'
  );
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  const connectedSpectators = useMemo(
    () => spectators.filter((s) => s.connected),
    [spectators]
  );

  const { unspoiledMessages, spoiledMessages } = useMemo(() => {
    const unspoiled: SpectatorMessage[] = [];
    const spoiled: SpectatorMessage[] = [];
    for (const m of messages) {
      if (m.channel === 'unspoiled') {
        unspoiled.push(m);
      } else {
        spoiled.push(m);
      }
    }
    return { unspoiledMessages: unspoiled, spoiledMessages: spoiled };
  }, [messages]);

  const activeMessages = activeChannel === 'unspoiled' ? unspoiledMessages : spoiledMessages;
  const canViewActive = activeChannel === 'unspoiled' || canAccessSpoiled;

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [activeChannel, activeMessages.length]);

  const submit = () => {
    const text = draft.trim();
    if (!text || !canViewActive) return;
    onSend(text, activeChannel);
    setDraft('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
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
                      ? `${s.name} (Unspoiled - has not seen the Grimoire${
                          s.spoiledChatOptIn ? ', opted into Spoiled Chat' : ''
                        })`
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
      </div>

      {/* Unspoiled vs Spoiled Channel Switcher */}
      <div
        role="tablist"
        aria-label="Spectator chat channels"
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.32rem',
          padding: '0.24rem',
          borderRadius: '8px',
          background: 'rgba(14, 10, 8, 0.72)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeChannel === 'unspoiled'}
          data-testid="spec-channel-unspoiled"
          onClick={() => setActiveChannel('unspoiled')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.32rem',
            padding: '0.38rem 0.45rem',
            borderRadius: '6px',
            border: `1px solid ${
              activeChannel === 'unspoiled' ? 'rgba(130, 184, 214, 0.65)' : 'transparent'
            }`,
            background:
              activeChannel === 'unspoiled' ? 'rgba(62, 104, 130, 0.32)' : 'transparent',
            color: activeChannel === 'unspoiled' ? '#d8f0ff' : 'var(--text-secondary)',
            fontSize: '0.74rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <EyeOff size={12} />
          <span>Unspoiled</span>
          {unspoiledMessages.length > 0 && (
            <span style={{ fontSize: '0.64rem', opacity: 0.85 }}>({unspoiledMessages.length})</span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeChannel === 'spoiled'}
          data-testid="spec-channel-spoiled"
          onClick={() => setActiveChannel('spoiled')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.32rem',
            padding: '0.38rem 0.45rem',
            borderRadius: '6px',
            border: `1px solid ${
              activeChannel === 'spoiled' ? 'var(--border-brass)' : 'transparent'
            }`,
            background:
              activeChannel === 'spoiled' ? 'rgba(153, 38, 38, 0.32)' : 'transparent',
            color: activeChannel === 'spoiled' ? '#f5dfa4' : 'var(--text-secondary)',
            fontSize: '0.74rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {canAccessSpoiled ? <Eye size={12} /> : <Lock size={12} />}
          <span>Spoiled</span>
          {canAccessSpoiled && spoiledMessages.length > 0 && (
            <span style={{ fontSize: '0.64rem', opacity: 0.85 }}>({spoiledMessages.length})</span>
          )}
        </button>
      </div>

      {/* Clear channel visibility banner */}
      <div
        style={{
          fontSize: '0.69rem',
          lineHeight: 1.38,
          padding: '0.38rem 0.52rem',
          borderRadius: '6px',
          background:
            activeChannel === 'unspoiled'
              ? 'rgba(62, 104, 130, 0.14)'
              : 'rgba(153, 38, 38, 0.14)',
          border: `1px solid ${
            activeChannel === 'unspoiled'
              ? 'rgba(130, 184, 214, 0.3)'
              : 'rgba(196, 74, 69, 0.32)'
          }`,
          color: activeChannel === 'unspoiled' ? '#c9e4f5' : '#f2c8bc',
        }}
      >
        {activeChannel === 'unspoiled' ? (
          <>
            <strong>Spoiler-Free Gallery:</strong> Visible to all spectators (unspoiled &amp; spoiled) and the Storyteller. Please keep Grimoire spoilers out of this chat.
          </>
        ) : (
          <>
            <strong>Spoiled Gallery:</strong> Unspoiled spectators (marked <strong>US</strong>) cannot read this chat unless they opt in.
          </>
        )}
      </div>

      {/* Custom themed Opt-In Toggle Switch for unspoiled spectators (no native browser checkboxes) */}
      {!isStoryteller && !canSeeGrim && onToggleSpoiledChatOptIn && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
            padding: '0.48rem 0.6rem',
            borderRadius: '8px',
            background: 'rgba(20, 14, 11, 0.78)',
            border: `1px solid ${
              spoiledChatOptIn ? 'var(--border-brass)' : 'var(--border-subtle)'
            }`,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem', minWidth: 0 }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 600, color: '#f2e6cf' }}>
              Opt in to Spoiled Chat
            </span>
            <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', lineHeight: 1.3 }}>
              {spoiledChatOptIn
                ? 'You can now read & post in Spoiled Spectator Chat.'
                : 'Off by default so unspoiled spectators stay spoiler-free.'}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={spoiledChatOptIn}
            aria-label="Opt in to Spoiled Spectator Chat"
            data-testid="spoiled-chat-optin-toggle"
            onClick={() => {
              const next = !spoiledChatOptIn;
              onToggleSpoiledChatOptIn(next);
              if (next) {
                setActiveChannel('spoiled');
              } else if (activeChannel === 'spoiled') {
                setActiveChannel('unspoiled');
              }
            }}
            style={{
              position: 'relative',
              width: 42,
              height: 24,
              borderRadius: '999px',
              border: `1px solid ${
                spoiledChatOptIn ? 'rgba(243, 216, 156, 0.78)' : 'rgba(212, 195, 160, 0.3)'
              }`,
              background: spoiledChatOptIn
                ? 'linear-gradient(90deg, #8c2724, #c49852)'
                : 'rgba(34, 25, 20, 0.92)',
              cursor: 'pointer',
              padding: 0,
              flexShrink: 0,
              transition: 'background 0.18s ease, border-color 0.18s ease',
              boxShadow: spoiledChatOptIn
                ? '0 0 10px rgba(196, 152, 82, 0.35)'
                : 'inset 0 1px 4px rgba(0, 0, 0, 0.6)',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 2,
                left: spoiledChatOptIn ? 20 : 2,
                width: 18,
                height: 18,
                borderRadius: '999px',
                background: spoiledChatOptIn
                  ? 'radial-gradient(circle at 35% 30%, #fff6e0, #d4aa5a)'
                  : 'radial-gradient(circle at 35% 30%, #c8bca8, #7b6e5c)',
                boxShadow: '0 2px 5px rgba(0, 0, 0, 0.55)',
                transition: 'left 0.18s ease',
              }}
            />
          </button>
        </div>
      )}

      {!canViewActive ? (
        <div
          style={{
            padding: '0.85rem 0.75rem',
            borderRadius: '8px',
            background: 'rgba(16, 12, 10, 0.55)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              fontSize: '0.78rem',
              fontWeight: 600,
              color: '#f2c8bc',
            }}
          >
            <ShieldAlert size={14} /> Spoiled Chat Is Hidden
          </div>
          <div className="serif-body" style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.42 }}>
            Unspoiled spectators cannot read Spoiled Spectator Chat unless you opt in above or the Storyteller approves your Grimoire access. Switch to the <strong>Unspoiled</strong> tab to chat spoiler-free.
          </div>
          {grimRequested ? (
            <div className="badge" style={{ justifyContent: 'center', color: '#f3d89c', borderColor: 'var(--border-brass)' }}>
              <Eye size={12} /> Grimoire Request Pending
            </div>
          ) : onRequestGrim ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={onRequestGrim}
            >
              <Eye size={13} /> Request to See Grimoire
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div
            ref={listRef}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.42rem',
              maxHeight: '340px',
              minHeight: '150px',
              overflowY: 'auto',
              paddingRight: '0.15rem',
            }}
          >
            {activeMessages.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem 0.5rem' }}>
                {activeChannel === 'unspoiled'
                  ? 'No unspoiled gallery messages yet. Chat freely without spoilers!'
                  : 'No spoiled spectator messages yet.'}
              </div>
            ) : (
              activeMessages.map((m) => {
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
                activeChannel === 'unspoiled'
                  ? 'Message unspoiled gallery (no spoilers)…'
                  : 'Message spoiled gallery…'
              }
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
            />
            <button
              className="btn btn-primary btn-sm"
              onClick={submit}
              title={
                activeChannel === 'unspoiled'
                  ? 'Send to Unspoiled Spectator Chat'
                  : 'Send to Spoiled Spectator Chat'
              }
            >
              <Send size={13} />
            </button>
          </div>
        </>
      )}
    </div>
  );
};
