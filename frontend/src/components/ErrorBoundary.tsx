import React from 'react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[FreeGrim] Uncaught render error:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: '1.5rem',
          background: 'var(--bg-obsidian, #15100d)',
          color: 'var(--text-primary, #efe5d1)',
        }}
      >
        <div
          className="card"
          style={{
            maxWidth: '460px',
            width: '100%',
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.9rem',
            textAlign: 'center',
          }}
        >
          <h1 className="display-title" style={{ margin: 0, fontSize: '1.35rem', color: '#f2e6cf' }}>
            Something Went Awry
          </h1>
          <p className="serif-body" style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            An unexpected error occurred while rendering this page. Reloading usually clears it up.
          </p>
          <div
            style={{
              padding: '0.55rem 0.75rem',
              borderRadius: '6px',
              background: 'rgba(16, 12, 10, 0.72)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.76rem',
              color: '#f2b8ad',
              fontFamily: 'monospace',
              wordBreak: 'break-word',
              textAlign: 'left',
            }}
          >
            {this.state.error.message || 'Unknown rendering error'}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload Page
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                window.location.href = '/';
              }}
            >
              Return Home
            </button>
          </div>
        </div>
      </div>
    );
  }
}
