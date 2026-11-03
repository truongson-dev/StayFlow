import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { useI18n, type Lang } from '@/shared/landing-i18n';
import styles from './header-controls.module.css';

const LANG_NAME: Record<Lang, string> = { vi: 'Tiếng Việt', en: 'English', ko: '한국어' };
const MENU_GAP = 6;
const VIEWPORT_MARGIN = 8;

/** Menu popover owned by the widget: the browser handles light dismiss and Escape; this adds position and arrows. */
export function LanguageMenu() {
  const { lang, setLang, langs } = useI18n();
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);

  const place = (trigger: HTMLElement) => {
    const box = trigger.getBoundingClientRect();
    const style = menu.current?.style;
    if (!style) return;
    style.top = `${box.bottom + MENU_GAP}px`;
    style.right = `${Math.max(VIEWPORT_MARGIN, document.documentElement.clientWidth - box.right)}px`;
  };

  const items = () => Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []);

  // The menu is fixed to the viewport, so a resize would leave it away from its trigger.
  useEffect(() => {
    const popup = menu.current;
    if (!popup) return;
    const close = () => {
      if (popup.matches(':popover-open')) popup.hidePopover();
    };
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = items();
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = {
      ArrowDown: (at + 1) % buttons.length,
      ArrowUp: (at - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next]?.focus();
  };

  return (
    <>
      <button
        type="button"
        className={`${styles['header-control']} ${styles['language-trigger']}`}
        popoverTarget={menuId}
        onClick={(event) => place(event.currentTarget)}
        aria-haspopup="menu"
        aria-label={`Language: ${LANG_NAME[lang]}`}
      >
        <GlobeIcon />
        <span className={styles['language-code']}>{lang.toUpperCase()}</span>
        <ChevronIcon />
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        role="menu"
        className={styles['language-menu']}
        onKeyDown={onKeyDown}
        onToggle={(event) => {
          if (event.newState === 'open') (items().find((item) => item.lang === lang) ?? items()[0])?.focus();
        }}
      >
        {langs.map((value) => (
          <button
            key={value}
            type="button"
            role="menuitemradio"
            aria-checked={value === lang}
            lang={value}
            className={styles['language-option']}
            onClick={() => {
              setLang(value);
              menu.current?.hidePopover();
            }}
          >
            {LANG_NAME[value]}
            {value === lang && <CheckIcon />}
          </button>
        ))}
      </div>
    </>
  );
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg
      className={styles['language-chevron']}
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      className={styles['language-check']}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
