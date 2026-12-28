import React, { useEffect, useState } from 'react';
import { Link2, Trash2, Upload, X } from 'lucide-react';
import { MAX_SCRIPT_BYTES, api } from '../api/client';
import type { Script, ScriptSummary } from '../types/game';

interface Props {
  open: boolean;
  currentScriptId: string;
  onClose: () => void;
  onSelectScript: (script: Script) => void;
}

export const ScriptLoaderModal: React.FC<Props> = ({
  open,
  currentScriptId,
  onClose,
  onSelectScript,
}) => {
  const [summaries, setSummaries] = useState<ScriptSummary[]>([]);
  const [scriptUrl, setScriptUrl] = useState('');
  const [pasteJson, setPasteJson] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const refreshScripts = () => {
    api
      .listScripts()
      .then((res) => setSummaries(res.scripts))
      .catch(() => {});
  };

  useEffect(() => {
    if (!open) return;
    setError('');
    setScriptUrl('');
    refreshScripts();
  }, [open]);

  if (!open) return null;

  const chooseSaved = async (id: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.getScript(id);
      onSelectScript(res.script);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load script');
    } finally {
      setLoading(false);
    }
  };

  const deleteSaved = async (id: string) => {
    setError('');
    try {
      await api.deleteScript(id);
      setSummaries((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete script');
    }
  };

  const loadFromUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = scriptUrl.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        setError('Script URL must use https://');
        return;
      }
    } catch {
      setError('Enter a valid https:// URL to a JSON script');
      return;
    }

    setLoading(true);
    try {
      const res = await api.loadScriptFromUrl(trimmed);
      if (res.saved) {
        refreshScripts();
      }
      onSelectScript(res.script);
      setScriptUrl('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load script from URL');
    } finally {
      setLoading(false);
    }
  };

  const uploadJsonText = async (raw: string) => {
    setError('');
    if (new Blob([raw]).size > MAX_SCRIPT_BYTES) {
      setError('Script exceeds maximum allowed size of 512 KB');
      return;
    }
    setLoading(true);
    try {
      const res = await api.uploadScript(raw);
      if (res.saved) {
        refreshScripts();
      }
      onSelectScript(res.script);
      setPasteJson('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid script JSON');
    } finally {
      setLoading(false);
    }
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_SCRIPT_BYTES) {
      setError('Script file exceeds maximum allowed size of 512 KB');
      return;
    }
    const text = await file.text();
    setPasteJson(text);
    await uploadJsonText(text);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <div>
            <h2 className="display-title" style={{ margin: 0, fontSize: '1.35rem' }}>
              Your Script Library
            </h2>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Load a saved script, fetch a JSON script from an HTTPS URL, or upload a .json file.
            </p>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {error && (
          <div style={{ color: '#f2b4ab', fontSize: '0.8rem', marginBottom: '0.65rem' }}>{error}</div>
        )}

        {summaries.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.7rem', marginBottom: '1.25rem' }}>
            {summaries.map((sc) => {
              const active = sc.id === currentScriptId;
              return (
                <div
                  key={sc.id}
                  style={{
                    position: 'relative',
                    borderRadius: '8px',
                    border: `1px solid ${active ? 'var(--border-brass)' : 'var(--border-subtle)'}`,
                    background: active ? 'var(--accent-brass-dim)' : 'var(--bg-elevated)',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <button
                    onClick={() => void chooseSaved(sc.id)}
                    disabled={loading}
                    style={{
                      textAlign: 'left',
                      padding: '0.85rem',
                      background: 'transparent',
                      border: 'none',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      width: '100%',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingRight: '1.4rem' }}>
                      {sc.difficulty ? (
                        <span className="badge" style={{ color: '#fff', background: `${sc.accentColor || '#7a3b2e'}cc` }}>
                          {sc.difficulty}
                        </span>
                      ) : (
                        <span />
                      )}
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{sc.roleCount} roles</span>
                    </div>
                    <div className="display-title" style={{ fontSize: '1rem', fontWeight: 700 }}>
                      {sc.name}
                    </div>
                    {sc.description && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.38 }}>
                        {sc.description}
                      </div>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteSaved(sc.id)}
                    title="Delete from your account"
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-muted)',
                      padding: '0.2rem',
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              padding: '0.85rem',
              borderRadius: '8px',
              background: 'rgba(16, 12, 10, 0.5)',
              border: '1px dashed var(--border-subtle)',
              fontSize: '0.8rem',
              color: 'var(--text-muted)',
              marginBottom: '1.1rem',
            }}
          >
            No scripts saved in your account yet. Load one from an HTTPS URL or upload a .json script below; when signed in, it stays saved to your account automatically.
          </div>
        )}

        <form
          onSubmit={(e) => void loadFromUrl(e)}
          style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem', marginBottom: '1rem' }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.45rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.92rem' }}>Load from HTTPS URL</h3>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>JSON only · max 512 KB</span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <input
              type="url"
              className="input"
              placeholder="https://example.com/script.json"
              value={scriptUrl}
              onChange={(e) => setScriptUrl(e.target.value)}
              disabled={loading}
              style={{ flex: 1, fontSize: '0.82rem' }}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!scriptUrl.trim() || loading}
              style={{ whiteSpace: 'nowrap' }}
            >
              <Link2 size={14} /> {loading ? 'Loading...' : 'Load URL'}
            </button>
          </div>
        </form>

        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.5rem' }}>
            <h3 style={{ margin: 0, fontSize: '0.92rem' }}>Upload Script JSON</h3>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>max 512 KB</span>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              border: '1px dashed var(--border-brass)',
              borderRadius: '8px',
              padding: '0.9rem',
              marginBottom: '0.7rem',
              background: 'var(--accent-brass-dim)',
              cursor: 'pointer',
              fontSize: '0.84rem',
            }}
          >
            <Upload size={16} color="#c49852" />
            <span>Choose a .json script file</span>
            <input
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          <textarea
            className="input"
            rows={4}
            placeholder='{"name": "My Script", "roles": [{"id": "...", "name": "...", "team": "citizen", "ability": "..."}]}'
            value={pasteJson}
            onChange={(e) => setPasteJson(e.target.value)}
            style={{ fontFamily: 'monospace', fontSize: '0.78rem', marginBottom: '0.65rem' }}
          />

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              className="btn btn-primary btn-sm"
              disabled={!pasteJson.trim() || loading}
              onClick={() => void uploadJsonText(pasteJson)}
            >
              Upload &amp; Load Script
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
