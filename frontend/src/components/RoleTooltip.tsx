import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Role } from '../types/game';
import { RoleIcon, TEAM_COLORS, TEAM_LABELS } from './RoleIcon';

interface RoleTooltipProps {
  role?: Role | null;
  /** Optional context line shown beneath the role name (e.g. "Your speculative guess"). */
  subtitle?: string;
  /** Include Storyteller-only night order numbers, reminders, and night reminder text. */
  showStorytellerMeta?: boolean;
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

export const RoleTooltip: React.FC<RoleTooltipProps> = ({
  role,
  subtitle,
  showStorytellerMeta = false,
  delayMs = 170,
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
    if (disabled || !role) return;
    clearTimer();
    if (delayMs <= 0) {
      setOpen(true);
      return;
    }
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      setOpen(true);
    }, delayMs);
  }, [clearTimer, delayMs, disabled, role]);

  useEffect(() => {
    if (disabled || !role) {
      hide();
    }
  }, [disabled, role, hide]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  // Dismiss on scroll, pointer down, resize, or Escape so tooltips never linger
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
  }, [open, role, subtitle, showStorytellerMeta]);

  if (!role || disabled) {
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

  const teamColor = TEAM_COLORS[role.team] || '#c49852';
  const wakeBadges: string[] = [];
  if (role.firstNight > 0) {
    wakeBadges.push(showStorytellerMeta ? `1st Night #${role.firstNight}` : '1st Night');
  }
  if (role.otherNight > 0) {
    wakeBadges.push(showStorytellerMeta ? `Other Nights #${role.otherNight}` : 'Other Nights');
  }
  if (wakeBadges.length === 0) {
    wakeBadges.push('Passive');
  }

  const stFirst = showStorytellerMeta ? role.firstNightReminder?.trim() : '';
  const stOther = showStorytellerMeta ? role.otherNightReminder?.trim() : '';
  const hasReminders = showStorytellerMeta && role.reminders && role.reminders.length > 0;
  const hasStNotes = Boolean(stFirst || stOther);
  const sameStNote = Boolean(stFirst && stOther && stFirst === stOther);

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
              zIndex: 9999,
              width: 'min(296px, calc(100vw - 24px))',
              pointerEvents: 'none',
            }}
          >
            {/* Team-tinted top accent bar */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 14,
                right: 14,
                height: 2,
                borderRadius: '0 0 999px 999px',
                background: teamColor,
              }}
            />

            {/* Header: mini token, role name, team pill */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '0.55rem',
                marginBottom: '0.45rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                <div style={{ flexShrink: 0 }}>
                  <RoleIcon role={role} diameter={30} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    className="display-title"
                    style={{
                      fontSize: '0.9rem',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      lineHeight: 1.2,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {role.name}
                  </div>
                  {subtitle && (
                    <div
                      style={{
                        fontSize: '0.68rem',
                        color: 'var(--accent-brass)',
                        lineHeight: 1.2,
                        marginTop: '0.1rem',
                      }}
                    >
                      {subtitle}
                    </div>
                  )}
                </div>
              </div>

              <span
                style={{
                  flexShrink: 0,
                  padding: '0.14rem 0.48rem',
                  borderRadius: '999px',
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  color: teamColor,
                  background: `${teamColor}1c`,
                  border: `1px solid ${teamColor}55`,
                }}
              >
                {TEAM_LABELS[role.team]}
              </span>
            </div>

            {/* Ability text */}
            <p
              className="serif-body"
              style={{
                margin: 0,
                fontSize: '0.9rem',
                lineHeight: 1.38,
                color: 'var(--text-primary)',
              }}
            >
              {role.ability || 'No ability text provided.'}
            </p>

            {/* Footer metadata: wake timing + setup modifier */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '0.32rem',
                marginTop: '0.55rem',
                paddingTop: '0.48rem',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              {wakeBadges.map((label) => (
                <span
                  key={label}
                  style={{
                    padding: '0.1rem 0.4rem',
                    borderRadius: '4px',
                    fontSize: '0.68rem',
                    color: 'var(--text-secondary)',
                    background: 'rgba(212, 195, 160, 0.08)',
                  }}
                >
                  {label}
                </span>
              ))}
              {role.setup && (
                <span
                  style={{
                    padding: '0.1rem 0.4rem',
                    borderRadius: '4px',
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    color: 'var(--accent-brass)',
                    background: 'var(--accent-brass-dim)',
                    border: '1px solid var(--border-brass)',
                  }}
                >
                  Setup Modifier
                </span>
              )}
            </div>

            {/* Storyteller-only reminders and night reminder hints */}
            {(hasReminders || hasStNotes) && (
              <div
                style={{
                  marginTop: '0.48rem',
                  paddingTop: '0.45rem',
                  borderTop: '1px dashed var(--border-brass)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.32rem',
                  fontSize: '0.72rem',
                }}
              >
                {hasReminders && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.28rem' }}>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.68rem' }}>Reminders:</span>
                    {role.reminders.map((rem) => (
                      <span
                        key={rem}
                        style={{
                          padding: '0.06rem 0.4rem',
                          borderRadius: '999px',
                          fontSize: '0.66rem',
                          background: 'var(--accent-wax-dim)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border-wax)',
                        }}
                      >
                        {rem}
                      </span>
                    ))}
                  </div>
                )}
                {sameStNote ? (
                  <div style={{ color: 'var(--accent-brass)', lineHeight: 1.32 }}>
                    <strong style={{ fontWeight: 600 }}>ST:</strong> {stFirst}
                  </div>
                ) : (
                  <>
                    {stFirst && (
                      <div style={{ color: 'var(--accent-brass)', lineHeight: 1.32 }}>
                        <strong style={{ fontWeight: 600 }}>ST 1st:</strong> {stFirst}
                      </div>
                    )}
                    {stOther && (
                      <div style={{ color: 'var(--accent-brass)', lineHeight: 1.32 }}>
                        <strong style={{ fontWeight: 600 }}>ST Other:</strong> {stOther}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};
