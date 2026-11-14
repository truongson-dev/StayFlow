import { useEffect, useRef, type ReactNode } from 'react';
import styles from './picker-popover.module.css';

const GAP = 6;
const MARGIN = 8;

type Anchor = { current: unknown };

function anchorBox(anchor: Anchor): DOMRect | null {
  const node = anchor.current as { getBoundingClientRect?: () => DOMRect } | null;
  return node?.getBoundingClientRect?.() ?? null;
}

/**
 * The surface a date picker opens in: on web a browser top-layer popover (`popover="manual"`) placed under its
 * trigger, or above it when there is more room there, so it never pushes the page or a drawer body and is never
 * clipped by a scrolling container. A press outside it or focus leaving it closes it; Escape goes back a step of
 * its content first (`onBack`) and closes only from the first one. Native opens a modal sheet
 * (`picker-popover.native.tsx`).
 */
export function PickerPopover({
  open,
  anchor,
  label,
  surfaceTone = 'default',
  onDismiss,
  onBack,
  children,
}: {
  open: boolean;
  /** The trigger; the popover lines up with its start edge. */
  anchor: Anchor;
  /** Accessible name of the dialog. */
  label: string;
  surfaceTone?: 'default' | 'white';
  /** Called on an outside press or when focus leaves both the popover and its trigger. */
  onDismiss: () => void;
  /**
   * Escape comes here first: a surface with steps of its own (a calendar's year wheel) goes back one and returns
   * `true`; `false`, or no handler, closes the popover.
   */
  onBack?: () => boolean;
  children: ReactNode;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  const back = useRef(onBack);
  back.current = onBack;

  useEffect(() => {
    const node = surface.current;
    if (!open || !node) return;
    const place = () => {
      const box = anchorBox(anchor);
      if (!box) return;
      const viewport = window.visualViewport;
      const height = viewport?.height ?? window.innerHeight;
      const top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth;
      const own = node.getBoundingClientRect();
      const below = top + height - box.bottom - GAP - MARGIN;
      const above = box.top - top - GAP - MARGIN;
      const downwards = below >= own.height || below >= above;
      Object.assign(node.style, {
        left: `${Math.max(MARGIN, Math.min(box.left, width - own.width - MARGIN))}px`,
        top: `${Math.max(top + MARGIN, downwards ? box.bottom + GAP : box.top - GAP - own.height)}px`,
        maxHeight: `${Math.max(240, downwards ? below : above)}px`,
      });
    };
    if (!node.matches(':popover-open')) node.showPopover();
    place();
    const inside = (target: EventTarget | null) => {
      const trigger = anchor.current as Node | null;
      return target instanceof Node && (node.contains(target) || Boolean(trigger?.contains?.(target)));
    };
    const onPointer = (event: PointerEvent) => {
      if (!inside(event.target)) dismiss.current();
    };
    const onFocus = (event: FocusEvent) => {
      if (event.relatedTarget && !inside(event.relatedTarget)) dismiss.current();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (back.current?.()) return;
      dismiss.current();
      (anchor.current as { focus?: () => void } | null)?.focus?.();
    };
    document.addEventListener('keydown', onEscape, true);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    observer?.observe(node);
    node.addEventListener('focusout', onFocus);
    window.visualViewport?.addEventListener('resize', place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onEscape, true);
      observer?.disconnect();
      node.removeEventListener('focusout', onFocus);
      window.visualViewport?.removeEventListener('resize', place);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', onPointer);
      if (node.isConnected && node.matches(':popover-open')) node.hidePopover();
    };
  }, [open, anchor]);

  if (!open) return null;
  return (
    <div
      ref={surface}
      popover="manual"
      role="dialog"
      aria-label={label}
      className={styles.surface}
      style={surfaceTone === 'white' ? { background: 'var(--surfaceWhiteThemed, #fff)' } : undefined}
    >
      {children}
    </div>
  );
}
