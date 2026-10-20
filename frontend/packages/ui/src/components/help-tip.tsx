import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useUiText } from '../i18n/use-ui-text';
import type { HelpContent } from './help-content';
import styles from './help-tip.module.css';

const GAP = 6;
const MARGIN = 8;
/** Moving from the icon onto the explanation crosses a gap; the explanation stays up through it. */
const CLOSE_DELAY = 120;
/** How far left of the icon's centre the explanation starts, so the icon sits near its start edge. */
const LEAD = 18;

/**
 * The small "?" beside a figure's name that explains the figure. Hover (mouse), keyboard focus, a press or a tap opens it;
 * Escape, a press elsewhere or leaving the icon closes it. A press keeps it open (touch has no hover) until the next
 * press, Escape or a press elsewhere. It is a real button with its own accessible name, never inside another control: a
 * card that is itself a button keeps this outside its press target (see `StatCard`). The explanation is a browser
 * top-layer popover, so no table or card clips it and it is placed from the icon's box.
 */
export function HelpTip({ subject, help }: { subject: string; help: HelpContent }) {
  const t = useUiText();
  const id = useId();
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const surface = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cancelClose = () => clearTimeout(timer.current);
  const show = () => {
    cancelClose();
    setOpen(true);
  };
  const hide = () => {
    cancelClose();
    pinned.current = false;
    setOpen(false);
  };
  const leave = () => {
    cancelClose();
    if (!pinned.current) timer.current = setTimeout(hide, CLOSE_DELAY);
  };
  useEffect(() => cancelClose, []);

  useLayoutEffect(() => {
    const node = surface.current;
    const anchor = button.current;
    if (!open || !node || !anchor) return;
    const place = () => {
      const box = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const height = viewport?.height ?? window.innerHeight;
      const width = viewport?.width ?? window.innerWidth;
      const own = node.getBoundingClientRect();
      const below = top + height - box.bottom - GAP - MARGIN >= own.height;
      Object.assign(node.style, {
        left: `${Math.max(MARGIN, Math.min(box.left + box.width / 2 - LEAD, width - own.width - MARGIN))}px`,
        top: `${Math.max(top + MARGIN, below ? box.bottom + GAP : box.top - GAP - own.height)}px`,
      });
    };
    if (!node.matches(':popover-open')) node.showPopover();
    place();
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (node.contains(target) || anchor.contains(target))) return;
      hide();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      hide();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className={styles.button}
        aria-label={t('Giải thích: {0}', subject)}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        data-open={open ? '' : undefined}
        onPointerEnter={(event) => event.pointerType === 'mouse' && show()}
        onPointerLeave={(event) => event.pointerType === 'mouse' && leave()}
        onFocus={(event) => event.currentTarget.matches(':focus-visible') && show()}
        onBlur={hide}
        onClick={() => {
          if (open && pinned.current) return hide();
          pinned.current = true;
          show();
        }}
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="12" cy="12" r="10" />
          <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 17h.01" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <span
          ref={surface}
          id={id}
          popover="manual"
          role="tooltip"
          className={styles.surface}
          onPointerEnter={show}
          onPointerLeave={leave}
        >
          <span className={styles.line}>{help.meaning}</span>
          {help.example && <span className={styles.line}>{help.example}</span>}
        </span>
      )}
    </>
  );
}
