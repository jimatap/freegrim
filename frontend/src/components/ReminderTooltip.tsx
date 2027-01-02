import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReminderToken, Role } from '../types/game';
import { TEAM_COLORS, TEAM_LABELS } from './RoleIcon';
import { ReminderArtwork, resolveReminderDescription } from './ReminderTokenBadge';

interface ReminderTooltipProps {
  token: Pick<ReminderToken, 'label' | 'color' | 'iconKey' | 'roleId'>;
  role?: Role | null;
  /** Optional explicit explanation text (e.g. from a status preset or script status). */
  description?: string;
  /** Optional footer hint (e.g. "Click to remove from this seat"). */
  hint?: string;
  /** Whether this reminder is a private player note rather than a Grimoire token. */
  isPrivateNote?: boolean;
  /** Hover open delay in ms to prevent flicker while moving across the circle. */
  delayMs?: number;
  /** Disable tooltip behavior while keeping children intact. */
  disabled?: boolean;
  /** Wrapper element tag (default: 'span'). */
  as?: 'span' | 'div';
  style?: React.CSSProperties;
  className?: string;
  children: React.ReactNode;
}

interface TooltipCoords {
  top: number;
  left: number;
  placedAbove: boolean;
}

const VIEWPORT_PAD = 12;
const GAP = 10;

export const ReminderTooltip: React.FC<ReminderTooltipProps> = ({
  token,
  role,
  description,
  hint,
  isPrivateNote = false,
  delayMs = 150,
  disabled = false,
  as = 'span',
  style,
  className,
  children,
}) => {
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);

  const clearTimer = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  }, []);

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  const scheduleOpen = useCallback(() => {
    if (disabled) return;
    clearTimer();
    if (delayMs <= 0) {
      setOpen(true);
      return;
    }
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      setOpen(true);
    }, delayMs);
  }, [clearTimer, delayMs, disabled]);

  useEffect(() => {
    if (disabled) {
      hide();
    }
  }, [disabled, hide]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  useEffect(() => {
    if (!open) return;
    const onDismiss = () => hide();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    window.addEventListener('scroll', onDismiss, true);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('pointerdown', onDismiss, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', onDismiss, true);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('pointerdown', onDismiss, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, hide]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !tooltipRef.current) return;
    const trig = triggerRef.current.getBoundingClientRect();
    const tt = tooltipRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = trig.left + trig.width / 2 - tt.width / 2;
    left = Math.max(VIEWPORT_PAD, Math.min(left, vw - tt.width - VIEWPORT_PAD));

    const spaceAbove = trig.top - VIEWPORT_PAD;
    const spaceBelow = vh - trig.bottom - VIEWPORT_PAD;
    let placedAbove = false;
    let top: number;

    if (spaceAbove >= tt.height + GAP) {
      top = trig.top - tt.height - GAP;
      placedAbove = true;
    } else if (spaceBelow >= tt.height + GAP) {
      top = trig.bottom + GAP;
      placedAbove = false;
    } else if (spaceAbove > spaceBelow) {
      top = Math.max(VIEWPORT_PAD, trig.top - tt.height - GAP);
      placedAbove = true;
    } else {
      top = Math.min(vh - tt.height - VIEWPORT_PAD, trig.bottom + GAP);
      placedAbove = false;
    }

    setCoords({ top: Math.round(top), left: Math.round(left), placedAbove });
  }, [open, token.label, token.color, role, description, hint, isPrivateNote]);

  if (disabled) {
    if (style || className) {
      const Tag = as;
      return (
        <Tag className={className} style={style}>
          {children}
        </Tag>
      );
    }
    return <>{children}</>;
  }

  const accent = token.color || (role ? TEAM_COLORS[role.team] : '#b88428') || '#b88428';
  const badgeColor = role ? TEAM_COLORS[role.team] || accent : accent;
  const artIconKey = token.iconKey || role?.iconKey;

  const bodyText =
    description?.trim() ||
    role?.ability?.trim() ||
    resolveReminderDescription(token.label) ||
    'Reminder token used to track an active effect or note on this seat.';

  const badgeText = role
    ? TEAM_LABELS[role.team] || 'Role'
    : isPrivateNote
    ? 'Private Note'
    : 'Status';

  const Tag = as;

  return (
    <>
      <Tag
        ref={(node: HTMLElement | null) => {
          triggerRef.current = node;
        }}
        className={className}
        style={{ display: as === 'span' ? 'inline-flex' : 'block', ...style }}
        onMouseEnter={scheduleOpen}
        onMouseLeave={hide}
        onFocus={scheduleOpen}
        onBlur={hide}
      >
        {children}
      </Tag>

      {open &&
        createPortal(
          <div
            ref={tooltipRef}
            role="tooltip"
            className="wt-role-tooltip"
            style={{
              position: 'fixed',
              top: coords ? coords.top : -9999,
              left: coords ? coords.left : -9999,
              visibility: coords ? 'visible' : 'hidden',
              zIndex: 10000,
              width: 'min(276px, calc(100vw - 24px))',
              pointerEvents: 'none',
            }}
          >
            {/* Accent top bar */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 14,
                right: 14,
                height: 2,
                borderRadius: '0 0 999px 999px',
                background: accent,
              }}
            />

            {/* Header: engraved reminder disc, label, source badge */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '0.5rem',
                marginBottom: '0.42rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.48rem', minWidth: 0 }}>
                <span
                  style={{
                    position: 'relative',
                    width: 30,
                    height: 30,
                    borderRadius: '999px',
                    background: `radial-gradient(circle at 35% 30%, ${accent}e6, #18110e)`,
                    border: `2px ${isPrivateNote ? 'dashed' : 'solid'} ${accent}`,
                    boxShadow: `inset 0 0 7px ${accent}55, 0 2px 5px rgba(0, 0, 0, 0.6)`,
                    display: 'grid',
                    placeItems: 'center',
                    color: '#fff6e6',
                    flexShrink: 0,
                  }}
                >
                  <ReminderArtwork iconKey={artIconKey} label={token.label} size={20} tintColor="#fff6e6" />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div
                    className="display-title"
                    style={{
                      fontSize: '0.86rem',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      lineHeight: 1.22,
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                    }}
                  >
                    {token.label}
                  </div>
                  <div
                    style={{
                      fontSize: '0.66rem',
                      color: 'var(--text-muted)',
                      lineHeight: 1.2,
                      marginTop: '0.08rem',
                    }}
                  >
                    {role
                      ? `${role.name} reminder`
                      : isPrivateNote
                      ? 'Your private note (only visible to you)'
                      : 'Reminder token'}
                  </div>
                </div>
              </div>

              <span
                style={{
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  padding: '0.14rem 0.44rem',
                  borderRadius: '999px',
                  background: `${badgeColor}26`,
                  border: `1px solid ${badgeColor}88`,
                  color: '#f5ebd8',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {badgeText}
              </span>
            </div>

            {/* Body: role ability or status explanation */}
            <div
              className="serif-body"
              style={{
                fontSize: '0.8rem',
                lineHeight: 1.42,
                color: 'var(--text-secondary)',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
              }}
            >
              {bodyText}
            </div>

            {hint && (
              <div
                style={{
                  marginTop: '0.42rem',
                  paddingTop: '0.35rem',
                  borderTop: '1px solid rgba(196, 152, 82, 0.2)',
                  fontSize: '0.68rem',
                  color: 'var(--accent-brass)',
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                }}
              >
                {hint}
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};
