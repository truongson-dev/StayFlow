import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { followViewport, placeAnchoredMenu } from '../lib/anchored-menu';
import { ActivityIndicator } from './activity-indicator.web';
import { setControlRef } from './form-scope';
import styles from './desktop-combobox.module.css';
import popoverStyles from './select-popover.module.css';

export interface DesktopChoice {
  value: string;
  label: string;
  description?: string;
  /** Short fact at the end of the row. */
  trailing?: string;
}

/** A row under the matches that does something other than pick one. */
export interface DesktopComboboxAction {
  key: string;
  label: string;
  icon?: ReactNode;
  onPress: () => void;
}

/**
 * Search field with a list of matches in the browser top layer, anchored to the field; surrounding layout stays in
 * normal flow. The caller searches: it passes the `options` for `value` and a `notice` for a loading, empty or failed
 * search. The input keeps focus while the arrows walk the matches and the `actions` under them; nothing is active
 * until the desk moves there, so Enter never picks a row the desk did not reach. While the list is closed Enter belongs
 * to the surrounding form.
 */
export function DesktopCombobox({
  id,
  label,
  placeholder,
  value,
  onChange,
  options,
  onSelect,
  onFocus,
  notice,
  actions = [],
  leadingIcon,
  disabled = false,
  invalid = false,
  required = false,
  describedBy,
  ref,
}: {
  id?: string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly DesktopChoice[];
  onSelect: (value: string) => void;
  onFocus?: () => void;
  /** What the search has to say above the matches; `busy` adds a spinner. */
  notice?: { text: string; busy?: boolean };
  actions?: readonly DesktopComboboxAction[];
  leadingIcon?: ReactNode;
  disabled?: boolean;
  /** Field validation supplied by the caller; this component adds no business rules. */
  invalid?: boolean;
  required?: boolean;
  describedBy?: string;
  ref?: Ref<HTMLInputElement>;
}) {
  const anchor = useRef<HTMLLabelElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const listId = `${useId()}-listbox`;
  const [active, setActive] = useState(-1);
  const [dismissed, setDismissed] = useState(false);
  const presses = [...options.map((option) => () => onSelect(option.value)), ...actions.map((row) => row.onPress)];
  const count = presses.length;
  const open = !disabled && !dismissed && !!value.trim() && (count > 0 || !!notice);
  // New matches can be fewer than the row the desk was on; then nothing is active.
  const current = active < count ? active : -1;
  const activeId = open && current >= 0 ? `${listId}-${current}` : undefined;

  useEffect(() => {
    const menu = popup.current;
    if (!open || !menu) return;
    menu.showPopover();
    const dismiss = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!anchor.current?.contains(target) && !menu.contains(target)) setDismissed(true);
    };
    const stopFollowing = followViewport(() => placeAnchoredMenu(menu, anchor.current!));
    document.addEventListener('pointerdown', dismiss);
    return () => {
      stopFollowing();
      document.removeEventListener('pointerdown', dismiss);
      if (menu.isConnected && menu.matches(':popover-open')) menu.hidePopover();
    };
  }, [open]);

  // Matches arriving change the list's height, so the side it opens on is decided again.
  useEffect(() => {
    if (open) placeAnchoredMenu(popup.current!, anchor.current!);
  }, [open, count, notice?.text]);

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  const row = (index: number, key: string, className: string | undefined, children: ReactNode) => (
    <div
      key={key}
      id={`${listId}-${index}`}
      role="option"
      aria-selected={index === current}
      data-active={index === current || undefined}
      className={className}
      onMouseDown={(event) => event.preventDefault()}
      onPointerMove={() => setActive(index)}
      onClick={() => presses[index]?.()}
    >
      {children}
    </div>
  );

  return (
    <div className={styles.root}>
      <label
        ref={anchor}
        className={styles.control}
        data-invalid={invalid || undefined}
        data-disabled={disabled || undefined}
      >
        {leadingIcon && <span className={styles.leadingIcon}>{leadingIcon}</span>}
        <input
          ref={(node) => setControlRef(ref, node)}
          id={id}
          type="text"
          role="combobox"
          className={styles.input}
          aria-label={label}
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          aria-invalid={invalid || undefined}
          aria-required={required || undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          placeholder={placeholder}
          value={value}
          onFocus={() => {
            setDismissed(false);
            onFocus?.();
          }}
          onClick={() => setDismissed(false)}
          onChange={(event) => {
            setActive(-1);
            setDismissed(false);
            onChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (!open) {
              if (event.key === 'ArrowDown') setDismissed(false);
              return;
            }
            switch (event.key) {
              case 'ArrowDown':
                event.preventDefault();
                if (count) setActive((current + 1) % count);
                break;
              case 'ArrowUp':
                event.preventDefault();
                if (count) setActive(current <= 0 ? count - 1 : current - 1);
                break;
              case 'Enter':
                event.preventDefault();
                event.stopPropagation();
                if (current >= 0) presses[current]?.();
                break;
              case 'Escape':
                event.preventDefault();
                event.stopPropagation();
                setActive(-1);
                setDismissed(true);
                break;
              case 'Tab':
                setDismissed(true);
                break;
            }
          }}
        />
      </label>
      <div ref={popup} popover="manual" className={[popoverStyles.menu, styles.menu].join(' ')}>
        {open && notice && (
          <div role="status" className={styles.notice}>
            {notice.busy && <ActivityIndicator size={16} />}
            {notice.text}
          </div>
        )}
        <div id={listId} role="listbox" aria-label={label} className={styles.listbox}>
          {open && (
            <>
              <div role="presentation" className={popoverStyles.list}>
                {options.map((option, index) =>
                  row(
                    index,
                    option.value,
                    styles.row,
                    <>
                      <span className={styles.rowText}>
                        <span className={styles.rowLabel}>{option.label}</span>
                        {option.description && <span className={styles.rowDescription}>{option.description}</span>}
                      </span>
                      {option.trailing && <span className={styles.rowTrailing}>{option.trailing}</span>}
                    </>,
                  ),
                )}
              </div>
              {actions.length > 0 && (
                <div role="presentation" className={styles.actions}>
                  {actions.map((action, index) =>
                    row(
                      options.length + index,
                      action.key,
                      styles.action,
                      <>
                        {action.icon}
                        {action.label}
                      </>,
                    ),
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
