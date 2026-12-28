import React from 'react';
import { WifiLow, WifiOff } from 'lucide-react';
import type { ParticipantConnectionQuality } from '../hooks/useMediaRoom';

interface Props {
  quality?: ParticipantConnectionQuality;
  size?: 'sm' | 'md';
  style?: React.CSSProperties;
}

/**
 * Subtle signal badge shown on voice/video tiles when a participant's
 * LiveKit connection degrades to poor or lost.
 */
export const ConnectionQualityBadge: React.FC<Props> = ({ quality, size = 'sm', style }) => {
  if (quality !== 'poor' && quality !== 'lost') return null;

  const isLost = quality === 'lost';
  const dim = size === 'md' ? 20 : 16;
  const iconSize = size === 'md' ? 11 : 9;

  return (
    <span
      data-testid="connection-quality-badge"
      data-quality={quality}
      title={isLost ? 'Connection lost' : 'Weak connection'}
      aria-label={isLost ? 'Connection lost' : 'Weak connection'}
      style={{
        width: dim,
        height: dim,
        borderRadius: '999px',
        display: 'grid',
        placeItems: 'center',
        background: isLost ? 'rgba(135, 28, 28, 0.92)' : 'rgba(138, 92, 18, 0.92)',
        border: `1px solid ${isLost ? 'rgba(242, 180, 171, 0.6)' : 'rgba(242, 210, 138, 0.6)'}`,
        color: isLost ? '#ffd4ce' : '#ffe6a3',
        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.65)',
        pointerEvents: 'auto',
        flexShrink: 0,
        ...style,
      }}
    >
      {isLost ? <WifiOff size={iconSize} strokeWidth={2.4} /> : <WifiLow size={iconSize} strokeWidth={2.4} />}
    </span>
  );
};
