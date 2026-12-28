import React from 'react';
import { X } from 'lucide-react';
import { AdminUsersPanel } from './AdminUsersPanel';

interface Props {
  open: boolean;
  currentUserId: string;
  onSelfNameChange?: (newName: string) => void;
  onClose: () => void;
}

export const AdminUsersModal: React.FC<Props> = ({ open, currentUserId, onSelfNameChange, onClose }) => {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        style={{ maxWidth: '820px', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <AdminUsersPanel
          variant="modal"
          currentUserId={currentUserId}
          onSelfNameChange={onSelfNameChange}
          headerActions={
            <button type="button" className="btn btn-sm" onClick={onClose}>
              <X size={16} />
            </button>
          }
        />
      </div>
    </div>
  );
};
