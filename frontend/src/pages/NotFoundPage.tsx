import React from 'react';
import { ArrowLeft, Compass, Feather, Shield, Users } from 'lucide-react';
import { useAppConfig } from '../config/appConfig';

interface Props {
  pathname: string;
  onGoHome: () => void;
  onOpenJoin: () => void;
  onOpenScriptEditor: () => void;
}

export const NotFoundPage: React.FC<Props> = ({
  pathname,
  onGoHome,
  onOpenJoin,
  onOpenScriptEditor,
}) => {
  const { appName } = useAppConfig();

  return (
    <div style={{ maxWidth: '820px', margin: '0 auto', padding: '1.75rem 1.25rem 4rem' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '2.5rem',
          flexWrap: 'wrap',
        }}
      >
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onGoHome();
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            textDecoration: 'none',
            color: 'inherit',
          }}
        >
          <div
            className="wt-wax-seal"
            style={{
              width: 38,
              height: 38,
              borderRadius: '999px',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Shield size={18} strokeWidth={2.1} />
          </div>
          <div>
            <div className="display-title" style={{ fontSize: '1.2rem', fontWeight: 700, lineHeight: 1 }}>
              {appName}
              <span className="wt-beta-tag">Beta</span>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Social Deduction Grimoire
            </div>
          </div>
        </a>

        <button type="button" className="btn btn-sm" onClick={onGoHome}>
          <ArrowLeft size={14} /> Return Home
        </button>
      </header>

      <main
        className="card"
        style={{
          padding: '2.5rem 2rem',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div
          className="badge"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            color: '#e6cfa3',
            background: 'var(--accent-brass-dim)',
            borderColor: 'var(--border-brass)',
          }}
        >
          <Compass size={13} /> 404 - Page Not Found
        </div>

        <h1
          className="display-title"
          style={{
            margin: 0,
            fontSize: 'clamp(1.7rem, 4vw, 2.35rem)',
            lineHeight: 1.18,
            color: '#f4e8d2',
          }}
        >
          This Page Has Vanished Into the Fog.
        </h1>

        <p
          className="serif-body"
          style={{
            margin: 0,
            maxWidth: '520px',
            fontSize: '1.06rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.6,
          }}
        >
          The lantern cannot find a table, script, or scroll at this address in {appName}. The link may have expired or been mistyped.
        </p>

        {pathname && pathname !== '/' && (
          <code
            style={{
              padding: '0.3rem 0.7rem',
              borderRadius: '6px',
              background: 'rgba(10, 7, 5, 0.55)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)',
              fontSize: '0.82rem',
              maxWidth: '100%',
              overflowWrap: 'anywhere',
            }}
          >
            {pathname}
          </code>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: '0.65rem',
            flexWrap: 'wrap',
            marginTop: '0.75rem',
          }}
        >
          <a
            href="/"
            className="btn btn-primary"
            style={{ textDecoration: 'none' }}
            onClick={(e) => {
              e.preventDefault();
              onGoHome();
            }}
          >
            <ArrowLeft size={15} /> Back to {appName}
          </a>
          <a
            href="/join"
            className="btn"
            style={{ textDecoration: 'none' }}
            onClick={(e) => {
              e.preventDefault();
              onOpenJoin();
            }}
          >
            <Users size={15} /> Join or Host a Table
          </a>
          <a
            href="/editor"
            className="btn"
            style={{ textDecoration: 'none' }}
            onClick={(e) => {
              e.preventDefault();
              onOpenScriptEditor();
            }}
          >
            <Feather size={15} color="#c49852" /> Open Script Editor
          </a>
        </div>
      </main>
    </div>
  );
};
