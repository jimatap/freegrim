import React from 'react';
import type { ParticipantConnectionQuality } from '../hooks/useMediaRoom';

interface Props {
  quality?: ParticipantConnectionQuality;
  /** Whether the participant is currently connected to a voice room. */
  inVoice?: boolean;
  size?: 'sm' | 'md';
  style?: React.CSSProperties;
}

interface LevelStyle {
  level: 0 | 1 | 2 | 3;
  resolvedQuality: ParticipantConnectionQuality;
  label: string;
  flame: string;
  glow: string;
  core: string;
  border: string;
  bg: string;
}

const LEVEL_STYLES: Record<0 | 1 | 2 | 3, LevelStyle> = {
  3: {
    level: 3,
    resolvedQuality: 'excellent',
    label: 'Voice connected - strong signal',
    flame: '#4ade80',
    glow: 'rgba(74, 222, 128, 0.45)',
    core: '#eafff0',
    border: 'rgba(134, 239, 172, 0.55)',
    bg: 'rgba(22, 16, 12, 0.92)',
  },
  2: {
    level: 2,
    resolvedQuality: 'good',
    label: 'Voice connected - fair signal',
    flame: '#facc15',
    glow: 'rgba(250, 204, 21, 0.45)',
    core: '#fffbe0',
    border: 'rgba(253, 224, 71, 0.55)',
    bg: 'rgba(22, 16, 12, 0.92)',
  },
  1: {
    level: 1,
    resolvedQuality: 'poor',
    label: 'Voice connected - weak signal',
    flame: '#f87171',
    glow: 'rgba(248, 113, 113, 0.5)',
    core: '#ffe8e8',
    border: 'rgba(252, 165, 165, 0.6)',
    bg: 'rgba(22, 16, 12, 0.92)',
  },
  0: {
    level: 0,
    resolvedQuality: 'lost',
    label: 'Voice connection lost',
    flame: '#ef4444',
    glow: 'rgba(239, 68, 68, 0.25)',
    core: '#ffd4ce',
    border: 'rgba(248, 113, 113, 0.5)',
    bg: 'rgba(62, 18, 18, 0.92)',
  },
};

const CANDLES = [
  { x: 2.5, y: 16, h: 6, idx: 1, animClass: 'wt-candle-flame' },
  { x: 10, y: 12.5, h: 9.5, idx: 2, animClass: 'wt-candle-flame wt-candle-flame-2' },
  { x: 17.5, y: 9, h: 13, idx: 3, animClass: 'wt-candle-flame wt-candle-flame-3' },
] as const;

function resolveLevel(quality?: ParticipantConnectionQuality, inVoice?: boolean): 0 | 1 | 2 | 3 | null {
  if (quality === 'lost') return 0;
  if (quality === 'poor') return 1;
  if (quality === 'good') return 2;
  if (quality === 'excellent') return 3;
  if (inVoice) return 3;
  return null;
}

/**
 * 3-candle voice signal meter replacing the plain voice dot:
 * 3 green (strong), 2 yellow (fair), 1 red (weak), 0 unlit (lost).
 */
export const ConnectionQualityBadge: React.FC<Props> = ({ quality, inVoice = false, size = 'sm', style }) => {
  const level = resolveLevel(quality, inVoice);
  if (level === null) return null;

  const cfg = LEVEL_STYLES[level];
  const svgSize = size === 'md' ? 20 : 16;
  const padding = size === 'md' ? '3px 6px' : '2px 4px';

  return (
    <span
      data-testid="connection-quality-badge"
      data-quality={cfg.resolvedQuality}
      data-level={level}
      title={cfg.label}
      aria-label={cfg.label}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding,
        borderRadius: '999px',
        background: cfg.bg,
        border: `1px solid ${cfg.border}`,
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.75)',
        pointerEvents: 'auto',
        flexShrink: 0,
        lineHeight: 0,
        ...style,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width={svgSize}
        height={svgSize}
        aria-hidden="true"
        style={{ overflow: 'visible', display: 'block' }}
      >
        {CANDLES.map((c) => {
          const lit = level >= c.idx;
          const cx = c.x + 2;
          const wickTop = c.y - 1.5;
          const bodyFill = lit ? '#e8dcc4' : 'rgba(130, 114, 96, 0.34)';
          const bodyStroke = lit ? 'rgba(0, 0, 0, 0.45)' : 'rgba(212, 195, 160, 0.18)';
          const wickColor = lit ? '#2b1e14' : 'rgba(160, 142, 122, 0.45)';

          return (
            <g key={c.idx}>
              {lit ? (
                <g className={c.animClass}>
                  <ellipse cx={cx} cy={wickTop - 2.6} rx={3.4} ry={4.2} fill={cfg.glow} />
                  <path
                    d={`M ${cx} ${wickTop - 6.2} C ${cx + 2.4} ${wickTop - 3.6}, ${cx + 2.3} ${wickTop - 0.6}, ${cx} ${wickTop + 0.1} C ${cx - 2.3} ${wickTop - 0.6}, ${cx - 2.4} ${wickTop - 3.6}, ${cx} ${wickTop - 6.2} Z`}
                    fill={cfg.flame}
                  />
                  <path
                    d={`M ${cx} ${wickTop - 3.8} C ${cx + 1.1} ${wickTop - 2.2}, ${cx + 1} ${wickTop - 0.8}, ${cx} ${wickTop - 0.3} C ${cx - 1} ${wickTop - 0.8}, ${cx - 1.1} ${wickTop - 2.2}, ${cx} ${wickTop - 3.8} Z`}
                    fill={cfg.core}
                    opacity={0.9}
                  />
                </g>
              ) : level === 0 && c.idx === 1 ? (
                <path
                  d={`M ${cx} ${wickTop - 0.5} Q ${cx - 1.4} ${wickTop - 2.6}, ${cx + 0.6} ${wickTop - 4.5}`}
                  fill="none"
                  stroke="rgba(248, 113, 113, 0.65)"
                  strokeWidth={1}
                  strokeLinecap="round"
                />
              ) : null}
              <line
                x1={cx}
                y1={c.y}
                x2={cx}
                y2={wickTop}
                stroke={wickColor}
                strokeWidth={1}
                strokeLinecap="round"
              />
              <rect
                x={c.x}
                y={c.y}
                width={4}
                height={c.h}
                rx={1.1}
                fill={bodyFill}
                stroke={bodyStroke}
                strokeWidth={0.6}
              />
            </g>
          );
        })}
      </svg>
    </span>
  );
};
