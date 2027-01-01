import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';

interface HelpTipProps {
  /** Short accessible label describing the field (e.g. "First Night Order"). */
  label: string;
  /** Optional heading displayed inside the tooltip card. */
  title?: string;
  /** Concise explanation shown on hover, focus, or tap. */
  text: string;
  /** Icon size in px (default: 13). */
  size?: number;
}

const VIEWPORT_PAD = 12;
const GAP = 8;

export const HelpTip: React.FC<HelpTipProps> = ({ label, title, text, size = 13 }) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const hide = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => hide();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (triggerRef.current && triggerRef.current.contains(e.target as Node)) return;
      hide();
    };
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown, true);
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
    let top: number;
    if (spaceAbove >= tt.height + GAP) {
      top = trig.top - tt.height - GAP;
    } else if (spaceBelow >= tt.height + GAP) {
      top = trig.bottom + GAP;
    } else if (spaceAbove > spaceBelow) {
      top = Math.max(VIEWPORT_PAD, trig.top - tt.height - GAP);
    } else {
      top = Math.min(vh - tt.height - VIEWPORT_PAD, trig.bottom + GAP);
    }

    setCoords({ top: Math.round(top), left: Math.round(left) });
  }, [open, title, text]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Help: ${label}`}
        aria-expanded={open}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={hide}
        onFocus={() => setOpen(true)}
        onBlur={hide}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 0,
          margin: 0,
          width: size + 4,
          height: size + 4,
          border: 'none',
          borderRadius: '999px',
          background: 'transparent',
          color: open ? '#e6cfa3' : 'var(--text-muted)',
          cursor: 'help',
          verticalAlign: 'middle',
          flexShrink: 0,
          transition: 'color 120ms ease',
        }}
      >
        <HelpCircle size={size} aria-hidden="true" />
      </button>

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
              width: 'min(272px, calc(100vw - 24px))',
              pointerEvents: 'none',
              padding: '0.6rem 0.72rem',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 14,
                right: 14,
                height: 2,
                borderRadius: '0 0 999px 999px',
                background: 'var(--accent-brass)',
              }}
            />
            {title && (
              <div
                className="display-title"
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: '#f2e6cf',
                  marginBottom: '0.24rem',
                  letterSpacing: '0.02em',
                }}
              >
                {title}
              </div>
            )}
            <div
              className="serif-body"
              style={{
                fontSize: '0.84rem',
                lineHeight: 1.4,
                color: 'var(--text-secondary)',
              }}
            >
              {text}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
