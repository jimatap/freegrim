import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmConfig {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => void;
}

interface Props {
  config: ConfirmConfig | null;
  onClose: () => void;
}

export const ConfirmModal: React.FC<Props> = ({ config, onClose }) => {
  useEffect(() => {
    if (!config) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [config, onClose]);

  if (!config) return null;

  const isDanger = config.tone === 'danger';

  return (
    <div className="modal-backdrop" onClick={onClose} style={{ zIndex: 80 }}>
      <div
        className="modal-panel"
        style={{
          maxWidth: '430px',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
          borderColor: isDanger ? 'var(--border-wax)' : 'var(--border-brass)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.6rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertTriangle size={18} color={isDanger ? '#e06c64' : '#c49852'} />
            <h2 className="display-title" style={{ margin: 0, fontSize: '1.2rem', color: '#f2e6cf' }}>
              {config.title}
            </h2>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <p
          className="serif-body"
          style={{
            margin: 0,
            fontSize: '0.98rem',
            lineHeight: 1.5,
            color: 'var(--text-secondary)',
          }}
        >
          {config.message}
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.2rem' }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            {config.cancelLabel || 'Cancel'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${isDanger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => {
              const fn = config.onConfirm;
              onClose();
              fn();
            }}
          >
            {config.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
};
