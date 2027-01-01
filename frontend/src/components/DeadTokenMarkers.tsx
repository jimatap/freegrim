import React from 'react';
import { Skull } from 'lucide-react';

interface GravestoneMarkerProps {
  tokenDiameter: number;
}

/**
 * Engraved stone headstone displayed at the top of a dead player's token.
 */
export const GravestoneMarker: React.FC<GravestoneMarkerProps> = ({ tokenDiameter }) => {
  const size = Math.max(20, Math.round(tokenDiameter * 0.36));

  return (
    <div
      className="wt-gravestone"
      style={{
        position: 'absolute',
        top: -7,
        left: '50%',
        transform: 'translateX(-50%)',
        width: size,
        height: size,
        display: 'grid',
        placeItems: 'center',
        pointerEvents: 'none',
        zIndex: 6,
        filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.85))',
      }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Arched weathered headstone body */}
        <path
          d="M6 19.5v-9a6 6 0 0 1 12 0v9Z"
          fill="#2a2422"
          stroke="#cdc2b4"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Engraved cross */}
        <path
          d="M12 7.8v6.2M9.4 10.4h5.2"
          stroke="#e5dccf"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        {/* Ground plinth */}
        <rect
          x="3.5"
          y="18.8"
          width="17"
          height="2.6"
          rx="1"
          fill="#1b1716"
          stroke="#b9aea0"
          strokeWidth="1.2"
        />
      </svg>
    </div>
  );
};

interface DeadVoteBadgeProps {
  hasGhostVote: boolean;
  compact?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

/**
 * Dead vote indicator on the bottom-right of a dead player's token.
 * Shows crimson red with a skull while available, turning black once spent.
 * When `onClick` is provided (Storyteller), clicking toggles the ghost vote directly.
 */
export const DeadVoteBadge: React.FC<DeadVoteBadgeProps> = ({
  hasGhostVote,
  compact = false,
  onClick,
}) => {
  const size = compact ? 20 : 23;
  const iconSize = compact ? 11 : 12;
  const title = onClick
    ? hasGhostVote
      ? 'Ghost vote available (click to toggle)'
      : 'Ghost vote spent (click to restore)'
    : hasGhostVote
      ? 'Ghost vote available'
      : 'Ghost vote spent';

  const sharedStyle: React.CSSProperties = {
    position: 'absolute',
    bottom: -3,
    right: -3,
    width: size,
    height: size,
    padding: 0,
    borderRadius: '999px',
    background: hasGhostVote
      ? 'radial-gradient(circle at 35% 30%, #d93632 0%, #a31818 68%, #6e0d0d 100%)'
      : '#110e0e',
    border: `1.5px solid ${hasGhostVote ? '#f4c6bc' : '#4a403d'}`,
    display: 'grid',
    placeItems: 'center',
    color: hasGhostVote ? '#fff5f2' : '#736864',
    boxShadow: hasGhostVote
      ? '0 0 8px rgba(217, 54, 50, 0.55), 0 2px 6px rgba(0, 0, 0, 0.75)'
      : '0 2px 5px rgba(0, 0, 0, 0.7)',
    transition: 'transform 140ms ease, background 220ms ease, border-color 220ms ease, color 220ms ease, box-shadow 220ms ease',
    cursor: onClick ? 'pointer' : 'default',
    zIndex: 10,
  };

  if (onClick) {
    return (
      <button
        type="button"
        data-testid="ghost-vote-toggle-btn"
        aria-label={title}
        title={title}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        style={sharedStyle}
      >
        <Skull size={iconSize} strokeWidth={2.2} />
      </button>
    );
  }

  return (
    <div style={sharedStyle} title={title}>
      <Skull size={iconSize} strokeWidth={2.2} />
    </div>
  );
};
