import React from 'react';
import {
  AlertTriangle,
  Ban,
  Bookmark,
  Crosshair,
  Crown,
  Eye,
  Feather,
  Flame,
  FlaskConical,
  Ghost,
  Heart,
  KeyRound,
  Moon,
  Shield,
  Skull,
  Sparkles,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { ReminderToken, Role } from '../types/game';
import { PAINTED_ICON_KEYS, useTokenArtStyle, WOODCUT_ICON_KEYS } from '../tokenArt';
import { ROLE_ICONS, type TokenIconComponent } from './RoleIcon';
import { ReminderTooltip } from './ReminderTooltip';

export interface ReminderIconOption {
  key: string;
  label: string;
  icon: LucideIcon;
}

export const REMINDER_ICON_OPTIONS: ReminderIconOption[] = [
  { key: 'flask', label: 'Drunk / Poisoned', icon: FlaskConical },
  { key: 'shield', label: 'Protected / Shielded', icon: Shield },
  { key: 'skull', label: 'Slain / Executed', icon: Skull },
  { key: 'crosshair', label: 'Targeted / Marked', icon: Crosshair },
  { key: 'eye', label: 'Decoy / Watched', icon: Eye },
  { key: 'flame', label: 'Suspicious / Alert', icon: Flame },
  { key: 'sparkles', label: 'Trusted / Blessed', icon: Sparkles },
  { key: 'ghost', label: 'No Ability / Ghost', icon: Ghost },
  { key: 'ban', label: 'Blocked / Used', icon: Ban },
  { key: 'crown', label: 'Leader / Master', icon: Crown },
  { key: 'moon', label: 'Night Effect', icon: Moon },
  { key: 'sun', label: 'Day Effect', icon: Sun },
  { key: 'heart', label: 'Linked / Ally', icon: Heart },
  { key: 'key', label: 'Secret / Key', icon: KeyRound },
  { key: 'feather', label: 'Note / Claim', icon: Feather },
  { key: 'alert', label: 'Warning', icon: AlertTriangle },
];

export interface ReminderColorOption {
  hex: string;
  name: string;
}

export const REMINDER_COLOR_OPTIONS: ReminderColorOption[] = [
  { hex: '#b01c24', name: 'Crimson' },
  { hex: '#24629c', name: 'Sapphire' },
  { hex: '#73449e', name: 'Violet' },
  { hex: '#2c7a5b', name: 'Emerald' },
  { hex: '#b88428', name: 'Brass' },
  { hex: '#b3441c', name: 'Rust' },
  { hex: '#277870', name: 'Teal' },
  { hex: '#5e554d', name: 'Slate' },
];

export interface ReminderPreset {
  label: string;
  iconKey: string;
  color: string;
  description: string;
}

export const COMMON_REMINDER_PRESETS: ReminderPreset[] = [
  {
    label: 'Drunk',
    iconKey: 'flask',
    color: '#73449e',
    description:
      'This player believes their ability works, but it does not function and may yield false information.',
  },
  {
    label: 'Poisoned',
    iconKey: 'flask',
    color: '#2c7a5b',
    description:
      'Temporarily impaired by another role. Their ability malfunctions and may produce false information.',
  },
  {
    label: 'Protected',
    iconKey: 'shield',
    color: '#24629c',
    description: 'Shielded from death or harmful night effects until the protection ends.',
  },
  {
    label: 'Dead',
    iconKey: 'skull',
    color: '#b01c24',
    description: 'Marked to die tonight or already slain by a night ability.',
  },
  {
    label: 'Marked',
    iconKey: 'crosshair',
    color: '#b3441c',
    description: 'Targeted or chosen by another player or role ability.',
  },
  {
    label: 'False Info',
    iconKey: 'eye',
    color: '#b88428',
    description: 'Flagged as a decoy or source of misleading information (for example, registering falsely).',
  },
  {
    label: 'No Ability',
    iconKey: 'ban',
    color: '#5e554d',
    description: 'This player has spent or lost their active ability.',
  },
  {
    label: 'Linked',
    iconKey: 'heart',
    color: '#277870',
    description: 'Paired or bound to another player by a role ability.',
  },
];

/** Infer a plain-language explanation for common reminder token labels when no role ability is attached. */
export function resolveReminderDescription(label?: string): string | undefined {
  const lower = (label || '').trim().toLowerCase();
  if (!lower) return undefined;
  const exact = COMMON_REMINDER_PRESETS.find((p) => p.label.toLowerCase() === lower);
  if (exact) return exact.description;
  if (lower.includes('drunk')) return COMMON_REMINDER_PRESETS[0].description;
  if (lower.includes('poison') || lower.includes('impair')) return COMMON_REMINDER_PRESETS[1].description;
  if (lower.includes('protect') || lower.includes('shield') || lower.includes('safe')) {
    return COMMON_REMINDER_PRESETS[2].description;
  }
  if (lower.includes('dead') || lower.includes('slain') || lower.includes('die') || lower.includes('kill')) {
    return COMMON_REMINDER_PRESETS[3].description;
  }
  if (lower.includes('decoy') || lower.includes('false')) {
    return COMMON_REMINDER_PRESETS[5].description;
  }
  if (lower.includes('no ability') || lower.includes('spent') || lower.includes('used')) {
    return COMMON_REMINDER_PRESETS[6].description;
  }
  if (lower.includes('link') || lower.includes('master') || lower.includes('pair')) {
    return COMMON_REMINDER_PRESETS[7].description;
  }
  if (lower.includes('mark') || lower.includes('target') || lower.includes('chose') || lower.includes('pick')) {
    return COMMON_REMINDER_PRESETS[4].description;
  }
  return undefined;
}

const EXTRA_ICONS: Record<string, LucideIcon> = {
  alert: AlertTriangle,
  ban: Ban,
  bookmark: Bookmark,
  heart: Heart,
};

/** Infer a sensible icon if an older reminder token has no explicit iconKey. */
export function resolveReminderIcon(iconKey?: string, label?: string): TokenIconComponent {
  if (iconKey) {
    if (EXTRA_ICONS[iconKey]) return EXTRA_ICONS[iconKey];
    if (ROLE_ICONS[iconKey]) return ROLE_ICONS[iconKey];
    const opt = REMINDER_ICON_OPTIONS.find((o) => o.key === iconKey);
    if (opt) return opt.icon;
  }
  const lower = (label || '').toLowerCase();
  if (lower.includes('impair') || lower.includes('poison') || lower.includes('drunk')) return FlaskConical;
  if (lower.includes('shield') || lower.includes('protect') || lower.includes('safe') || lower.includes('spare')) return Shield;
  if (lower.includes('dead') || lower.includes('slain') || lower.includes('kill') || lower.includes('execut') || lower.includes('die')) return Skull;
  if (lower.includes('decoy') || lower.includes('red') || lower.includes('false') || lower.includes('watch')) return Eye;
  if (lower.includes('no ability') || lower.includes('spent') || lower.includes('used')) return Ban;
  if (lower.includes('master') || lower.includes('king') || lower.includes('royal')) return Crown;
  if (lower.includes('mark') || lower.includes('target') || lower.includes('pick') || lower.includes('chose')) return Crosshair;
  return Bookmark;
}

/** Resolve an icon key that matches our raster artwork library (painted/woodcut) when available. */
export function resolveReminderArtworkKey(iconKey?: string, label?: string): string | undefined {
  if (iconKey && (PAINTED_ICON_KEYS.has(iconKey) || WOODCUT_ICON_KEYS.has(iconKey))) {
    return iconKey;
  }
  const lower = (label || '').toLowerCase();
  if (lower.includes('impair') || lower.includes('poison') || lower.includes('drunk')) return 'flask';
  if (lower.includes('shield') || lower.includes('protect') || lower.includes('safe') || lower.includes('spare')) return 'shield';
  if (lower.includes('dead') || lower.includes('slain') || lower.includes('kill') || lower.includes('execut') || lower.includes('die')) return 'skull';
  if (lower.includes('decoy') || lower.includes('red') || lower.includes('false') || lower.includes('watch')) return 'eye';
  if (lower.includes('master') || lower.includes('king') || lower.includes('royal')) return 'crown';
  if (lower.includes('mark') || lower.includes('target') || lower.includes('pick') || lower.includes('chose')) return 'crossbow';
  if (lower.includes('note') || lower.includes('custom')) return 'feather';
  return undefined;
}

/** Renders the role/reminder artwork using the user's preferred painted/woodcut token art, falling back to vector icon. */
export const ReminderArtwork: React.FC<{
  iconKey?: string;
  label?: string;
  size: number;
  tintColor?: string;
}> = ({ iconKey, label, size, tintColor = '#fff6e6' }) => {
  const artStyle = useTokenArtStyle();
  const artKey = resolveReminderArtworkKey(iconKey, label);
  const useWoodcut = Boolean(artKey && artStyle === 'woodcut' && WOODCUT_ICON_KEYS.has(artKey));
  const usePainted = Boolean(
    artKey && (artStyle === 'painted' || !useWoodcut) && artStyle !== 'engraved_svg' && PAINTED_ICON_KEYS.has(artKey)
  );

  if (usePainted && artKey) {
    return (
      <img
        src={`/images/tokens/painted/${artKey}.webp`}
        alt=""
        draggable={false}
        style={{
          width: size,
          height: size,
          objectFit: 'contain',
          display: 'block',
          filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.72))',
        }}
      />
    );
  }
  if (useWoodcut && artKey) {
    return (
      <div
        aria-hidden="true"
        style={{
          width: size,
          height: size,
          backgroundColor: tintColor,
          maskImage: `url(/images/tokens/woodcut/${artKey}.webp)`,
          WebkitMaskImage: `url(/images/tokens/woodcut/${artKey}.webp)`,
          maskSize: 'contain',
          WebkitMaskSize: 'contain',
          maskRepeat: 'no-repeat',
          WebkitMaskRepeat: 'no-repeat',
          maskPosition: 'center',
          WebkitMaskPosition: 'center',
          filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.65))',
        }}
      />
    );
  }
  const Icon = resolveReminderIcon(iconKey, label);
  return (
    <Icon
      size={size}
      strokeWidth={2.35}
      style={{ filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.65))' }}
    />
  );
};

interface Props {
  token: ReminderToken;
  role?: Role;
  /** Compact circular token for the Town Circle vs. slightly larger interactive token for panels/modals. */
  variant?: 'circle' | 'chip';
  size?: number;
  /** Override whether to display the text label beneath a circle token (defaults to true only for custom tokens). */
  showLabel?: boolean;
  isPrivateNote?: boolean;
  /** Show rich hover tooltip explaining the reminder token (default: true). */
  showTooltip?: boolean;
  /** Optional explicit description shown in the tooltip. */
  description?: string;
  onRemove?: () => void;
}

export const ReminderTokenBadge: React.FC<Props> = ({
  token,
  role,
  variant = 'circle',
  size,
  showLabel,
  isPrivateNote = false,
  showTooltip = true,
  description,
  onRemove,
}) => {
  const artIconKey = token.iconKey || role?.iconKey;
  const accent = token.color || '#b88428';
  const removeHint = onRemove ? 'Click to remove from this seat' : undefined;
  const resolvedDescription =
    description?.trim() || role?.reminderDescriptions?.[token.label]?.trim() || undefined;
  const shouldShowLabel = showLabel ?? Boolean(token.isCustom);

  if (variant === 'circle') {
    const discPx = size ?? 26;
    const iconPx = Math.max(14, Math.round(discPx * 0.56));

    const content = (
      <div
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
          pointerEvents: showTooltip || onRemove ? 'auto' : 'none',
          cursor: onRemove ? 'pointer' : showTooltip ? 'help' : 'default',
        }}
        onClick={onRemove}
      >
        <div
          data-testid="reminder-token-disc"
          style={{
            position: 'relative',
            width: discPx,
            height: discPx,
            borderRadius: '999px',
            background: `radial-gradient(circle at 35% 30%, ${accent}ee, #18110e)`,
            border: `2px ${isPrivateNote ? 'dashed' : 'solid'} ${accent}`,
            boxShadow: `inset 0 0 8px ${accent}66, 0 3px 8px rgba(0, 0, 0, 0.82)`,
            display: 'grid',
            placeItems: 'center',
            color: '#fff6e6',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 1.5,
              borderRadius: '999px',
              border: '1px solid rgba(255, 246, 230, 0.28)',
              pointerEvents: 'none',
            }}
          />
          <ReminderArtwork iconKey={artIconKey} label={token.label} size={iconPx} tintColor="#fff6e6" />
        </div>
        {shouldShowLabel && (() => {
          const isLongLabel = token.label.length > 13;
          return (
            <span
              style={{
                position: 'relative',
                zIndex: 2,
                marginTop: '-6px',
                fontSize: isLongLabel ? '0.6rem' : '0.67rem',
                fontWeight: 700,
                lineHeight: 1.14,
                color: '#f5ebd8',
                background: 'rgba(16, 11, 9, 0.95)',
                border: `1px solid ${accent}cc`,
                borderRadius: isLongLabel ? '8px' : '999px',
                padding: isLongLabel ? '0.1rem 0.34rem' : '0.07rem 0.36rem',
                maxWidth: '84px',
                textAlign: 'center',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
                boxShadow: '0 2px 5px rgba(0, 0, 0, 0.85)',
                letterSpacing: '0.01em',
              }}
            >
              {token.label}
            </span>
          );
        })()}
      </div>
    );

    if (!showTooltip) return content;

    return (
      <ReminderTooltip
        token={token}
        role={role}
        description={resolvedDescription}
        hint={removeHint}
        isPrivateNote={isPrivateNote}
      >
        {content}
      </ReminderTooltip>
    );
  }

  // 'chip' variant for Seat Inspector & Player Seat Modal
  const discPx = size ?? 26;
  const iconPx = Math.max(12, Math.round(discPx * 0.54));

  const chip = (
    <button
      type="button"
      onClick={onRemove}
      disabled={!onRemove}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.38rem',
        maxWidth: '100%',
        minWidth: 0,
        padding: '0.18rem 0.48rem 0.18rem 0.22rem',
        borderRadius: '16px',
        background: 'linear-gradient(180deg, rgba(38, 29, 23, 0.96), rgba(24, 18, 14, 0.98))',
        border: `1.5px ${isPrivateNote ? 'dashed' : 'solid'} ${accent}`,
        boxShadow: `0 2px 6px rgba(0, 0, 0, 0.45)`,
        color: '#f2e6cf',
        textAlign: 'left',
        cursor: onRemove ? 'pointer' : showTooltip ? 'help' : 'default',
      }}
    >
      <span
        style={{
          width: discPx,
          height: discPx,
          borderRadius: '999px',
          background: `radial-gradient(circle at 35% 30%, ${accent}e6, #18110e)`,
          border: `1.5px solid ${accent}`,
          boxShadow: `inset 0 0 6px ${accent}55`,
          display: 'grid',
          placeItems: 'center',
          color: '#fff6e6',
          flexShrink: 0,
        }}
      >
        <ReminderArtwork iconKey={artIconKey} label={token.label} size={Math.max(13, Math.round(discPx * 0.68))} tintColor="#fff6e6" />
      </span>
      <span
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          lineHeight: 1.15,
          minWidth: 0,
        }}
      >
        <span
          style={{
            fontSize: '0.76rem',
            fontWeight: 600,
            overflowWrap: 'anywhere',
            wordBreak: 'break-word',
          }}
        >
          {token.label}
        </span>
        {role && (
          <span style={{ fontSize: '0.62rem', color: 'var(--text-secondary)' }}>{role.name}</span>
        )}
      </span>
      {onRemove && (
        <X size={12} style={{ color: 'var(--text-secondary)', marginLeft: '0.1rem', flexShrink: 0 }} />
      )}
    </button>
  );

  if (!showTooltip) return chip;

  return (
    <ReminderTooltip
      token={token}
      role={role}
      description={description}
      hint={removeHint}
      isPrivateNote={isPrivateNote}
    >
      {chip}
    </ReminderTooltip>
  );
};
