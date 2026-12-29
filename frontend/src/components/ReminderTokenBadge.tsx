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
  const Icon = resolveReminderIcon(token.iconKey || role?.iconKey, token.label);
  const accent = token.color || '#b88428';
  const removeHint = onRemove ? 'Click to remove from this seat' : undefined;
  const resolvedDescription =
    description?.trim() || role?.reminderDescriptions?.[token.label]?.trim() || undefined;
  const shouldShowLabel = showLabel ?? Boolean(token.isCustom);

  if (variant === 'circle') {
    const discPx = size ?? 26;
    const iconPx = Math.max(11, Math.round(discPx * 0.52));

    const content = (
      <div
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1px',
          pointerEvents: showTooltip || onRemove ? 'auto' : 'none',
          cursor: onRemove ? 'pointer' : showTooltip ? 'help' : 'default',
        }}
        onClick={onRemove}
      >
        <div
          className="wt-parchment-disc"
          style={{
            position: 'relative',
            width: discPx,
            height: discPx,
            borderRadius: '999px',
            border: `2px ${isPrivateNote ? 'dashed' : 'solid'} ${accent}`,
            boxShadow: `inset 0 0 8px ${accent}55, 0 2px 6px rgba(0, 0, 0, 0.72)`,
            display: 'grid',
            placeItems: 'center',
            color: accent,
            flexShrink: 0,
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 1.5,
              borderRadius: '999px',
              border: `1px solid ${accent}88`,
              pointerEvents: 'none',
            }}
          />
          <Icon
            size={iconPx}
            strokeWidth={2.35}
            style={{ filter: 'drop-shadow(0 1px 0 rgba(255, 248, 232, 0.65))' }}
          />
        </div>
        {shouldShowLabel && (
          <span
            style={{
              fontSize: '0.56rem',
              fontWeight: 700,
              lineHeight: 1.1,
              color: '#f5ebd8',
              background: 'rgba(18, 13, 10, 0.92)',
              border: `1px solid ${accent}aa`,
              borderRadius: '999px',
              padding: '0.04rem 0.28rem',
              maxWidth: '64px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              boxShadow: '0 1px 4px rgba(0, 0, 0, 0.7)',
              letterSpacing: '0.01em',
            }}
          >
            {token.label}
          </span>
        )}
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
        padding: '0.18rem 0.48rem 0.18rem 0.22rem',
        borderRadius: '999px',
        background: 'linear-gradient(180deg, rgba(38, 29, 23, 0.96), rgba(24, 18, 14, 0.98))',
        border: `1.5px ${isPrivateNote ? 'dashed' : 'solid'} ${accent}`,
        boxShadow: `0 2px 6px rgba(0, 0, 0, 0.45)`,
        color: '#f2e6cf',
        cursor: onRemove ? 'pointer' : showTooltip ? 'help' : 'default',
      }}
    >
      <span
        className="wt-parchment-disc"
        style={{
          width: discPx,
          height: discPx,
          borderRadius: '999px',
          border: `1.5px solid ${accent}`,
          boxShadow: `inset 0 0 6px ${accent}55`,
          display: 'grid',
          placeItems: 'center',
          color: accent,
          flexShrink: 0,
        }}
      >
        <Icon size={iconPx} strokeWidth={2.3} />
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.12 }}>
        <span style={{ fontSize: '0.76rem', fontWeight: 600 }}>{token.label}</span>
        {role && (
          <span style={{ fontSize: '0.62rem', color: 'var(--text-secondary)' }}>{role.name}</span>
        )}
      </span>
      {onRemove && (
        <X size={12} style={{ color: 'var(--text-secondary)', marginLeft: '0.1rem' }} />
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
