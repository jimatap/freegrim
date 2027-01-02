import React, { useCallback, useState } from 'react';
import { ArrowRightLeft, BellRing, Check, Eye, Send } from 'lucide-react';
import type { VoiceRoomId } from '../../hooks/useMediaRoom';
import type { PlayerNotice, SeatMoveRequest, Spectator, VoiceInvite, VoiceJoinRequest } from '../../types/game';

export interface PromptResponseToast {
  id: string;
  playerName: string;
  promptLabel: string;
  answer: string;
  fading?: boolean;
}

export interface CoStSentNoticeToast {
  id: string;
  senderName: string;
  targetName: string;
  title: string;
  summary: string;
  notice: PlayerNotice;
  fading?: boolean;
}

interface TableBannersProps {
  isStoryteller: boolean;
  hostName: string;
  stTitle: string;
  pendingGrimRequests: Spectator[];
  promptResponseToasts: PromptResponseToast[];
  onDismissPromptResponseToast: (id: string) => void;
  coStSentToasts?: CoStSentNoticeToast[];
  onDismissCoStSentToast?: (id: string) => void;
  onViewCoStSentNotice?: (notice: PlayerNotice) => void;
  townRecallBanner: boolean;
  onDismissTownRecall: () => void;
  canReturnToTown: boolean;
  onReturnToTown: () => void;
  incomingVoiceJoinRequests: VoiceJoinRequest[];
  incomingVoiceInvites: VoiceInvite[];
  seatMoveRequests: SeatMoveRequest[];
  onAcceptVoiceInvite: (invite: VoiceInvite) => void;
  send: (payload: Record<string, unknown>) => void;
}

export const TableBanners: React.FC<TableBannersProps> = ({
  isStoryteller,
  hostName,
  stTitle,
  pendingGrimRequests,
  promptResponseToasts,
  onDismissPromptResponseToast,
  coStSentToasts = [],
  onDismissCoStSentToast,
  onViewCoStSentNotice,
  townRecallBanner,
  onDismissTownRecall,
  canReturnToTown,
  onReturnToTown,
  incomingVoiceJoinRequests,
  incomingVoiceInvites,
  seatMoveRequests,
  onAcceptVoiceInvite,
  send,
}) => {
  const [exitingKeys, setExitingKeys] = useState<Set<string>>(() => new Set());
  const runWithExit = useCallback((key: string, action: () => void) => {
    setExitingKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    window.setTimeout(() => {
      action();
      setExitingKeys((prev) => {
        if (!prev.has(key)) return prev;
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }, 180);
  }, []);

  return (
  <>
    {/* Storyteller Spectator Grimoire Request Banners */}
    {isStoryteller && pendingGrimRequests.length > 0 && (
      <div
        style={{
          position: 'fixed',
          top: '76px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 118,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
          width: 'min(480px, calc(100vw - 2rem))',
        }}
      >
        {pendingGrimRequests.map((sp) => (
          <div
            key={sp.id}
            role="status"
            aria-live="polite"
            data-testid="st-grim-request-banner"
            className={`card ${exitingKeys.has(`grim:${sp.id}`) ? 'wt-banner-exit' : 'wt-banner-enter'}`}
            style={{
              padding: '0.7rem 0.9rem',
              border: '1.5px solid var(--border-brass)',
              background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.78), 0 0 18px rgba(196, 152, 82, 0.22)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '999px',
                  background: 'rgba(196, 152, 82, 0.16)',
                  border: '1px solid var(--border-brass)',
                  color: '#f3d89c',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Eye size={16} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f2e6cf', lineHeight: 1.25 }}>
                  <span style={{ color: '#f3d89c' }}>{sp.name}</span> requested to see the Grimoire
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '0.1rem' }}>
                  Approving unlocks roles, reminders, private whispers, and room tokens.
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  runWithExit(`grim:${sp.id}`, () =>
                    send({ type: 'set_spectator_grim', targetId: sp.id, approved: true })
                  )
                }
              >
                Approve
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  runWithExit(`grim:${sp.id}`, () =>
                    send({ type: 'set_spectator_grim', targetId: sp.id, approved: false })
                  )
                }
              >
                Deny
              </button>
            </div>
          </div>
        ))}
      </div>
    )}

    {/* Storyteller Player Prompt Response Notifications */}
    {isStoryteller && promptResponseToasts.length > 0 && (
      <div
        style={{
          position: 'fixed',
          top: '76px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 120,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
          width: 'min(480px, calc(100vw - 2rem))',
          pointerEvents: 'none',
        }}
      >
        {promptResponseToasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            data-testid="st-prompt-response-toast"
            className={`card wt-st-response-toast${toast.fading ? ' is-fading' : ''}`}
            style={{
              pointerEvents: 'auto',
              padding: '0.7rem 0.9rem 0.8rem',
              border: '1.5px solid rgba(126, 200, 126, 0.58)',
              background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
              boxShadow:
                '0 12px 32px rgba(0, 0, 0, 0.78), 0 0 22px rgba(126, 200, 126, 0.22)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '999px',
                  background: 'rgba(126, 200, 126, 0.16)',
                  border: '1px solid rgba(126, 200, 126, 0.5)',
                  color: '#a5e0a5',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Check size={16} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: '#f2e6cf',
                    lineHeight: 1.25,
                  }}
                >
                  <span style={{ color: '#a5e0a5' }}>{toast.playerName}</span> responded:{' '}
                  {toast.answer}
                </div>
                <div
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--text-secondary)',
                    marginTop: '0.12rem',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={toast.promptLabel}
                >
                  {toast.promptLabel}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flexShrink: 0 }}
              onClick={() => onDismissPromptResponseToast(toast.id)}
            >
              Dismiss
            </button>
            <div className="wt-st-response-toast-bar" aria-hidden="true" />
          </div>
        ))}
      </div>
    )}

    {/* Co-Storyteller Sent Night Info / Card Sync Notifications */}
    {isStoryteller && coStSentToasts.length > 0 && (
      <div
        style={{
          position: 'fixed',
          top: promptResponseToasts.length > 0 ? '156px' : '76px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 119,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
          width: 'min(480px, calc(100vw - 2rem))',
          pointerEvents: 'none',
        }}
      >
        {coStSentToasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            data-testid="co-st-sent-toast"
            className={`card wt-st-response-toast${toast.fading ? ' is-fading' : ''}`}
            style={{
              pointerEvents: 'auto',
              padding: '0.7rem 0.9rem 0.8rem',
              border: '1.5px solid var(--border-brass)',
              background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
              boxShadow:
                '0 12px 32px rgba(0, 0, 0, 0.78), 0 0 22px rgba(196, 152, 82, 0.24)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: '999px',
                  background: 'rgba(196, 152, 82, 0.16)',
                  border: '1px solid var(--border-brass)',
                  color: '#f3d89c',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Send size={15} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: '#f2e6cf',
                    lineHeight: 1.25,
                  }}
                >
                  <span style={{ color: '#f3d89c' }}>{toast.senderName}</span> sent{' '}
                  {toast.title} to <span style={{ color: '#e6cfa3' }}>{toast.targetName}</span>
                </div>
                {toast.summary && (
                  <div
                    style={{
                      fontSize: '0.72rem',
                      color: 'var(--text-secondary)',
                      marginTop: '0.12rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={toast.summary}
                  >
                    {toast.summary}
                  </div>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              {onViewCoStSentNotice && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    onViewCoStSentNotice(toast.notice);
                    onDismissCoStSentToast?.(toast.id);
                  }}
                >
                  View
                </button>
              )}
              {onDismissCoStSentToast && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onDismissCoStSentToast(toast.id)}
                >
                  Dismiss
                </button>
              )}
            </div>
            <div className="wt-st-response-toast-bar" aria-hidden="true" />
          </div>
        ))}
      </div>
    )}

    {/* Storyteller Clocktower Town Recall Banner */}
    {townRecallBanner && (
      <div
        style={{
          position: 'fixed',
          top: '76px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 56,
          width: 'min(480px, calc(100vw - 2rem))',
        }}
      >
        <div
          className={`card ${exitingKeys.has('recall') ? 'wt-banner-exit' : 'wt-banner-enter'}`}
          style={{
            padding: '0.7rem 0.9rem',
            border: '1.5px solid var(--border-brass)',
            background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.78), 0 0 22px rgba(196, 152, 82, 0.34)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: '999px',
                background: 'var(--accent-brass-dim)',
                border: '1px solid var(--border-brass)',
                color: '#f3d89c',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <BellRing size={16} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="display-title" style={{ fontSize: '0.86rem', fontWeight: 700, color: '#f2e6cf' }}>
                The Clocktower Tolls
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {hostName || stTitle} calls everyone back to Town Square.
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
            {canReturnToTown && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onReturnToTown}
              >
                Return to Town
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => runWithExit('recall', onDismissTownRecall)}
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Incoming Private Room Invite, Knock & Seat Move Request Banner(s) */}
    {(incomingVoiceInvites.length > 0 || incomingVoiceJoinRequests.length > 0 || seatMoveRequests.length > 0) && (
      <div
        style={{
          position: 'fixed',
          top: '76px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 55,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
          width: 'min(440px, calc(100vw - 2rem))',
        }}
      >
        {seatMoveRequests.map((req) => (
          <div
            key={req.id}
            className={`card ${exitingKeys.has(`seat:${req.id}`) ? 'wt-banner-exit' : 'wt-banner-enter'}`}
            style={{
              padding: '0.65rem 0.85rem',
              border: '1.5px solid var(--border-brass)',
              background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.78), 0 0 18px rgba(196, 152, 82, 0.28)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.7rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '999px',
                  background: 'var(--accent-brass-dim)',
                  border: '1px solid var(--border-brass)',
                  color: '#f3d89c',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <ArrowRightLeft size={15} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#f2e6cf' }}>
                  {req.fromSpectator || req.fromSeat < 0
                    ? isStoryteller
                      ? `${req.requesterName} wants to take a seat`
                      : 'Seat requested'
                    : isStoryteller
                      ? `${req.requesterName} wants to move seats`
                      : 'Seat move requested'}
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                  {req.fromSpectator || req.fromSeat < 0
                    ? isStoryteller
                      ? `Spectator → Seat ${req.targetSeat + 1}`
                      : `Seat ${req.targetSeat + 1} (waiting for ${stTitle} approval)`
                    : isStoryteller
                      ? `Seat ${req.fromSeat + 1} → Seat ${req.targetSeat + 1}`
                      : `Seat ${req.fromSeat + 1} → Seat ${req.targetSeat + 1} (waiting for ${stTitle} approval)`}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              {isStoryteller ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      runWithExit(`seat:${req.id}`, () =>
                        send({ type: 'respond_seat_move', targetId: req.id, choice: 'approve' })
                      )
                    }
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      runWithExit(`seat:${req.id}`, () =>
                        send({ type: 'respond_seat_move', targetId: req.id, choice: 'decline' })
                      )
                    }
                  >
                    Decline
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    runWithExit(`seat:${req.id}`, () =>
                      send({ type: 'respond_seat_move', targetId: req.id, choice: 'cancel' })
                    )
                  }
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        ))}
        {incomingVoiceJoinRequests.map((req) => (
          <div
            key={req.id}
            className={`card ${exitingKeys.has(`join:${req.id}`) ? 'wt-banner-exit' : 'wt-banner-enter'}`}
            style={{
              padding: '0.65rem 0.85rem',
              border: '1.5px solid var(--border-brass)',
              background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.78), 0 0 18px rgba(196, 152, 82, 0.28)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.7rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '999px',
                  background: 'var(--accent-brass-dim)',
                  border: '1px solid var(--border-brass)',
                  color: '#f3d89c',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <BellRing size={15} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#f2e6cf' }}>
                  {req.requesterName} is knocking to join
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                  Requesting entry to your private whisper
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  runWithExit(`join:${req.id}`, () =>
                    send({ type: 'respond_voice_join', targetId: req.id, choice: 'accept' })
                  )
                }
              >
                Let In
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  runWithExit(`join:${req.id}`, () =>
                    send({ type: 'respond_voice_join', targetId: req.id, choice: 'decline' })
                  )
                }
              >
                Decline
              </button>
            </div>
          </div>
        ))}
        {incomingVoiceInvites.map((inv) => (
          <div
            key={inv.id}
            className={`card ${exitingKeys.has(`inv:${inv.id}`) ? 'wt-banner-exit' : 'wt-banner-enter'}`}
            style={{
              padding: '0.65rem 0.85rem',
              border: '1.5px solid var(--border-brass)',
              background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.78), 0 0 18px rgba(196, 152, 82, 0.28)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.7rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '999px',
                  background: 'var(--accent-brass-dim)',
                  border: '1px solid var(--border-brass)',
                  color: '#f3d89c',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <BellRing size={15} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#f2e6cf' }}>
                  {inv.senderName} invited you to {inv.roomLabel}
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                  Join their private voice &amp; video room
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => runWithExit(`inv:${inv.id}`, () => onAcceptVoiceInvite(inv))}
              >
                Join
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  runWithExit(`inv:${inv.id}`, () =>
                    send({ type: 'dismiss_voice_invite', targetId: inv.id })
                  )
                }
              >
                Dismiss
              </button>
            </div>
          </div>
        ))}
      </div>
    )}
  </>
  );
};

export type { VoiceRoomId };
