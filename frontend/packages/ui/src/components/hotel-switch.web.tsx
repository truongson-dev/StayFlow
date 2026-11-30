import type { ReactNode } from 'react';
import { Building2, ChevronDown } from '../icons';
import { CardActionsMenu } from './card-actions-menu.web';
import styles from './hotel-switch.module.css';

export interface HotelSwitchOption {
  id: string;
  name: string;
}

/**
 * Hotel context switcher for a desktop sidebar. With a single option it is a static label;
 * with several it opens a menu. Copy, selection and data loading stay with the caller.
 */
export function HotelSwitch({
  name,
  code,
  options,
  onSelect,
  menuLabel,
  switchLabel,
  staticLabel,
  footer,
}: {
  /** Displayed hotel name, already resolved by the caller (including any fallback). */
  name: string;
  code?: string | null;
  options: readonly HotelSwitchOption[];
  onSelect: (id: string) => void;
  /** Accessible name of the options menu. */
  menuLabel: string;
  /** Accessible name of the trigger when several hotels can be chosen. */
  switchLabel: string;
  /** Accessible name of the static label when only one hotel exists. */
  staticLabel?: string;
  /** Loading / error / empty messages rendered under the switcher. */
  footer?: ReactNode;
}) {
  const switchable = options.length > 1;
  const body = (
    <>
      <span className={styles.icon}>
        <Building2 size={18} />
      </span>
      <span className={styles.text}>
        <b>{name}</b>
        {code && <span>{code}</span>}
      </span>
      {switchable && <ChevronDown size={16} color="$muted" />}
    </>
  );
  return (
    <div className={styles.wrap}>
      {switchable ? (
        <CardActionsMenu
          label={menuLabel}
          width={240}
          options={options.map((option) => ({ label: option.name, onSelect: () => onSelect(option.id) }))}
          trigger={({ expanded, controls, onPress }) => (
            <button
              type="button"
              className={styles.switch}
              aria-label={switchLabel}
              aria-haspopup="menu"
              aria-expanded={expanded}
              aria-controls={controls}
              onClick={onPress}
            >
              {body}
            </button>
          )}
        />
      ) : (
        <div className={styles.switch} data-static="true" aria-label={staticLabel}>
          {body}
        </div>
      )}
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
}
