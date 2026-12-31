import React, { useEffect, useState } from 'react';
import { Eye, Maximize2, X } from 'lucide-react';

export interface GrimPeekState {
  peeking: boolean;
  minimized: boolean;
  setPeeking: (v: boolean) => void;
  setMinimized: (v: boolean) => void;
  backdropStyle: React.CSSProperties;
  panelStyle: React.CSSProperties;
  contentStyle: React.CSSProperties;
}

/**
 * Shared state for Storyteller modals supporting Proposal C:
 * - Hover the Eye (or hold Alt) to make the modal translucent and peek at the live Grimoire
 * - Click the Eye to minimize the modal into a floating pill while preserving all draft state
 */
export function useGrimPeek(open: boolean, enabled = true): GrimPeekState {
  const [peeking, setPeeking] = useState(false);
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    if (!open || !enabled) {
      setPeeking(false);
      setMinimized(false);
    }
  }, [open, enabled]);

  useEffect(() => {
    if (!open || !enabled || minimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        setPeeking(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        setPeeking(false);
      }
    };
    const onBlur = () => setPeeking(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [open, enabled, minimized]);

  const backdropStyle: React.CSSProperties = peeking
    ? {
        background: 'rgba(10, 7, 6, 0.04)',
        backdropFilter: 'none',
        transition: 'background 0.18s ease',
      }
    : {
        transition: 'background 0.18s ease',
      };

  const panelStyle: React.CSSProperties = peeking
    ? {
        background: 'rgba(24, 18, 14, 0.08)',
        borderColor: 'rgba(196, 152, 82, 0.28)',
        boxShadow: 'none',
        transition: 'background 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease',
      }
    : {
        transition: 'background 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease',
      };

  const contentStyle: React.CSSProperties = peeking
    ? {
        opacity: 0.06,
        pointerEvents: 'none',
        transition: 'opacity 0.16s ease',
      }
    : {
        opacity: 1,
        transition: 'opacity 0.16s ease',
      };

  return {
    peeking,
    minimized,
    setPeeking,
    setMinimized,
    backdropStyle,
    panelStyle,
    contentStyle,
  };
}

interface GrimPeekButtonProps {
  peeking: boolean;
  onPeekChange: (peeking: boolean) => void;
  onMinimize: () => void;
}

export const GrimPeekButton: React.FC<GrimPeekButtonProps> = ({
  peeking,
  onPeekChange,
  onMinimize,
}) => (
  <button
    type="button"
    data-testid="grim-peek-btn"
    className={`btn btn-sm ${peeking ? 'btn-brass' : ''}`}
    onMouseEnter={() => onPeekChange(true)}
    onMouseLeave={() => onPeekChange(false)}
    onClick={() => {
      onPeekChange(false);
      onMinimize();
    }}
    title="Hover (or hold Alt) to peek through to the Grimoire. Click to minimize and interact with the Grim."
    aria-label="Peek or minimize to view Grimoire"
    style={{
      opacity: 1,
      position: 'relative',
      zIndex: 5,
      borderColor: peeking ? 'var(--accent-brass)' : undefined,
      boxShadow: peeking ? '0 0 12px rgba(196, 152, 82, 0.45)' : undefined,
    }}
  >
    <Eye size={13} />
    <span>{peeking ? 'Peeking...' : 'Peek Grim'}</span>
  </button>
);

interface GrimMinimizedPillProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  offsetBottomPx?: number;
  onRestore: () => void;
  onClose: () => void;
}

export const GrimMinimizedPill: React.FC<GrimMinimizedPillProps> = ({
  title,
  subtitle = 'Click to restore',
  icon,
  offsetBottomPx = 68,
  onRestore,
  onClose,
}) => (
  <div
    data-testid="grim-minimized-pill"
    style={{
      position: 'fixed',
      bottom: `${offsetBottomPx}px`,
      right: '20px',
      zIndex: 52,
      display: 'flex',
      alignItems: 'center',
      gap: '0.35rem',
      padding: '0.32rem 0.42rem 0.32rem 0.68rem',
      borderRadius: '999px',
      background: 'linear-gradient(180deg, rgba(38, 29, 21, 0.96), rgba(22, 17, 13, 0.98))',
      border: '1.5px solid var(--border-brass)',
      boxShadow: '0 10px 28px rgba(0, 0, 0, 0.78), 0 0 14px rgba(196, 152, 82, 0.25)',
      backdropFilter: 'blur(8px)',
    }}
  >
    <button
      type="button"
      onClick={onRestore}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
        background: 'transparent',
        border: 'none',
        padding: 0,
        cursor: 'pointer',
        textAlign: 'left',
        color: '#f2e6cf',
      }}
      title={`Restore ${title}`}
    >
      {icon && <span style={{ display: 'inline-flex', color: '#e6cfa3', flexShrink: 0 }}>{icon}</span>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.05rem' }}>
        <span style={{ fontSize: '0.78rem', fontWeight: 700, lineHeight: 1.15 }}>{title}</span>
        <span style={{ fontSize: '0.66rem', color: '#c49852', lineHeight: 1.15 }}>{subtitle}</span>
      </div>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.2rem',
          marginLeft: '0.25rem',
          padding: '0.16rem 0.46rem',
          borderRadius: '999px',
          background: 'rgba(196, 152, 82, 0.2)',
          border: '1px solid rgba(196, 152, 82, 0.45)',
          color: '#f7e1a8',
          fontSize: '0.68rem',
          fontWeight: 700,
        }}
      >
        <Maximize2 size={10} /> Restore
      </span>
    </button>
    <button
      type="button"
      onClick={onClose}
      aria-label={`Close ${title}`}
      title={`Close ${title}`}
      style={{
        width: 24,
        height: 24,
        borderRadius: '999px',
        border: '1px solid rgba(212, 195, 160, 0.18)',
        background: 'rgba(14, 11, 9, 0.65)',
        color: 'var(--text-secondary)',
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        flexShrink: 0,
      }}
    >
      <X size={12} />
    </button>
  </div>
);
