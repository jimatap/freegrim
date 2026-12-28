import React, { useEffect, useRef, useState } from 'react';
import { Eye, Send } from 'lucide-react';
import type { Spectator, SpectatorMessage } from '../types/game';

interface Props {
  youId: string;
  spectators: Spectator[];
  messages: SpectatorMessage[];
  canSeeGrim?: boolean;
  grimRequested?: boolean;
  onRequestGrim?: () => void;
  onSend: (body: string) => void;
}

export const SpectatorChatPanel: React.FC<Props> = ({
  youId,
  spectators,
  messages,
  canSeeGrim = true,
  grimRequested = false,
  onRequestGrim,
  onSend,
}) => {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      <div
        style={{
          padding: '0.5rem 0.6rem',
          borderRadius: '7px',
          background: 'rgba(16, 12, 10, 0.65)',
          border: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.25rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            fontSize: '0.72rem',
            fontWeight: 600,
            color: '#e6cfa3',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
          }}
        >
          <Eye size={12} /> Spectator Box ({spectators.length})
        </div>
        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
          {spectators.length > 0
            ? spectators.map((s) => s.name).join(', ')
            : 'No spectators watching yet.'}
        </div>
        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
          Only visible to Grimoire-approved Spectators and the Storyteller (hidden from seated players).
        </div>
      </div>

      {!canSeeGrim ? (
        <div
          style={{
            padding: '0.85rem 0.75rem',
            borderRadius: '7px',
            background: 'rgba(16, 12, 10, 0.5)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div className="serif-body" style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.42 }}>
            Spectator Box chat stays hidden until the Storyteller approves your Grimoire request, keeping you unspoiled in case you join as a Wanderer or claim an open seat. You can still DM the Storyteller from the Chat tab.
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
              maxHeight: '360px',
              minHeight: '160px',
              overflowY: 'auto',
              paddingRight: '0.15rem',
            }}
          >
            {messages.length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '1.5rem 0.5rem' }}>
                No spectator messages yet. Say hello from the gallery!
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
                    <div style={{ fontSize: '0.66rem', color: '#bfa980', marginBottom: '0.12rem' }}>
                      {m.senderName}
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
              placeholder="Message the spectator box…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
            />
            <button className="btn btn-primary btn-sm" onClick={submit} title="Send to spectator chat">
              <Send size={13} />
            </button>
          </div>
        </>
      )}
    </div>
  );
};
