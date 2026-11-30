import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { useConsoleText } from '@/shared/i18n';
import { readPanelPreference, writePanelPreference } from '@/shared/platform';
import styles from './resizable-panels.module.css';

export function usePanelOpen(key: string, defaultOpen: boolean) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    const value = readPanelPreference(key);
    setOpen(value === null ? defaultOpen : value === 'true');
  }, [key, defaultOpen]);
  const update = (value: boolean) => {
    setOpen(value);
    writePanelPreference(key, String(value));
  };
  return [open, update] as const;
}

/** Both slots stay mounted while resizing or collapsing so drafts and scroll positions survive. */
export function ResizablePanels({
  children,
  enabled = true,
  showToggle = true,
  side = 'start',
  open,
  onOpenChange,
  storageKey,
  label,
  className,
  containerRef,
  mobileView,
  minMain = 420,
  minSide = 260,
}: {
  children: [ReactNode, ReactNode];
  enabled?: boolean;
  showToggle?: boolean;
  side?: 'start' | 'end';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storageKey: string;
  label: string;
  className?: string;
  containerRef?: RefObject<HTMLDivElement | null>;
  mobileView?: 'side' | 'main';
  minMain?: number;
  minSide?: number;
}) {
  const { t } = useConsoleText();
  const id = useId();
  const localRef = useRef<HTMLDivElement>(null);
  const root = containerRef ?? localRef;
  const [width, setWidth] = useState(300);
  const [available, setAvailable] = useState(0);
  const drag = useRef<{ x: number; width: number } | null>(null);
  useEffect(() => {
    const saved = Number(readPanelPreference(storageKey));
    if (Number.isFinite(saved) && saved >= minSide) setWidth(Math.min(saved, 480));
  }, [storageKey, minSide]);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setAvailable(node.clientWidth));
    setAvailable(node.clientWidth);
    observer.observe(node);
    return () => observer.disconnect();
  }, [root]);
  const max = Math.max(minSide, Math.min(480, available - minMain - 20));
  const renderedWidth = Math.max(minSide, Math.min(width, max));
  const narrow = available > 0 && available < minSide + minMain + 20;
  const showSide = mobileView ? mobileView === 'side' : open;
  const updateWidth = (value: number) => {
    const next = Math.max(minSide, Math.min(value, max));
    setWidth(next);
    writePanelPreference(storageKey, String(next));
  };
  const sideIndex = side === 'start' ? 0 : 1;
  return (
    <div
      ref={root}
      className={`${className ?? ''} ${styles.root}`}
      data-enabled={enabled}
      data-toggle={showToggle}
      data-side={side}
      data-open={open}
      data-narrow={narrow}
      data-mobile-side={showSide}
      style={{ '--panel-width': `${renderedWidth}px` } as CSSProperties}
    >
      <div id={sideIndex === 0 ? id : undefined} className={sideIndex === 0 ? styles.side : styles.main}>
        {children[0]}
      </div>
      <div className={styles.rail}>
        {showToggle && (
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={open}
            aria-controls={id}
            aria-label={open ? t('Thu gọn {0}', label) : t('Mở {0}', label)}
            title={open ? t('Thu gọn {0}', label) : t('Mở {0}', label)}
            onClick={() => onOpenChange(!open)}
          >
            {(side === 'start') === open ? '‹' : '›'}
          </button>
        )}
        {open && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={t('Độ rộng {0}', label)}
            aria-controls={id}
            aria-valuemin={minSide}
            aria-valuemax={max}
            aria-valuenow={renderedWidth}
            tabIndex={0}
            className={styles.handle}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              drag.current = { x: event.clientX, width: renderedWidth };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!drag.current) return;
              updateWidth(drag.current.width + (event.clientX - drag.current.x) * (side === 'start' ? 1 : -1));
            }}
            onPointerUp={(event) => {
              drag.current = null;
              event.currentTarget.releasePointerCapture(event.pointerId);
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onKeyDown={(event) => {
              const step = side === 'start' ? 20 : -20;
              const target =
                event.key === 'ArrowRight'
                  ? renderedWidth + step
                  : event.key === 'ArrowLeft'
                    ? renderedWidth - step
                    : event.key === 'Home'
                      ? minSide
                      : event.key === 'End'
                        ? max
                        : null;
              if (target === null) return;
              event.preventDefault();
              updateWidth(target);
            }}
          >
            ⋮
          </div>
        )}
      </div>
      <div id={sideIndex === 1 ? id : undefined} className={sideIndex === 1 ? styles.side : styles.main}>
        {children[1]}
      </div>
    </div>
  );
}
