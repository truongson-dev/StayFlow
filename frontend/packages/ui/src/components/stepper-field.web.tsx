import { useEffect, useId, useState } from 'react';
import { Minus, Plus } from '../icons';
import styles from './stepper-field.module.css';
import { useUiText } from '../i18n/use-ui-text';

/**
 * Small whole-number field with − / + buttons, for counts a person sets by
 * hand (guests per room, floor order). The caller owns the value; typing is
 * allowed, including clearing to replace a count. Values outside the range remain an editing draft until blur; the last valid count is restored.
 */
export function StepperField({
  label,
  hint,
  value,
  min,
  max = 999,
  step = 1,
  hideLabel = false,
  disabled,
  invalid,
  required,
  onChange,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** Compact rows supply their visible label; the input retains its accessible name. */
  hideLabel?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  onChange: (value: number) => void;
}) {
  const t = useUiText();
  const id = useId();
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const allowed = (next: number) =>
    Number.isInteger(next) && (min === undefined || next >= min) && next <= max && (next - (min ?? 0)) % step === 0;
  const changeBy = (delta: number) => {
    if (allowed(value + delta)) {
      const next = value + delta;
      setDraft(String(next));
      onChange(next);
    }
  };
  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={id} hidden={hideLabel}>
        {label}
        {required && <span className={styles.required}> *</span>}
      </label>
      <div className={styles.control} data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
        <button
          type="button"
          aria-label={t('Giảm {0}', label.toLowerCase())}
          disabled={disabled || !allowed(value - step)}
          onClick={() => changeBy(-step)}
        >
          <Minus size={16} />
        </button>
        <input
          id={id}
          aria-label={hideLabel ? label : undefined}
          inputMode="numeric"
          role="spinbutton"
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={draft}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          onBlur={() => setDraft(String(value))}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            changeBy(event.key === 'ArrowUp' ? step : -step);
          }}
          onChange={(event) => {
            const text = event.target.value;
            setDraft(text);
            if (text.trim() !== '' && allowed(Number(text))) onChange(Number(text));
          }}
        />
        <button
          type="button"
          aria-label={t('Tăng {0}', label.toLowerCase())}
          disabled={disabled || !allowed(value + step)}
          onClick={() => changeBy(step)}
        >
          <Plus size={16} />
        </button>
      </div>
      {hint && (
        <span id={`${id}-hint`} className={styles.hint}>
          {hint}
        </span>
      )}
    </div>
  );
}
