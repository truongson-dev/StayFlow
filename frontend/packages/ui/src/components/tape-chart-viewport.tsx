import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { TapeChartViewportProps } from './tape-chart-viewport.types';
import styles from './tape-chart-viewport.module.css';

/** One two-axis scroller keeps the date header and room labels aligned. Flow spacers avoid absolute positioning. */
export function TapeChartViewport({
  label,
  height,
  roomWidth,
  timelineWidth,
  corner,
  header,
  rows,
  onScroll,
}: TapeChartViewportProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [window, setWindow] = useState({ top: 0, height: 600 });
  const [fittedHeight, setFittedHeight] = useState(360);
  const [focused, setFocused] = useState<string | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      if (!element.clientHeight) return;
      setWindow({ top: element.scrollTop, height: element.clientHeight });
      if (height === 'remaining')
        setFittedHeight(Math.max(320, globalThis.innerHeight - element.getBoundingClientRect().top - 48));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.parentElement?.parentElement) observer.observe(element.parentElement.parentElement);
    globalThis.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      globalThis.removeEventListener('resize', measure);
    };
  }, [height]);
  // Changing filters/group expansion can shorten the content and clamp the browser's scroll position.
  useEffect(() => {
    const element = ref.current;
    if (element?.clientHeight) setWindow({ top: element.scrollTop, height: element.clientHeight });
  }, [rows]);
  let offset = 0;
  let previousEnd = 0;
  const visible = rows.flatMap((row) => {
    const start = offset;
    offset += row.height;
    const near = offset >= window.top - 240 && start <= window.top + window.height + 240;
    if (rows.length > 40 && !near && row.id !== focused) return [];
    const gap = start - previousEnd;
    previousEnd = offset;
    return [{ row, gap }];
  });
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      tabIndex={0}
      className={styles.viewport}
      style={
        {
          height: height === 'remaining' ? `${fittedHeight}px` : height,
          '--tape-room-width': `${roomWidth}px`,
          '--tape-min-width': `${roomWidth + timelineWidth}px`,
        } as CSSProperties
      }
      onScroll={(event) => {
        setWindow({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight });
        onScroll();
      }}
      onFocusCapture={(event) =>
        setFocused((event.target as HTMLElement).closest<HTMLElement>('[data-tape-row]')?.dataset.tapeRow ?? null)
      }
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
      }}
    >
      <div className={styles.canvas}>
        <div className={styles.header}>
          <div className={styles.corner}>{corner}</div>
          <div className={styles.cells}>{header}</div>
        </div>
        {visible.map(({ row, gap }) => (
          <Fragment key={row.id}>
            {gap > 0 && <div aria-hidden="true" style={{ height: gap, flexShrink: 0 }} />}
            <div className={styles.row} data-tape-row={row.id} style={{ height: row.height }}>
              {row.heading ? (
                <div className={styles.group}>{row.label()}</div>
              ) : (
                <>
                  <div className={styles.room}>{row.label()}</div>
                  <div className={styles.cells}>{row.cells()}</div>
                </>
              )}
            </div>
          </Fragment>
        ))}
        {offset > previousEnd && <div aria-hidden="true" style={{ height: offset - previousEnd, flexShrink: 0 }} />}
      </div>
    </div>
  );
}
