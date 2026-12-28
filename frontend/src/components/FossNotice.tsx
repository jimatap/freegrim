import React from 'react';
import { useAppConfig } from '../config/appConfig';

interface Props {
  compact?: boolean;
}

export const FossNotice: React.FC<Props> = ({ compact = false }) => {
  const { appName, baseProjectName, sourceUrl, copyrightHolder } = useAppConfig();
  const isCustomBrand =
    appName.trim().toLowerCase() !== baseProjectName.trim().toLowerCase();

  return (
    <div
      style={{
        textAlign: 'center',
        fontSize: compact ? '0.72rem' : '0.76rem',
        color: 'var(--text-muted)',
        lineHeight: 1.5,
      }}
    >
      <span>
        {isCustomBrand ? (
          <>
            {appName} is based on{' '}
            <a
              href={sourceUrl}
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--text-secondary)', textDecoration: 'underline' }}
            >
              {baseProjectName}
            </a>
            , which is Free and Open Source Software (free as in freedom) licensed under GNU AGPLv3.
          </>
        ) : (
          <>
            {baseProjectName} is Free and Open Source Software (free as in freedom) licensed under GNU AGPLv3.
          </>
        )}
      </span>{' '}
      <a
        href={sourceUrl}
        target="_blank"
        rel="noreferrer"
        style={{ color: '#c49852', textDecoration: 'none', fontWeight: 600 }}
      >
        Source Code
      </a>
      <span aria-hidden="true"> · </span>
      <span>&copy; 2026 {copyrightHolder}</span>
    </div>
  );
};
