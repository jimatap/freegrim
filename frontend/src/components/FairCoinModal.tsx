import React, { useEffect, useState } from 'react';
import { Coins, Dices, FileText, Hand, RotateCw, Scissors, Sparkles, X } from 'lucide-react';
import { useTokenArtStyle } from '../tokenArt';
import type { TableLot } from '../types/game';

const PRESET_DICE = [4, 6, 8, 10, 12, 20] as const;
const RPS_OUTCOMES = ['Rock', 'Paper', 'Scissors'] as const;

/**
 * Play a brief synthesized coin-ring or dice-rattle sound via Web Audio API.
 */
export function playFairLotSound(kind: 'coin' | 'die' | 'rps'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (kind === 'coin') {
      // Bright brass coin flick followed by two shimmering metallic partials.
      const freqs = [1760, 2637, 3520];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.03);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.015, now + 0.42);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.03);
        gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.065 : 0.035, now + idx * 0.03 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.03);
        osc.stop(now + 0.6);
      });
    } else {
      // Short wooden/ivory dice rattle clicks.
      const offsets = [0, 0.07, 0.15, 0.24, 0.36];
      offsets.forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(420 + idx * 55, now + offset);
        osc.frequency.exponentialRampToValueAtTime(180, now + offset + 0.045);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.06 - idx * 0.008, now + offset + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.055);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.06);
      });
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore autoplay/audio errors
  }
}

interface PickerProps {
  open: boolean;
  onClose: () => void;
  onCast: (kind: 'coin' | 'die' | 'rps', sides: number, label: string) => void;
}

export const FairCoinPickerModal: React.FC<PickerProps> = ({ open, onClose, onCast }) => {
  const [kind, setKind] = useState<'coin' | 'die' | 'rps'>('coin');
  const [sides, setSides] = useState<number>(6);
  const [customSides, setCustomSides] = useState<string>('');
  const [label, setLabel] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const parsedCustom = Number(customSides);
  const effectiveSides =
    kind === 'coin'
      ? 2
      : kind === 'rps'
        ? 3
        : customSides.trim() !== '' && Number.isFinite(parsedCustom) && parsedCustom >= 2 && parsedCustom <= 100
          ? Math.floor(parsedCustom)
          : sides;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCast(kind, effectiveSides, label.trim());
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 88,
        background: 'rgba(10, 7, 5, 0.72)',
        backdropFilter: 'blur(3px)',
        display: 'grid',
        placeItems: 'center',
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <form
        className="card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        style={{
          width: '100%',
          maxWidth: '410px',
          padding: '1.05rem 1.15rem',
          borderColor: 'var(--border-brass)',
          background: 'linear-gradient(180deg, var(--card-bg-top), var(--card-bg-bottom))',
          boxShadow: '0 18px 46px rgba(0, 0, 0, 0.78)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          animation: 'modalPanelIn 180ms ease-out',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Coins size={17} style={{ color: '#e6cfa3' }} />
            <h3
              className="display-title"
              style={{ margin: 0, fontSize: '0.96rem', letterSpacing: '0.07em', textTransform: 'uppercase', color: '#f3dfba' }}
            >
              Fair Coin · Cast Lots
            </h3>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <p className="serif-body" style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.38 }}>
          The server rolls using cryptographic randomness and reveals the result live to everyone at the table.
        </p>

        {/* Mode toggle */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem' }}>
          <button
            type="button"
            className={`btn ${kind === 'coin' ? 'btn-primary' : ''}`}
            style={{ justifyContent: 'center', gap: '0.32rem', fontSize: '0.78rem', padding: '0.45rem 0.4rem' }}
            onClick={() => setKind('coin')}
          >
            <Coins size={14} /> Coin Flip
          </button>
          <button
            type="button"
            className={`btn ${kind === 'die' ? 'btn-primary' : ''}`}
            style={{ justifyContent: 'center', gap: '0.32rem', fontSize: '0.78rem', padding: '0.45rem 0.4rem' }}
            onClick={() => setKind('die')}
          >
            <Dices size={14} /> Die Roll
          </button>
          <button
            type="button"
            data-testid="fair-coin-mode-rps"
            className={`btn ${kind === 'rps' ? 'btn-primary' : ''}`}
            style={{ justifyContent: 'center', gap: '0.32rem', fontSize: '0.78rem', padding: '0.45rem 0.4rem' }}
            onClick={() => setKind('rps')}
          >
            <Scissors size={14} /> R-P-S
          </button>
        </div>

        {/* Die size selector */}
        {kind === 'die' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            <div style={{ fontSize: '0.72rem', color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}>
              Choose Die
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '0.32rem' }}>
              {PRESET_DICE.map((d) => {
                const active = customSides.trim() === '' && sides === d;
                return (
                  <button
                    key={d}
                    type="button"
                    className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                    style={{ justifyContent: 'center', fontWeight: 700 }}
                    onClick={() => {
                      setSides(d);
                      setCustomSides('');
                    }}
                  >
                    d{d}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <label
                htmlFor="fair-coin-custom-sides"
                style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}
              >
                Or custom (2 to 100):
              </label>
              <input
                id="fair-coin-custom-sides"
                type="number"
                min={2}
                max={100}
                className="input"
                style={{ width: '90px', fontSize: '0.78rem', padding: '0.28rem 0.45rem' }}
                placeholder="e.g. 15"
                value={customSides}
                onChange={(e) => setCustomSides(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Optional reason */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <label
            htmlFor="fair-coin-reason"
            style={{ fontSize: '0.72rem', color: '#e6cfa3', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700 }}
          >
            Reason (optional, shown to everyone)
          </label>
          <input
            id="fair-coin-reason"
            type="text"
            className="input"
            maxLength={60}
            placeholder={
              kind === 'coin'
                ? 'e.g. Tiebreak: Heads = Alice, Tails = Bob'
                : kind === 'rps'
                ? 'e.g. Rock-Paper-Scissors tiebreak'
                : 'e.g. Random seat or rule tiebreak'
            }
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.45rem', marginTop: '0.15rem' }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" style={{ gap: '0.4rem' }}>
            {kind === 'coin' ? <Coins size={15} /> : kind === 'rps' ? <Scissors size={15} /> : <Dices size={15} />}
            {kind === 'coin'
              ? 'Flip Coin for All'
              : kind === 'rps'
              ? 'Throw R-P-S for All'
              : `Roll d${effectiveSides} for All`}
          </button>
        </div>
      </form>
    </div>
  );
};

interface OverlayProps {
  lot: TableLot | null;
  isStoryteller: boolean;
  onClose: () => void;
  onRecast: (kind: 'coin' | 'die' | 'rps', sides: number, label: string) => void;
  onOpenPicker: () => void;
  onClearForTable: () => void;
}

export const FairCoinOverlay: React.FC<OverlayProps> = ({
  lot,
  isStoryteller,
  onClose,
  onRecast,
  onOpenPicker,
  onClearForTable,
}) => {
  const tokenArtStyle = useTokenArtStyle();
  const [rolling, setRolling] = useState(false);
  const [previewNumber, setPreviewNumber] = useState<number>(1);

  useEffect(() => {
    if (!lot) return;
    setRolling(true);
    const maxSides = lot.kind === 'die' ? Math.max(2, lot.sides || 6) : lot.kind === 'rps' ? 3 : 2;
    let tick: number | undefined;
    if (lot.kind === 'die' || lot.kind === 'rps') {
      tick = window.setInterval(() => {
        setPreviewNumber(Math.floor(Math.random() * maxSides) + 1);
      }, 70);
    }
    const done = window.setTimeout(() => {
      if (tick !== undefined) window.clearInterval(tick);
      setRolling(false);
    }, 850);
    return () => {
      if (tick !== undefined) window.clearInterval(tick);
      window.clearTimeout(done);
    };
  }, [lot?.id, lot?.kind, lot?.sides]);

  useEffect(() => {
    if (!lot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lot, onClose]);

  if (!lot) return null;

  const isCoin = lot.kind === 'coin';
  const isRps = lot.kind === 'rps';
  const isHeads = isCoin && lot.result === 1;
  const sides = lot.sides || (isCoin ? 2 : isRps ? 3 : 6);
  const displayRpsOutcome = rolling
    ? RPS_OUTCOMES[(previewNumber - 1) % 3]
    : lot.outcome || RPS_OUTCOMES[Math.max(0, Math.min(2, (lot.result || 1) - 1))];

  return (
    <div
      role="dialog"
      aria-label="Fair Coin result"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 82,
        background: 'rgba(10, 7, 5, 0.56)',
        backdropFilter: 'blur(2px)',
        display: 'grid',
        placeItems: 'center',
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '340px',
          padding: '1.15rem 1.25rem 1rem',
          borderColor: 'var(--border-brass)',
          background: 'linear-gradient(180deg, rgba(46, 33, 23, 0.98), rgba(24, 17, 12, 0.98))',
          boxShadow: '0 22px 54px rgba(0, 0, 0, 0.82), inset 0 1px 0 rgba(242, 214, 152, 0.22)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '0.7rem',
          textAlign: 'center',
          animation: 'modalPanelIn 180ms ease-out',
        }}
      >
        <div
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.4rem',
          }}
        >
          <span
            className="display-title"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: '#e6cfa3',
            }}
          >
            <Sparkles size={13} />
            Fair Coin · {isCoin ? 'Coin Flip' : isRps ? 'Rock-Paper-Scissors' : `d${sides} Roll`}
          </span>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={13} />
          </button>
        </div>

        {lot.label && (
          <div
            className="serif-body"
            style={{
              fontSize: '0.94rem',
              color: '#f5e6c8',
              fontStyle: 'italic',
              lineHeight: 1.3,
              padding: '0.2rem 0.55rem',
              borderRadius: '6px',
              background: 'rgba(196, 152, 82, 0.12)',
              border: '1px solid rgba(196, 152, 82, 0.28)',
              maxWidth: '100%',
              wordBreak: 'break-word',
            }}
          >
            &ldquo;{lot.label}&rdquo;
          </div>
        )}

        {/* Animated Coin or Die */}
        <div
          style={{
            width: '118px',
            height: '118px',
            display: 'grid',
            placeItems: 'center',
            margin: '0.25rem 0',
          }}
        >
          {isCoin ? (
            <div
              key={lot.id}
              style={{
                width: '106px',
                height: '106px',
                borderRadius: '999px',
                background: rolling
                  ? 'radial-gradient(circle at 32% 28%, #f7e1a8 0%, #c89542 58%, #6d4a1b 100%)'
                  : isHeads
                    ? 'radial-gradient(circle at 32% 28%, #fae5af 0%, #cf9a42 55%, #734d1c 100%)'
                    : 'radial-gradient(circle at 32% 28%, #e4e7ee 0%, #99a3b4 55%, #475061 100%)',
                border: rolling
                  ? '3px solid #f5d896'
                  : isHeads
                    ? '3px solid #f7dc9b'
                    : '3px solid #d5dce8',
                boxShadow:
                  'inset 0 2px 6px rgba(255, 248, 224, 0.55), inset 0 -4px 10px rgba(0, 0, 0, 0.45), 0 10px 24px rgba(0, 0, 0, 0.55)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.15rem',
                animation: rolling
                  ? 'fairCoinFlip 850ms cubic-bezier(0.25, 0.75, 0.35, 1) forwards'
                  : 'fairLotSettle 360ms ease-out forwards',
              }}
            >
              {rolling ? (
                <Coins size={38} style={{ color: '#2b1b0a' }} />
              ) : tokenArtStyle === 'painted' ? (
                <img
                  src={isHeads ? '/images/tokens/painted/coin_heads.webp' : '/images/tokens/painted/coin_tails.webp'}
                  alt={isHeads ? 'Heads tavern coin' : 'Tails tavern coin'}
                  draggable={false}
                  style={{
                    width: '96px',
                    height: '96px',
                    objectFit: 'contain',
                    display: 'block',
                    filter: 'drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35))',
                  }}
                />
              ) : tokenArtStyle === 'woodcut' ? (
                <img
                  src={isHeads ? '/images/tokens/woodcut/coin_heads.webp' : '/images/tokens/woodcut/coin_tails.webp'}
                  alt={isHeads ? 'Heads tavern coin' : 'Tails tavern coin'}
                  draggable={false}
                  style={{
                    width: '94px',
                    height: '94px',
                    objectFit: 'contain',
                    display: 'block',
                    mixBlendMode: 'multiply',
                    opacity: 0.9,
                  }}
                />
              ) : isHeads ? (
                <>
                  <svg width="38" height="38" viewBox="0 0 36 36" fill="none" aria-hidden="true">
                    <circle cx="18" cy="18" r="7.5" fill="#3a230b" />
                    <g stroke="#3a230b" strokeWidth="2.2" strokeLinecap="round">
                      <line x1="18" y1="3" x2="18" y2="7.5" />
                      <line x1="18" y1="28.5" x2="18" y2="33" />
                      <line x1="3" y1="18" x2="7.5" y2="18" />
                      <line x1="28.5" y1="18" x2="33" y2="18" />
                      <line x1="7.4" y1="7.4" x2="10.6" y2="10.6" />
                      <line x1="25.4" y1="25.4" x2="28.6" y2="28.6" />
                      <line x1="28.6" y1="7.4" x2="25.4" y2="10.6" />
                      <line x1="10.6" y1="25.4" x2="7.4" y2="28.6" />
                    </g>
                  </svg>
                  <span
                    className="display-title"
                    style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.12em', color: '#2d1a07' }}
                  >
                    HEADS
                  </span>
                </>
              ) : isRps ? (
            <div
              key={lot.id}
              data-testid="fair-coin-rps-medallion"
              style={{
                width: '106px',
                height: '106px',
                borderRadius: '999px',
                background: 'radial-gradient(circle at 32% 28%, #f5e6c5 0%, #c89b56 58%, #6d4a1b 100%)',
                border: '3px solid #f7dc9b',
                boxShadow:
                  'inset 0 2px 6px rgba(255, 248, 224, 0.55), inset 0 -4px 10px rgba(0, 0, 0, 0.45), 0 10px 24px rgba(0, 0, 0, 0.55)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.2rem',
                animation: rolling
                  ? 'fairDieTumble 850ms cubic-bezier(0.25, 0.75, 0.35, 1) forwards'
                  : 'fairLotSettle 360ms ease-out forwards',
                color: '#2b1b0a',
              }}
            >
              {displayRpsOutcome === 'Rock' ? (
                <Hand size={36} strokeWidth={2.3} />
              ) : displayRpsOutcome === 'Paper' ? (
                <FileText size={36} strokeWidth={2.3} />
              ) : (
                <Scissors size={36} strokeWidth={2.3} />
              )}
              <span
                className="display-title"
                style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase' }}
              >
                {displayRpsOutcome}
              </span>
            </div>
          ) : (
                <>
                  <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
                    <path
                      d="M23.5 6.5C16.8 7.1 11.5 12.7 11.5 19.5C11.5 26.1 16.4 31.5 22.8 32.3C14.7 32.6 8 26.1 8 18C8 10.6 13.7 4.5 21 4C21.9 4 22.8 4.2 23.5 4.5V6.5Z"
                      fill="#1f2530"
                    />
                    <circle cx="25" cy="12" r="2" fill="#1f2530" />
                  </svg>
                  <span
                    className="display-title"
                    style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.12em', color: '#1b202b' }}
                  >
                    TAILS
                  </span>
                </>
              )}
            </div>
          ) : isRps ? (
            <div
              key={lot.id}
              data-testid="fair-coin-rps-medallion"
              style={{
                width: '106px',
                height: '106px',
                borderRadius: '999px',
                background: 'radial-gradient(circle at 32% 28%, #f5e6c5 0%, #c89b56 58%, #6d4a1b 100%)',
                border: '3px solid #f7dc9b',
                boxShadow:
                  'inset 0 2px 6px rgba(255, 248, 224, 0.55), inset 0 -4px 10px rgba(0, 0, 0, 0.45), 0 10px 24px rgba(0, 0, 0, 0.55)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.2rem',
                animation: rolling
                  ? 'fairDieTumble 850ms cubic-bezier(0.25, 0.75, 0.35, 1) forwards'
                  : 'fairLotSettle 360ms ease-out forwards',
                color: '#2b1b0a',
              }}
            >
              {displayRpsOutcome === 'Rock' ? (
                <Hand size={36} strokeWidth={2.3} />
              ) : displayRpsOutcome === 'Paper' ? (
                <FileText size={36} strokeWidth={2.3} />
              ) : (
                <Scissors size={36} strokeWidth={2.3} />
              )}
              <span
                className="display-title"
                style={{ fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.1em', textTransform: 'uppercase' }}
              >
                {displayRpsOutcome}
              </span>
            </div>
          ) : (
            <div
              key={lot.id}
              style={{
                width: '100px',
                height: '100px',
                borderRadius: '18px',
                background: 'linear-gradient(155deg, #f3e4c3 0%, #d4b682 58%, #8f6c39 100%)',
                border: '3px solid #f7dfaa',
                boxShadow:
                  'inset 0 2px 6px rgba(255, 250, 234, 0.65), inset 0 -5px 10px rgba(45, 28, 12, 0.45), 0 10px 24px rgba(0, 0, 0, 0.55)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                animation: rolling
                  ? 'fairDieTumble 850ms cubic-bezier(0.25, 0.75, 0.35, 1) forwards'
                  : 'fairLotSettle 360ms ease-out forwards',
              }}
            >
              <span
                className="display-title"
                style={{
                  fontSize: '2.35rem',
                  fontWeight: 800,
                  lineHeight: 1,
                  color: '#261709',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {rolling ? previewNumber : lot.outcome}
              </span>
              <span
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: '#4e3315',
                  marginTop: '0.15rem',
                }}
              >
                d{sides}
              </span>
            </div>
          )}
        </div>

        {/* Result headline */}
        <div
          className="display-title"
          style={{
            fontSize: '1.35rem',
            fontWeight: 700,
            letterSpacing: '0.07em',
            textTransform: 'uppercase',
            color: rolling ? 'var(--text-muted)' : '#f8e6be',
            minHeight: '1.7rem',
          }}
        >
          {rolling
            ? isCoin
              ? 'Flipping...'
              : isRps
              ? 'Throwing...'
              : 'Rolling...'
            : isCoin || isRps
            ? lot.outcome
            : `Rolled ${lot.outcome}`}
        </div>

        <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
          Cast by <strong style={{ color: '#e6cfa3' }}>{lot.rollerName}</strong> · Visible to all
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.4rem',
            flexWrap: 'wrap',
            marginTop: '0.2rem',
            width: '100%',
            paddingTop: '0.55rem',
            borderTop: '1px solid rgba(196, 152, 82, 0.22)',
          }}
        >
          {isStoryteller && (
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={rolling}
                style={{ gap: '0.3rem' }}
                onClick={() => onRecast(lot.kind, sides, lot.label || '')}
              >
                <RotateCw size={12} /> {isCoin ? 'Flip Again' : isRps ? 'Throw Again' : `Roll d${sides} Again`}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onOpenPicker();
                }}
              >
                Change...
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: '#f2b4ab' }}
                onClick={() => {
                  onClearForTable();
                  onClose();
                }}
              >
                Clear
              </button>
            </>
          )}
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
