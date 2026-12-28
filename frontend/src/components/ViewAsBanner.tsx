import React from 'react';
import { Eye, X } from 'lucide-react';
import type { ViewAsMode } from '../types/game';

interface Props {
  viewAs: ViewAsMode;
  busy?: boolean;
  onChange: (next: ViewAsMode) => void;
}

export const VIEW_AS_OPTIONS: { value: Exclude<ViewAsMode, ''>; label: string }[] = [
  { value: 'guest', label: 'Guest' },
  { value: 'free', label: 'Free Account' },
  { value: 'storyteller', label: 'Supporter ($4)' },
];

export const ViewAsBanner: React.FC<Props> = ({ viewAs, busy = false, onChange }) => {
  if (!viewAs) return null;

  const currentLabel =
    VIEW_AS_OPTIONS.find((opt) => opt.value === viewAs)?.label || viewAs;

  return (
    <div
      role="status"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 90,
        width: '100%',
        padding: '0.42rem 0.9rem',
        background: 'linear-gradient(90deg, rgba(145, 50, 42, 0.96), rgba(112, 36, 31, 0.96))',
        borderBottom: '1px solid rgba(212, 166, 98, 0.45)',
        color: '#f8ecd6',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.6rem',
        fontSize: '0.8rem',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.35)',
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600 }}>
        <Eye size={14} color="#e6cfa3" />
        Admin Preview: Viewing as {currentLabel}
      </span>

      <select
        aria-label="Switch preview account type"
        className="input"
        disabled={busy}
        value={viewAs}
        onChange={(e) => onChange(e.target.value as ViewAsMode)}
        style={{
          width: 'auto',
          padding: '0.2rem 0.5rem',
          fontSize: '0.76rem',
          background: 'rgba(18, 12, 10, 0.65)',
          borderColor: 'rgba(212, 166, 98, 0.45)',
          color: '#f8ecd6',
        }}
      >
        {VIEW_AS_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={() => onChange('')}
        style={{
          padding: '0.2rem 0.55rem',
          fontSize: '0.75rem',
          background: 'rgba(18, 12, 10, 0.72)',
          borderColor: 'rgba(212, 166, 98, 0.55)',
          color: '#f8ecd6',
        }}
      >
        <X size={12} /> Exit Preview
      </button>
    </div>
  );
};
