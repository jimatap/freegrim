import React, { useId } from 'react';
import { HelpCircle } from 'lucide-react';
import { PAINTED_ICON_KEYS, useTokenArtStyle, WOODCUT_ICON_KEYS } from '../tokenArt';
import type { Role, TeamType, TokenArtStyle } from '../types/game';
import { TOKEN_ICON_LIBRARY, TokenGlyph } from './iconLibrary';

/** Readable muted-heirloom team colors for dark panels, headers, and badges. */
export const TEAM_COLORS: Record<TeamType, string> = {
  citizen: '#4f96d6',
  stranger: '#4cb5a8',
  accomplice: '#e07a42',
  fiend: '#e04850',
  wanderer: '#a484c4',
  myth: '#d4aa5a',
};

/** Deep engraved-ink team colors for high contrast on aged parchment tokens. */
export const TEAM_INK_COLORS: Record<TeamType, string> = {
  citizen: '#144475',
  stranger: '#1a615c',
  accomplice: '#9c3614',
  fiend: '#99141c',
  wanderer: '#563475',
  myth: '#855c14',
};

/** Outer ring & subtle edge wash so Good (blue) vs Evil (red) reads immediately at a glance. */
export const TEAM_RING_COLORS: Record<TeamType, { rim: string; wash: string }> = {
  citizen: { rim: '#24629c', wash: 'rgba(30, 92, 150, 0.32)' },
  stranger: { rim: '#277870', wash: 'rgba(34, 114, 106, 0.3)' },
  accomplice: { rim: '#b3441c', wash: 'rgba(176, 62, 24, 0.34)' },
  fiend: { rim: '#b01c24', wash: 'rgba(176, 24, 34, 0.38)' },
  wanderer: { rim: '#6b4291', wash: 'rgba(102, 60, 140, 0.3)' },
  myth: { rim: '#9c7020', wash: 'rgba(156, 112, 32, 0.3)' },
};

export const TEAM_LABELS: Record<TeamType, string> = {
  citizen: 'Citizen',
  stranger: 'Stranger',
  accomplice: 'Accomplice',
  fiend: 'Fiend',
  wanderer: 'Wanderer',
  myth: 'Myth',
};

export type TokenIconComponent = React.ComponentType<{
  size?: number | string;
  strokeWidth?: number | string;
  style?: React.CSSProperties;
}>;

/** Map of all engraved token icon keys to React icon components (used by RoleIcon & ReminderTokenBadge). */
export const ROLE_ICONS: Record<string, TokenIconComponent> = Object.fromEntries(
  TOKEN_ICON_LIBRARY.map((def) => [
    def.key,
    ({
      size = 20,
      strokeWidth = 1.9,
      style,
    }: {
      size?: number | string;
      strokeWidth?: number | string;
      style?: React.CSSProperties;
    }) => (
      <TokenGlyph
        iconKey={def.key}
        size={typeof size === 'number' ? size : Number(size) || 20}
        strokeWidth={typeof strokeWidth === 'number' ? strokeWidth : Number(strokeWidth) || 1.9}
        style={style}
      />
    ),
  ])
);

interface Props {
  role?: Role;
  /** Icon size in px; total token diameter scales from this (or exact pixel diameter when `diameter` is provided). */
  size?: number;
  diameter?: number;
  showName?: boolean;
  /** Visual hint when a player has marked a speculative guess on another seat. */
  isGuess?: boolean;
  /** Optional alignment override when a player's alignment differs from their role's default team. */
  alignmentOverride?: 'good' | 'evil';
  /** Optional explicit override (used by Preferences Live Preview). */
  artStyleOverride?: TokenArtStyle;
}

export const RoleIcon: React.FC<Props> = ({
  role,
  size = 24,
  diameter,
  showName = false,
  isGuess = false,
  alignmentOverride,
  artStyleOverride,
}) => {
  const arcId = useId();
  const globalArtStyle = useTokenArtStyle();
  const artStyle = artStyleOverride ?? globalArtStyle;
  const tokenPx = diameter ?? size + 18;
  const isLarge = tokenPx >= 56;
  const flippedToEvil =
    alignmentOverride === 'evil' && (role?.team === 'citizen' || role?.team === 'stranger');
  const flippedToGood =
    alignmentOverride === 'good' && (role?.team === 'accomplice' || role?.team === 'fiend');
  const effectiveTeam = flippedToEvil ? 'fiend' : flippedToGood ? 'citizen' : role?.team;
  const inkColor = effectiveTeam ? TEAM_INK_COLORS[effectiveTeam] || '#5a432b' : '#6b5c49';
  const ring = effectiveTeam
    ? TEAM_RING_COLORS[effectiveTeam]
    : { rim: '#4a3929', wash: 'rgba(72, 48, 24, 0.35)' };
  const hasCurvedName = showName && !!role && isLarge;

  const iconKey = role?.iconKey || '';
  const useWoodcut = Boolean(role && artStyle === 'woodcut' && WOODCUT_ICON_KEYS.has(iconKey));
  const usePainted = Boolean(role && artStyle === 'painted' && PAINTED_ICON_KEYS.has(iconKey));
  const isRaster = useWoodcut || usePainted;

  const iconPx = Math.round(
    diameter
      ? diameter * (isRaster ? (hasCurvedName ? 0.52 : 0.64) : hasCurvedName ? 0.39 : 0.5)
      : size * (isRaster ? 0.96 : 0.78)
  );

  // Scale curved serif text in 100x100 viewBox units so names are large and legible without overflowing
  const nameLen = role?.name.length ?? 0;
  const curvedFontSize =
    nameLen >= 19 ? 9.6 : nameLen >= 16 ? 10.8 : nameLen >= 13 ? 12.2 : nameLen >= 10 ? 13.6 : 14.8;

  return (
    <div
      className="wt-parchment-disc"
      data-token-art={useWoodcut ? 'woodcut' : usePainted ? 'painted' : 'engraved_svg'}
      style={{
        position: 'relative',
        width: tokenPx,
        height: tokenPx,
        borderRadius: '999px',
        border: `${isLarge ? 3.5 : 2}px ${isGuess ? 'dashed' : 'solid'} ${ring.rim}`,
        boxShadow: role
          ? `inset 0 0 ${isLarge ? 14 : 8}px ${ring.wash}, inset 0 0 6px rgba(42, 26, 14, 0.45), 0 4px 10px rgba(0, 0, 0, 0.58)`
          : 'inset 0 0 12px rgba(72, 48, 24, 0.5), 0 4px 10px rgba(0, 0, 0, 0.55)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {/* Colored ink halo ring right inside rim for clear Red vs Blue distinction */}
      <div
        style={{
          position: 'absolute',
          inset: isLarge ? 3 : 2,
          borderRadius: '999px',
          border: `${isLarge ? 1.5 : 1}px solid ${ring.rim}cc`,
          pointerEvents: 'none',
        }}
      />
      {isLarge && !hasCurvedName && (
        <div
          style={{
            position: 'absolute',
            inset: 7,
            borderRadius: '999px',
            border: `1px dotted ${inkColor}66`,
            pointerEvents: 'none',
          }}
        />
      )}

      <div
        style={{
          color: inkColor,
          display: 'grid',
          placeItems: 'center',
          filter: usePainted
            ? 'drop-shadow(0 1px 2px rgba(36, 20, 12, 0.32))'
            : 'drop-shadow(0 1px 0 var(--token-ink-highlight))',
          marginTop: hasCurvedName ? `-${Math.round(tokenPx * (isRaster ? 0.16 : 0.14))}px` : 0,
          opacity: role ? 1 : 0.58,
        }}
      >
        {!role ? (
          <HelpCircle size={iconPx} strokeWidth={1.7} />
        ) : useWoodcut ? (
          <div
            aria-hidden="true"
            style={{
              width: iconPx,
              height: iconPx,
              backgroundColor: inkColor,
              maskImage: `url(/images/tokens/woodcut/${iconKey}.webp)`,
              WebkitMaskImage: `url(/images/tokens/woodcut/${iconKey}.webp)`,
              maskSize: 'contain',
              WebkitMaskSize: 'contain',
              maskRepeat: 'no-repeat',
              WebkitMaskRepeat: 'no-repeat',
              maskPosition: 'center',
              WebkitMaskPosition: 'center',
            }}
          />
        ) : usePainted ? (
          <img
            src={`/images/tokens/painted/${iconKey}.webp`}
            alt=""
            draggable={false}
            style={{
              width: iconPx,
              height: iconPx,
              objectFit: 'contain',
              display: 'block',
            }}
          />
        ) : (
          <TokenGlyph iconKey={role.iconKey} size={iconPx} strokeWidth={1.95} />
        )}
      </div>

      {/* Curved bottom-arc serif typography */}
      {hasCurvedName && role && (
        <svg
          viewBox="0 0 100 100"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
          aria-hidden="true"
        >
          <defs>
            <path id={arcId} d="M 10,50 A 40,40 0 0,0 90,50" />
          </defs>
          <text
            fill={inkColor}
            fontSize={curvedFontSize}
            fontWeight="700"
            letterSpacing={nameLen >= 16 ? '0.15' : nameLen >= 13 ? '0.35' : '0.55'}
            style={{
              fontFamily: "var(--font-display)",
              textTransform: 'uppercase',
            }}
          >
            <textPath href={`#${arcId}`} startOffset="50%" textAnchor="middle">
              {role.name}
            </textPath>
          </text>
        </svg>
      )}
    </div>
  );
};
