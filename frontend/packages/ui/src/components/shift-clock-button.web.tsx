import type { CSSProperties } from 'react';
import { Clock } from '../icons';
import styles from './shift-clock-button.module.css';

/** Presentation only. The caller owns the clock, duty state and dialog. */
export function ShiftClockButton({
  active,
  offDuty,
  remind,
  progress,
  countdown,
  label,
  status,
  open,
  disabled,
  onPress,
}: {
  active: boolean;
  offDuty: boolean;
  remind: boolean;
  progress: number;
  countdown: string;
  label: string;
  status: string;
  open: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.trigger}
      aria-label={label}
      title={`${label} · ${status}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      disabled={disabled}
      onClick={onPress}
    >
      <span
        className={styles.ring}
        data-active={active}
        data-off-duty={offDuty}
        data-remind={offDuty && remind && !open && !disabled}
        aria-hidden="true"
        style={{ '--shift-progress': `${Math.min(1, Math.max(0, progress)) * 100}%` } as CSSProperties}
      >
        <span className={styles.face}>
          {active ? (
            <span className={styles.compactCountdown}>{countdown}</span>
          ) : (
            <Clock
              size={offDuty ? 20 : 17}
              strokeWidth={offDuty ? 2 : 1.5}
              color={offDuty ? '$primaryForeground' : '$muted'}
            />
          )}
        </span>
      </span>
    </button>
  );
}
