import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ChevronDown, ChevronUp, Eye, GripHorizontal, Maximize2 } from 'lucide-react';

export interface FloatingPanelRect {
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  minimized?: boolean;
  collapsed?: boolean;
}

interface FloatingPanelWindowProps {
  id: string;
  title: string;
  rect: FloatingPanelRect;
  globalAltPeek?: boolean;
  headerExtra?: React.ReactNode;
  onFocus: () => void;
  onRectChange: (next: Partial<FloatingPanelRect>) => void;
  onToggleCollapse: () => void;
  onDock: () => void;
  children: React.ReactNode;
}

export const FloatingPanelWindow: React.FC<FloatingPanelWindowProps> = ({
  id,
  title,
  rect,
  globalAltPeek = false,
  headerExtra,
  onFocus,
  onRectChange,
  onToggleCollapse,
  onDock,
  children,
}) => {
  const [hoverPeek, setHoverPeek] = useState(false);
  const [pinnedPeek, setPinnedPeek] = useState(false);
  const dragRef = useRef<{
    kind: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (d.kind === 'move') {
        const nx = Math.max(12, Math.min(vw - Math.min(d.origW, 240), d.origX + (e.clientX - d.startX)));
        const ny = Math.max(54, Math.min(vh - 70, d.origY + (e.clientY - d.startY)));
        onRectChange({ x: Math.round(nx), y: Math.round(ny) });
      } else {
        const nw = Math.max(260, Math.min(Math.min(680, vw - d.origX - 12), d.origW + (e.clientX - d.startX)));
        const nh = Math.max(200, Math.min(Math.min(Math.round(vh * 0.84), vh - d.origY - 12), d.origH + (e.clientY - d.startY)));
        onRectChange({ w: Math.round(nw), h: Math.round(nh) });
      }
    };
    const onPointerUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [onRectChange]);

  if (rect.minimized) return null;

  const isCollapsed = Boolean(rect.collapsed);
  const isPeeking = !isCollapsed && (hoverPeek || pinnedPeek || globalAltPeek);
  const compactControls = rect.w < (headerExtra ? 430 : 370);
  const controlBtnStyle: React.CSSProperties = compactControls
    ? { padding: '0.2rem 0.34rem', fontSize: '0.68rem', minWidth: 24, justifyContent: 'center' }
    : { padding: '0.16rem 0.42rem', fontSize: '0.68rem', gap: '0.22rem' };

  return (
    <div
      data-testid={`floating-panel-${id}`}
      data-peeking={isPeeking ? 'true' : 'false'}
      data-collapsed={isCollapsed ? 'true' : 'false'}
      className="card wt-pop-in"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('select')) {
          window.requestAnimationFrame(() => onFocus());
          return;
        }
        onFocus();
      }}
      style={{
        position: 'fixed',
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.w}px`,
        height: isCollapsed ? 'auto' : `${rect.h}px`,
        zIndex: rect.z,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        borderColor: isPeeking ? 'rgba(196, 152, 82, 0.35)' : 'var(--border-brass)',
        background: isPeeking
          ? 'rgba(22, 16, 12, 0.1)'
          : 'linear-gradient(180deg, rgba(33, 24, 18, 0.96), rgba(18, 13, 10, 0.97))',
        boxShadow: isPeeking
          ? 'none'
          : '0 18px 48px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(242, 214, 152, 0.16)',
        transition: 'background 150ms ease, border-color 150ms ease, box-shadow 150ms ease',
        backdropFilter: isPeeking ? 'none' : 'blur(8px)',
      }}
    >
      {/* Draggable Header */}
      <div
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          setHoverPeek(false);
          setPinnedPeek(false);
          onToggleCollapse();
        }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          onFocus();
          dragRef.current = {
            kind: 'move',
            startX: e.clientX,
            startY: e.clientY,
            origX: rect.x,
            origY: rect.y,
            origW: rect.w,
            origH: rect.h,
          };
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.4rem',
          padding: '0.48rem 0.65rem',
          borderBottom: isCollapsed
            ? 'none'
            : isPeeking
            ? '1px solid rgba(196, 152, 82, 0.2)'
            : '1px solid var(--border-subtle)',
          background: isPeeking ? 'rgba(24, 18, 14, 0.25)' : 'rgba(15, 11, 9, 0.75)',
          cursor: 'grab',
          userSelect: 'none',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.38rem', minWidth: 0 }}>
          <GripHorizontal size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
          <span
            className="display-title"
            style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#e6cfa3',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {title}
          </span>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.26rem', flexShrink: 0 }}>
          {!isCollapsed && headerExtra}
          {!isCollapsed && (
            <button
              type="button"
              data-testid={`floating-panel-peek-${id}`}
              className={`btn btn-sm ${isPeeking ? 'btn-brass' : ''}`}
              style={controlBtnStyle}
              onMouseEnter={() => setHoverPeek(true)}
              onMouseLeave={() => setHoverPeek(false)}
              onClick={(e) => {
                e.stopPropagation();
                setHoverPeek(false);
                setPinnedPeek((v) => !v);
              }}
              title="Hover (or click / hold Alt) to GrimPeek through to the Grimoire"
              aria-label={`GrimPeek ${title}`}
              aria-pressed={pinnedPeek}
            >
              <Eye size={12} />
              {!compactControls && <span>Peek</span>}
            </button>
          )}
          <button
            type="button"
            data-testid={`floating-panel-collapse-${id}`}
            className={`btn btn-sm ${isCollapsed ? 'btn-brass' : ''}`}
            style={controlBtnStyle}
            onClick={(e) => {
              e.stopPropagation();
              setHoverPeek(false);
              setPinnedPeek(false);
              onToggleCollapse();
            }}
            title={isCollapsed ? `Expand ${title}` : `Collapse ${title} to title bar`}
            aria-label={isCollapsed ? `Expand ${title}` : `Collapse ${title}`}
            aria-expanded={!isCollapsed}
          >
            {isCollapsed ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
            {!compactControls && <span>{isCollapsed ? 'Expand' : 'Collapse'}</span>}
          </button>
          <button
            type="button"
            data-testid={`floating-panel-dock-${id}`}
            className="btn btn-sm"
            style={controlBtnStyle}
            onClick={(e) => {
              e.stopPropagation();
              setHoverPeek(false);
              setPinnedPeek(false);
              onDock();
            }}
            title={`Dock ${title} back into its side drawer`}
            aria-label={`Dock ${title}`}
          >
            <ArrowDownLeft size={12} />
            {!compactControls && <span>Dock</span>}
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      {!isCollapsed && (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '0.7rem 0.78rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            opacity: isPeeking ? 0.06 : 1,
            pointerEvents: isPeeking ? 'none' : 'auto',
            transition: 'opacity 140ms ease',
          }}
        >
          {children}
        </div>
      )}

      {/* Bottom-right resize handle */}
      {!isCollapsed && (
        <div
          aria-hidden="true"
          title="Drag to resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            onFocus();
            dragRef.current = {
              kind: 'resize',
              startX: e.clientX,
              startY: e.clientY,
              origX: rect.x,
              origY: rect.y,
              origW: rect.w,
              origH: rect.h,
            };
          }}
          style={{
            position: 'absolute',
            right: 2,
            bottom: 2,
            width: 16,
            height: 16,
            cursor: 'nwse-resize',
            display: 'grid',
            placeItems: 'center',
            opacity: isPeeking ? 0.15 : 0.6,
            color: '#c49852',
            userSelect: 'none',
          }}
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </div>
      )}
    </div>
  );
};

interface MinimizedPillTrayProps {
  items: { id: string; title: string }[];
  onRestore: (id: string) => void;
  onDock: (id: string) => void;
}

export const FloatingPanelMinimizedTray: React.FC<MinimizedPillTrayProps> = ({
  items,
  onRestore,
  onDock,
}) => {
  if (items.length === 0) return null;
  return (
    <div
      data-testid="floating-panel-minimized-tray"
      style={{
        position: 'fixed',
        bottom: '0.85rem',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 62,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.4rem',
        maxWidth: '92vw',
        pointerEvents: 'none',
      }}
    >
      {items.map((item) => (
        <div
          key={item.id}
          className="card wt-pop-in"
          style={{
            pointerEvents: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.32rem 0.55rem',
            borderRadius: '999px',
            borderColor: 'var(--border-brass)',
            background: 'rgba(26, 19, 14, 0.95)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.72)',
            fontSize: '0.74rem',
          }}
        >
          <button
            type="button"
            onClick={() => onRestore(item.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.32rem',
              background: 'transparent',
              border: 'none',
              padding: 0,
              color: '#f2e6cf',
              fontWeight: 600,
              cursor: 'pointer',
              fontSize: '0.74rem',
            }}
            title={`Restore ${item.title}`}
          >
            <Maximize2 size={11} color="#e6cfa3" />
            <span>{item.title}</span>
          </button>
          <button
            type="button"
            onClick={() => onDock(item.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(212, 195, 160, 0.1)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '999px',
              width: 19,
              height: 19,
              padding: 0,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
            title={`Dock ${item.title} back into side drawer`}
            aria-label={`Dock ${item.title}`}
          >
            <ArrowDownLeft size={10} />
          </button>
        </div>
      ))}
    </div>
  );
};
