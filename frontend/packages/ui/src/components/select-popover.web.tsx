import { FilterControlLabel } from './filter-controls';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useUiText } from '../i18n/use-ui-text';
import { Check, ChevronDown } from '../icons';
import styles from './select-popover.module.css';

import type { SelectFieldProps } from './select-field.types';
import { useControlDensity } from './control-density';
import { setControlRef } from './form-scope';
import { followViewport, placeAnchoredMenu } from '../lib/anchored-menu';
import { restoreFocus } from '../lib/focus-modality';

const TYPEAHEAD_PAUSE_MS = 600;
/** A list longer than this opens with a filter field at its top (R7-19: about 250 nationalities). */
export const SELECT_SEARCH_THRESHOLD = 12;

/** Lower case without diacritics, "đ" as "d", so "viet" finds "Việt Nam" and "duc" finds "Đức". */
export function foldSearchText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
}

export type SelectPopoverProps<Value extends string = string> = Omit<SelectFieldProps<Value>, 'options'> & {
  options: readonly { value: Value; label: string; shortLabel?: string; description?: string; disabled?: boolean }[];
  /** Larger touch targets and readable option details without changing existing compact callers. */
  size?: 'default' | 'comfortable';
  leadingIcon?: ReactNode;
  /** Field validation supplied by the caller; this component adds no business rules. */
  invalid?: boolean;
  required?: boolean;
  describedBy?: string;
  /**
   * Muted text in the trigger while `value` matches no option, such as "Chọn mục đích". It is never an option, so it
   * can neither be picked nor shown as ticked.
   */
  placeholder?: string;
  /** Filter field above the options; on by default for more than `SELECT_SEARCH_THRESHOLD` options. */
  searchable?: boolean;
};

/**
 * Shared select: a combobox trigger with a custom listbox rendered in the
 * browser top layer (`popover="manual"`), so it is never clipped by scrolling
 * drawer bodies. Mirrors the SelectField props API so callers keep the same value/options contract.
 * A long list opens with a filter field that matches labels without diacritics; a `placeholder` stands in the
 * trigger for "nothing chosen yet" without being an option.
 */
export function SelectPopover<Value extends string = string>({
  id,
  value,
  options,
  onValueChange,
  accessibilityLabel,
  disabled = false,
  className,
  appearance,
  leadingIcon,
  placeholder,
  searchable = options.length > SELECT_SEARCH_THRESHOLD,
  size = 'default',
  invalid = false,
  required = false,
  describedBy,
  ref,
}: SelectPopoverProps<Value>) {
  const t = useUiText();
  const density = useControlDensity();
  const rounded = appearance === 'rounded';
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);
  // Type-ahead (WAI-ARIA listbox): letters typed within a short pause jump to the next matching option.
  const typed = useRef({ text: '', at: 0 });
  const generatedId = useId();
  const listId = `${id ?? generatedId}-listbox`;
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  // The options the filter field leaves; without a query (or a filter field) every option.
  const shown = useMemo(() => {
    const folded = searchable ? foldSearchText(query) : '';
    if (!folded) return options;
    return options.filter((option) =>
      [option.label, option.shortLabel ?? ''].some((text) => foldSearchText(text).includes(folded)),
    );
  }, [options, query, searchable]);

  const close = (refocus = false) => {
    setOpen(false);
    if (refocus && trigger.current) restoreFocus(trigger.current);
  };

  const toggle = () => {
    if (disabled) return;
    if (open) {
      close();
      return;
    }
    setQuery('');
    setActive(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  };

  const choose = (option: SelectPopoverProps<Value>['options'][number]) => {
    if (option.disabled) return;
    onValueChange(option.value);
    close(true);
  };

  // Show / place the top-layer listbox while open; dismiss on outside pointerdown.
  useEffect(() => {
    const menu = popup.current;
    const anchor = trigger.current;
    if (!open || !menu || !anchor) return;
    const place = () => placeAnchoredMenu(menu, anchor, rounded ? { minWidth: 200, align: 'end' } : {});
    if (!menu.matches(':popover-open')) menu.showPopover();
    place();
    (search.current ?? list.current)?.focus();
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !menu.contains(target)) setOpen(false);
    };
    const stopFollowing = followViewport(place);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      stopFollowing();
      document.removeEventListener('pointerdown', onPointer);
      if (menu.isConnected && menu.matches(':popover-open')) menu.hidePopover();
    };
  }, [open, rounded]);

  useEffect(() => {
    if (!open) return;
    const row = list.current?.children[active] as HTMLElement | undefined;
    row?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) toggle();
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = shown.length - 1;
    // Letters, Space, Home and End edit the filter text; arrows, Enter and Escape still drive the list.
    const inSearch = event.target === search.current;
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        close(true);
        break;
      case 'ArrowDown':
        event.preventDefault();
        setActive((index) => Math.min(index + 1, last));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActive((index) => Math.max(index - 1, 0));
        break;
      case 'Home':
        if (inSearch) break;
        event.preventDefault();
        setActive(0);
        break;
      case 'End':
        if (inSearch) break;
        event.preventDefault();
        setActive(last);
        break;
      case 'Enter':
      case ' ': {
        if (inSearch && event.key === ' ') break;
        event.preventDefault();
        const option = shown[active];
        if (option) choose(option);
        break;
      }
      case 'Tab':
        close();
        break;
      default: {
        if (inSearch || event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) break;
        const now = Date.now();
        const text = (now - typed.current.at < TYPEAHEAD_PAUSE_MS ? typed.current.text : '') + event.key.toLowerCase();
        typed.current = { text, at: now };
        const from = text.length === 1 ? active + 1 : active;
        const order = [...shown.slice(from), ...shown.slice(0, from)];
        const match = order.find((option) => option.label.toLowerCase().startsWith(text));
        if (match) setActive(shown.indexOf(match));
        break;
      }
    }
  };

  return (
    <FilterControlLabel label={accessibilityLabel}>
      <div
        ref={root}
        data-density={density}
        className={[styles.root, rounded && styles.rounded, size === 'comfortable' && styles.comfortable, className]
          .filter(Boolean)
          .join(' ')}
      >
        <button
          ref={(node) => {
            trigger.current = node;
            setControlRef(ref, node);
          }}
          id={id}
          type="button"
          role="combobox"
          className={styles.trigger}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={accessibilityLabel}
          aria-invalid={invalid || undefined}
          aria-required={required || undefined}
          aria-describedby={describedBy}
          disabled={disabled}
          onClick={toggle}
          onKeyDown={onTriggerKeyDown}
        >
          {leadingIcon && <span className={styles.leadingIcon}>{leadingIcon}</span>}
          <span className={styles.label} data-placeholder={selected ? undefined : ''}>
            {selected ? (selected.shortLabel ?? selected.label) : (placeholder ?? '')}
          </span>
          <span className={styles.chevron}>
            <ChevronDown size={16} color="$muted" />
          </span>
        </button>
        <div ref={popup} popover="manual" className={styles.menu} onKeyDown={onListKeyDown}>
          {open && searchable && (
            <input
              ref={search}
              type="search"
              className={styles.search}
              value={query}
              placeholder={t('Gõ để tìm')}
              aria-label={t('Gõ để tìm')}
              aria-controls={listId}
              aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
            />
          )}
          <ul
            ref={list}
            id={listId}
            role="listbox"
            tabIndex={-1}
            className={styles.list}
            aria-label={accessibilityLabel}
            aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
          >
            {open &&
              shown.map((option, index) => {
                const isSelected = option.value === value;
                return (
                  <li
                    key={option.value}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled || undefined}
                    data-described={Boolean(option.description) || undefined}
                    data-active={index === active || undefined}
                    className={styles.option}
                    onPointerMove={() => setActive(index)}
                    onClick={() => choose(option)}
                  >
                    {option.shortLabel && <span className={styles.optionCode}>{option.shortLabel}</span>}
                    <span className={styles.optionText}>
                      <span className={styles.optionLabel}>{option.label}</span>
                      {option.description && <span className={styles.optionDescription}>{option.description}</span>}
                    </span>
                    {isSelected && (
                      <Check size={14} color={size === 'comfortable' ? '$actionTextThemed' : '$primary'} />
                    )}
                  </li>
                );
              })}
            {open && shown.length === 0 && (
              <li role="presentation" className={styles.empty}>
                {t('Không có kết quả phù hợp')}
              </li>
            )}
          </ul>
        </div>
      </div>
    </FilterControlLabel>
  );
}
