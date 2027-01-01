import React from 'react';
import { BookOpen, Flame, Lock } from 'lucide-react';

export type PaidTier = 'inner_circle' | 'storyteller';

interface SupporterBadgeProps {
  tier: PaidTier;
  /** True when the current user does not have access to this tier yet. */
  locked?: boolean;
  /** Compact icon-only badge for tight toolbar buttons (keeps full tooltip). */
  compact?: boolean;
  /** Optional custom label text. */
  label?: string;
  style?: React.CSSProperties;
}

const TIER_META: Record<
  PaidTier,
  {
    defaultLabel: string;
    lockedTitle: string;
    unlockedTitle: string;
    iconColor: string;
  }
> = {
  inner_circle: {
    defaultLabel: 'Supporter',
    lockedTitle: 'Requires a ($4/mo) Patreon membership',
    unlockedTitle: 'Included with your ($4/mo) Patreon membership',
    iconColor: '#d99a52',
  },
  storyteller: {
    defaultLabel: 'Supporter',
    lockedTitle: 'Requires a ($4/mo) Patreon membership',
    unlockedTitle: 'Included with your ($4/mo) Patreon membership',
    iconColor: '#e6cfa3',
  },
};

export const SupporterBadge: React.FC<SupporterBadgeProps> = ({
  tier,
  locked = false,
  compact = false,
  label,
  style,
}) => {
  const meta = TIER_META[tier];
  const TierIcon = tier === 'storyteller' ? BookOpen : Flame;
  const title = locked ? meta.lockedTitle : meta.unlockedTitle;
  const text = label ?? meta.defaultLabel;

  if (compact) {
    return (
      <span
        title={title}
        aria-label={title}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.18rem',
          padding: '0.08rem 0.28rem',
          borderRadius: '999px',
          background: locked ? 'rgba(196, 152, 82, 0.14)' : 'rgba(196, 152, 82, 0.1)',
          border: `1px solid ${locked ? 'var(--border-brass)' : 'rgba(196, 152, 82, 0.34)'}`,
          color: meta.iconColor,
          lineHeight: 1,
          flexShrink: 0,
          ...style,
        }}
      >
        <TierIcon size={10} />
        {locked && <Lock size={8} style={{ opacity: 0.9 }} />}
      </span>
    );
  }

  return (
    <span
      className="badge"
      title={title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.26rem',
        fontSize: '0.64rem',
        padding: '0.1rem 0.42rem',
        color: '#e6cfa3',
        background: 'var(--accent-brass-dim)',
        borderColor: locked ? 'var(--border-brass)' : 'rgba(196, 152, 82, 0.36)',
        whiteSpace: 'nowrap',
        flexShrink: 0,
        ...style,
      }}
    >
      <TierIcon size={10} color={meta.iconColor} />
      <span>{text}</span>
      {locked && <Lock size={9} style={{ opacity: 0.85 }} />}
    </span>
  );
};
