import React from 'react';
import { Minus, Plus } from 'lucide-react';

interface NumberStepperProps {
  value: number | '';
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  compact?: boolean;
  title?: string;
  ariaLabel?: string;
  style?: React.CSSProperties;
}

export const NumberStepper: React.FC<NumberStepperProps> = ({
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  disabled = false,
  compact = false,
  title,
  ariaLabel,
  style,
}) => {
  const numericVal = typeof value === 'number' && !Number.isNaN(value) ? value : min;
  const clamp = (n: number) => Math.max(min, Math.min(max, n));

  const decrement = () => {
    if (disabled) return;
    onChange(clamp(numericVal - step));
  };

  const increment = () => {
    if (disabled) return;
    onChange(clamp(numericVal + step));
  };

  return (
    <div
      className={`wt-stepper ${compact ? 'is-compact' : ''} ${disabled ? 'is-disabled' : ''}`}
      title={title}
      style={style}
    >
      <button
        type="button"
        className="wt-stepper-btn"
        onClick={decrement}
        disabled={disabled || numericVal <= min}
        aria-label={ariaLabel ? `Decrease ${ariaLabel}` : 'Decrease'}
        tabIndex={-1}
      >
        <Minus size={compact ? 11 : 13} />
      </button>
      <input
        type="number"
        className="wt-stepper-input"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          onChange(clamp(Number.isNaN(parsed) ? min : parsed));
        }}
      />
      <button
        type="button"
        className="wt-stepper-btn"
        onClick={increment}
        disabled={disabled || numericVal >= max}
        aria-label={ariaLabel ? `Increase ${ariaLabel}` : 'Increase'}
        tabIndex={-1}
      >
        <Plus size={compact ? 11 : 13} />
      </button>
    </div>
  );
};
