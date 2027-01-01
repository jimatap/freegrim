import React, { useEffect, useRef } from 'react';
import { Bell, CloudRain, Flame, Moon, Volume2, VolumeX } from 'lucide-react';
import type { TableAmbienceController } from '../hooks/useTableAmbience';
import { SupporterBadge } from './SupporterBadge';

interface Props {
  open: boolean;
  hasPro: boolean;
  ambience: TableAmbienceController;
  onClose: () => void;
}

export const AmbiencePopover: React.FC<Props> = ({ open, hasPro, ambience, onClose }) => {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const { settings } = ambience;

  return (
    <div
      ref={panelRef}
      className="card"
      style={{
        position: 'absolute',
        top: 'calc(100% + 8px)',
        right: 0,
        width: '300px',
        padding: '0.9rem',
        zIndex: 80,
        display: 'flex',
        flexDirection: 'column',
        gap: '0.78rem',
        boxShadow: '0 16px 38px rgba(0, 0, 0, 0.72)',
        borderColor: 'var(--border-brass)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <div className="display-title" style={{ fontSize: '0.95rem', fontWeight: 700, color: '#f2e6cf' }}>
          Table Ambience
        </div>
        <Volume2 size={15} color="#c49852" />
      </div>

      {/* Clocktower Bell (Town Recall, available to all players) */}
      <div
        style={{
          padding: '0.62rem 0.7rem',
          borderRadius: '7px',
          background: 'rgba(16, 12, 10, 0.55)',
          border: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', fontWeight: 600 }}>
            <Bell size={14} color="#c49852" />
            <span>Clocktower Bell</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ fontSize: '0.68rem', padding: '0.16rem 0.42rem' }}
              disabled={!settings.bellEnabled}
              onClick={() => ambience.playClocktowerChime()}
              title="Preview the clocktower chime"
            >
              Test
            </button>
            <button
              type="button"
              className={`btn btn-sm ${settings.bellEnabled ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.68rem', padding: '0.16rem 0.48rem' }}
              onClick={() => ambience.setBellEnabled(!settings.bellEnabled)}
            >
              {settings.bellEnabled ? 'On' : 'Muted'}
            </button>
          </div>
        </div>
        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', lineHeight: 1.35 }}>
          Tolls when the Storyteller calls everyone back to Town Square.
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          disabled={!settings.bellEnabled}
          value={settings.bellVolume}
          onChange={(e) => ambience.setBellVolume(Number(e.target.value))}
          aria-label="Clocktower bell volume"
          style={{ width: '100%', accentColor: '#c49852' }}
        />

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.45rem',
            fontSize: '0.73rem',
            color: hasPro ? 'var(--text-secondary)' : 'var(--text-muted)',
            cursor: hasPro ? 'pointer' : 'default',
            paddingTop: '0.2rem',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <Moon size={12} color="#c49852" />
            Also chime at Dusk &amp; Dawn
            <SupporterBadge tier="inner_circle" locked={!hasPro} compact />
          </span>
          {hasPro ? (
            <input
              type="checkbox"
              role="switch"
              className="wt-toggle"
              checked={settings.phaseChimeEnabled}
              disabled={!settings.bellEnabled}
              onChange={(e) => ambience.setPhaseChimeEnabled(e.target.checked)}
            />
          ) : null}
        </label>
      </div>

      {/* Soundscapes (Inner Circle & Storyteller Perk) */}
      <div
        style={{
          padding: '0.62rem 0.7rem',
          borderRadius: '7px',
          background: 'rgba(16, 12, 10, 0.55)',
          border: `1px solid ${hasPro ? 'var(--border-subtle)' : 'var(--border-brass)'}`,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.6rem',
          opacity: hasPro ? 1 : 0.85,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
          <span style={{ fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)' }}>
            Ambient Soundscapes
          </span>
          <SupporterBadge tier="inner_circle" locked={!hasPro} />
        </div>

        {/* Hearth Fire */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', fontWeight: 600 }}>
              <Flame size={14} color="#d98a4a" />
              Hearth Fire
            </span>
            <button
              type="button"
              className={`btn btn-sm ${hasPro && settings.hearthEnabled ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.68rem', padding: '0.16rem 0.5rem' }}
              disabled={!hasPro}
              onClick={() => ambience.setHearthEnabled(!settings.hearthEnabled)}
            >
              {hasPro && settings.hearthEnabled ? 'Playing' : 'Off'}
            </button>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            disabled={!hasPro || !settings.hearthEnabled}
            value={settings.hearthVolume}
            onChange={(e) => ambience.setHearthVolume(Number(e.target.value))}
            aria-label="Hearth fire volume"
            style={{ width: '100%', accentColor: '#d98a4a' }}
          />
        </div>

        {/* Rain */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', fontWeight: 600 }}>
              <CloudRain size={14} color="#7ea8c7" />
              Evening Rain
            </span>
            <button
              type="button"
              className={`btn btn-sm ${hasPro && settings.rainEnabled ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.68rem', padding: '0.16rem 0.5rem' }}
              disabled={!hasPro}
              onClick={() => ambience.setRainEnabled(!settings.rainEnabled)}
            >
              {hasPro && settings.rainEnabled ? 'Playing' : 'Off'}
            </button>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            disabled={!hasPro || !settings.rainEnabled}
            value={settings.rainVolume}
            onChange={(e) => ambience.setRainVolume(Number(e.target.value))}
            aria-label="Rain volume"
            style={{ width: '100%', accentColor: '#7ea8c7' }}
          />
        </div>

        {!hasPro && (
          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', lineHeight: 1.38 }}>
            Hearth Fire, Evening Rain, and Dusk/Dawn chimes require a{' '}
            <strong>($4/mo) Patreon membership</strong>.
          </div>
        )}

        {ambience.autoplayBlocked && ambience.anyLoopActive && (
          <div style={{ fontSize: '0.7rem', color: '#e6cfa3', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <VolumeX size={12} /> Click anywhere on the table to resume audio.
          </div>
        )}

        {ambience.playbackError && (
          <div style={{ fontSize: '0.7rem', color: '#f2b8ad', lineHeight: 1.35 }}>
            {ambience.playbackError}
          </div>
        )}
      </div>
    </div>
  );
};
