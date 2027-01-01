import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Player, WhisperPulse } from '../types/game';
import {
  DEFAULT_WHISPER_TRAIL_DISPLAY_MODE,
  normalizeWhisperTrailStyle,
  type WhisperTrailDisplayMode,
  type WhisperTrailStyle,
} from '../whisperTrail';

interface Props {
  pulses?: WhisperPulse[];
  players: Player[];
  podOrbitPct: number;
  style: WhisperTrailStyle;
  displayMode?: WhisperTrailDisplayMode;
}

interface ActiveFlight {
  id: string;
  fromSeatId: string;
  toSeatId: string;
  scale: number;
  style: WhisperTrailStyle;
}

const FLIGHT_DURATION_MS = 1450;

export const WhisperTrailOverlay: React.FC<Props> = ({
  pulses,
  players,
  podOrbitPct,
  style,
  displayMode = DEFAULT_WHISPER_TRAIL_DISPLAY_MODE,
}) => {
  const initializedRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Map<string, number>>(new Map());
  const [activeFlights, setActiveFlights] = useState<ActiveFlight[]>([]);

  useEffect(() => {
    const list = pulses || [];
    if (!initializedRef.current) {
      for (const p of list) {
        seenIdsRef.current.add(p.id);
      }
      initializedRef.current = true;
      return;
    }

    const fresh: ActiveFlight[] = [];
    for (const p of list) {
      if (seenIdsRef.current.has(p.id)) continue;
      seenIdsRef.current.add(p.id);
      const clampedScale = Math.max(0.8, Math.min(1.85, Number.isFinite(p.scale) ? p.scale : 1));
      fresh.push({
        id: p.id,
        fromSeatId: p.fromSeatId,
        toSeatId: p.toSeatId,
        scale: clampedScale,
        style: normalizeWhisperTrailStyle(p.style || style),
      });
    }

    if (fresh.length === 0) return;

    setActiveFlights((prev) => [...prev.slice(-10), ...fresh]);

    for (const f of fresh) {
      const timer = window.setTimeout(() => {
        timersRef.current.delete(f.id);
        setActiveFlights((prev) => prev.filter((item) => item.id !== f.id));
      }, FLIGHT_DURATION_MS + 120);
      timersRef.current.set(f.id, timer);
    }
  }, [pulses, style]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      timers.clear();
    };
  }, []);

  const seatIndexById = useMemo(() => {
    const map = new Map<string, number>();
    players.forEach((p, idx) => map.set(p.id, idx));
    return map;
  }, [players]);

  if (activeFlights.length === 0 || players.length < 2) {
    return null;
  }

  const count = players.length;

  return (
    <svg
      aria-hidden="true"
      data-testid="whisper-trail-overlay"
      data-whisper-style={displayMode === 'smoke' ? 'smoke_ribbon' : style}
      data-whisper-display-mode={displayMode}
      viewBox="0 0 100 100"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        overflow: 'visible',
        zIndex: 25,
      }}
    >
      <defs>
        <radialGradient id="wt-whisper-ember-grad">
          <stop offset="0%" stopColor="#fff7dc" stopOpacity="1" />
          <stop offset="40%" stopColor="#f3be58" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#d4802a" stopOpacity="0" />
        </radialGradient>
        <filter id="wt-whisper-soft-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="0.7" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="wt-whisper-smoke-blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="0.95" />
        </filter>
      </defs>

      {activeFlights.map((flight) => {
        const fromIdx = seatIndexById.get(flight.fromSeatId);
        const toIdx = seatIndexById.get(flight.toSeatId);
        if (fromIdx === undefined || toIdx === undefined || fromIdx === toIdx) return null;

        const a1 = (fromIdx / count) * Math.PI * 2 - Math.PI / 2;
        const a2 = (toIdx / count) * Math.PI * 2 - Math.PI / 2;
        let delta = a2 - a1;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;

        const x1 = 50 + Math.cos(a1) * podOrbitPct;
        const y1 = 50 + Math.sin(a1) * podOrbitPct;
        const x2 = 50 + Math.cos(a2) * podOrbitPct;
        const y2 = 50 + Math.sin(a2) * podOrbitPct;

        const midAngle = a1 + delta * 0.5;
        const bowRadius = podOrbitPct * 1.055;
        const cx = 50 + Math.cos(midAngle) * bowRadius;
        const cy = 50 + Math.sin(midAngle) * bowRadius;

        const pathId = `wt-wp-${flight.id}`;
        const d = `M ${x1.toFixed(2)} ${y1.toFixed(2)} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
        const s = flight.scale;
        const effectiveStyle: WhisperTrailStyle =
          displayMode === 'smoke' ? 'smoke_ribbon' : flight.style;

        if (effectiveStyle === 'ember') {
          const r = 1.65 * s;
          return (
            <g key={flight.id} data-testid="whisper-trail-flight" data-scale={s.toFixed(2)}>
              <path
                id={pathId}
                d={d}
                fill="none"
                stroke="#e8b95c"
                strokeWidth={0.55 * s}
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray="24 100"
                opacity="0"
                filter="url(#wt-whisper-soft-glow)"
              >
                <animate attributeName="stroke-dashoffset" from="24" to="-100" dur="1.3s" fill="freeze" />
                <animate attributeName="opacity" values="0;0.78;0.65;0" keyTimes="0;0.14;0.76;1" dur="1.3s" fill="freeze" />
              </path>
              <g opacity="0" filter="url(#wt-whisper-soft-glow)">
                <animateMotion dur="1.2s" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.25 0.1 0.25 1" fill="freeze">
                  <mpath href={`#${pathId}`} />
                </animateMotion>
                <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.86;1" dur="1.25s" fill="freeze" />
                <circle r={r * 1.65} fill="url(#wt-whisper-ember-grad)" />
                <circle r={r * 0.52} fill="#fff9e6" />
              </g>
              <circle cx={x2} cy={y2} r={0.6} fill="none" stroke="#f3be58" strokeWidth={0.35 * s} opacity="0">
                <animate attributeName="r" from={0.8} to={3.2 * s} begin="1.05s" dur="0.35s" fill="freeze" />
                <animate attributeName="opacity" values="0;0.85;0" begin="1.05s" dur="0.35s" fill="freeze" />
              </circle>
            </g>
          );
        }

        if (effectiveStyle === 'wax_note') {
          const w = 3.2 * s;
          const h = 2.2 * s;
          return (
            <g key={flight.id} data-testid="whisper-trail-flight" data-scale={s.toFixed(2)}>
              <path
                id={pathId}
                d={d}
                fill="none"
                stroke="#c49852"
                strokeWidth={0.35 * s}
                strokeDasharray="1.1 1.4"
                opacity="0"
              >
                <animate attributeName="opacity" values="0;0.5;0.4;0" keyTimes="0;0.15;0.75;1" dur="1.35s" fill="freeze" />
              </path>
              <g opacity="0">
                <animateMotion dur="1.25s" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.22 0.1 0.25 1" fill="freeze">
                  <mpath href={`#${pathId}`} />
                </animateMotion>
                <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.88;1" dur="1.3s" fill="freeze" />
                <rect
                  x={-w / 2}
                  y={-h / 2}
                  width={w}
                  height={h}
                  rx={0.28 * s}
                  fill="#e2d5b7"
                  stroke="#5a4129"
                  strokeWidth={0.22 * s}
                />
                <path
                  d={`M ${-w / 2} ${-h / 2} L 0 ${h * 0.08} L ${w / 2} ${-h / 2}`}
                  fill="none"
                  stroke="#7a5b3a"
                  strokeWidth={0.18 * s}
                />
                <circle cx={0} cy={h * 0.08} r={0.42 * s} fill="#992626" stroke="#5e1214" strokeWidth={0.12 * s} />
              </g>
            </g>
          );
        }

        if (effectiveStyle === 'smoke_ribbon') {
          return (
            <g key={flight.id} data-testid="whisper-trail-flight" data-scale={s.toFixed(2)}>
              <path
                d={d}
                fill="none"
                stroke="rgba(239, 229, 209, 0.55)"
                strokeWidth={2.2 * s}
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray="34 100"
                opacity="0"
                filter="url(#wt-whisper-smoke-blur)"
              >
                <animate attributeName="stroke-dashoffset" from="34" to="-100" dur="1.35s" fill="freeze" />
                <animate attributeName="opacity" values="0;0.75;0.55;0" keyTimes="0;0.18;0.72;1" dur="1.35s" fill="freeze" />
              </path>
              <path
                d={d}
                fill="none"
                stroke="rgba(246, 238, 220, 0.78)"
                strokeWidth={0.85 * s}
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray="24 100"
                opacity="0"
              >
                <animate attributeName="stroke-dashoffset" from="24" to="-100" dur="1.3s" fill="freeze" />
                <animate attributeName="opacity" values="0;0.85;0.55;0" keyTimes="0;0.16;0.74;1" dur="1.3s" fill="freeze" />
              </path>
            </g>
          );
        }

        if (effectiveStyle === 'ink_raven') {
          const birdScale = 0.24 * s;
          return (
            <g key={flight.id} data-testid="whisper-trail-flight" data-scale={s.toFixed(2)}>
              <path
                id={pathId}
                d={d}
                fill="none"
                stroke="#c49852"
                strokeWidth={0.28 * s}
                strokeDasharray="0.7 1.6"
                opacity="0"
              >
                <animate attributeName="opacity" values="0;0.45;0.35;0" keyTimes="0;0.15;0.78;1" dur="1.3s" fill="freeze" />
              </path>
              <g opacity="0">
                <animateMotion dur="1.22s" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.25 0.1 0.25 1" fill="freeze">
                  <mpath href={`#${pathId}`} />
                </animateMotion>
                <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.88;1" dur="1.26s" fill="freeze" />
                <g transform={`scale(${birdScale.toFixed(3)})`}>
                  <path
                    d="M 10 0 L 2 -2.5 L -7 -11 L -3 -1.5 L -10 0 L -3 1.5 L -7 11 L 2 2.5 Z"
                    fill="#1a1410"
                    stroke="#d4b06a"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  >
                    <animateTransform
                      attributeName="transform"
                      type="scale"
                      values="1 1; 1 0.45; 1 1; 1 0.45; 1 1"
                      dur="0.6s"
                      repeatCount="indefinite"
                    />
                  </path>
                </g>
              </g>
            </g>
          );
        }

        // 'brass_shimmer': minimalist luminous antique-brass arc pulse
        return (
          <g key={flight.id} data-testid="whisper-trail-flight" data-scale={s.toFixed(2)}>
            <path
              d={d}
              fill="none"
              stroke="#e8c680"
              strokeWidth={1.15 * s}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray="28 100"
              opacity="0"
              filter="url(#wt-whisper-soft-glow)"
            >
              <animate attributeName="stroke-dashoffset" from="28" to="-100" dur="1.25s" fill="freeze" />
              <animate attributeName="opacity" values="0;0.9;0.75;0" keyTimes="0;0.15;0.78;1" dur="1.25s" fill="freeze" />
            </path>
          </g>
        );
      })}
    </svg>
  );
};
