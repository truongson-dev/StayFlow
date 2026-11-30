import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { isYearChoiceKey, moveYear } from '../lib/calendar-years';
import styles from './year-wheel.module.css';
import { nearestRow, YEAR_WHEEL_ROW, yearWheelRowLook, type YearWheelProps } from './year-wheel.types';
export type { YearWheelProps } from './year-wheel.types';

// How long the wheel must stand still before a scroll counts as stopped.
const SETTLE_MS = 140;
// A mouse press that moves less than this is still a click on a row.
const DRAG_SLOP = 4;

interface Drag {
  id: number;
  y: number;
  top: number;
  moved: boolean;
}

const Row = memo(function Row({
  id,
  year,
  distance,
  selected,
  onChoose,
}: {
  id: string;
  year: number;
  distance: number;
  selected: boolean;
  onChoose: (year: number) => void;
}) {
  const { scale, opacity } = yearWheelRowLook(distance);
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      className={selected ? `${styles.row} ${styles.selected}` : styles.row}
      style={{ opacity, transform: `scale(${scale})` }}
      onClick={() => onChoose(year)}
    >
      {year}
    </div>
  );
});

const behavior = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

/**
 * Year wheel for the web: a scroll container whose rows snap to its middle with CSS scroll-snap, so touch, the
 * mouse wheel and the browser's own momentum need no script. Mouse drag, a tap on a row and the keys (Up/Down,
 * PageUp/PageDown, Home/End, Enter/Space) are the only parts the browser does not give. The row in the band is the
 * value; it follows the scroll as it passes each year and the wheel scrolls to a value that changes from outside.
 * A tap on a row or Enter/Space chooses a year (`onChoose`); a drag is never a tap.
 */
export function YearWheel({
  years,
  value,
  onValueChange,
  onChoose,
  label,
  rows = 7,
  autoFocus = false,
}: YearWheelProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const index = Math.max(0, years.indexOf(value));
  const [active, setActive] = useState(index);
  // The row a scroll that the wheel itself started (key, tap, current year) is heading for: not the user's.
  const heading = useRef<number | null>(null);
  // The row the user scrolled to last, so the echo of it as `value` does not scroll the wheel back.
  const echoed = useRef<number | null>(null);
  const settle = useRef<number | undefined>(undefined);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const latest = useRef({ years, value, onValueChange, onChoose });
  latest.current = { years, value, onValueChange, onChoose };
  const range = { first: years[0] ?? value, last: years.at(-1) ?? value };

  useLayoutEffect(() => {
    if (root.current) root.current.scrollTop = index * YEAR_WHEEL_ROW;
  }, []);

  useEffect(() => {
    if (autoFocus) root.current?.focus({ preventScroll: true });
    return () => window.clearTimeout(settle.current);
  }, [autoFocus]);

  useEffect(() => {
    const node = root.current;
    if (!node || echoed.current === index || nearestRow(node.scrollTop, years.length) === index) return;
    heading.current = index;
    node.scrollTo({ top: index * YEAR_WHEEL_ROW, behavior: behavior() });
  }, [index, years.length]);

  const choose = useCallback((year: number) => latest.current.onChoose(year), []);
  const stop = () => {
    heading.current = null;
  };

  const onScroll = () => {
    const node = root.current;
    if (!node) return;
    const row = nearestRow(node.scrollTop, latest.current.years.length);
    setActive(row);
    if (heading.current !== null) {
      if (row === heading.current) heading.current = null;
    } else {
      const year = latest.current.years[row];
      if (year !== undefined && year !== latest.current.value) {
        echoed.current = row;
        latest.current.onValueChange(year);
      }
    }
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      heading.current = null;
      echoed.current = null;
    }, SETTLE_MS);
  };

  const endDrag = (event: { pointerId: number }) => {
    const node = root.current;
    const current = drag.current;
    if (!node || !current || current.id !== event.pointerId) return;
    drag.current = null;
    if (!current.moved) return;
    // Restoring mandatory snap may jump back to the old target before scrollTop is read.
    const top = nearestRow(node.scrollTop, years.length) * YEAR_WHEEL_ROW;
    node.style.scrollSnapType = '';
    node.scrollTo({ top, behavior: behavior() });
  };

  return (
    <div
      ref={root}
      role="listbox"
      aria-label={label}
      aria-orientation="vertical"
      aria-activedescendant={`${id}-${value}`}
      tabIndex={0}
      className={styles.wheel}
      style={
        {
          height: rows * YEAR_WHEEL_ROW,
          paddingBlock: ((rows - 1) / 2) * YEAR_WHEEL_ROW,
          '--row': `${YEAR_WHEEL_ROW}px`,
        } as CSSProperties
      }
      onScroll={onScroll}
      onWheel={stop}
      onTouchStart={stop}
      onKeyDown={(event) => {
        if (isYearChoiceKey(event.key)) {
          event.preventDefault();
          onChoose(value);
          return;
        }
        const next = moveYear(value, event.key, range);
        if (next === null) return;
        event.preventDefault();
        if (next !== value) onValueChange(next);
      }}
      onPointerDown={(event) => {
        stop();
        suppressClick.current = false;
        if (event.pointerType !== 'mouse' || event.button !== 0 || !root.current) return;
        drag.current = { id: event.pointerId, y: event.clientY, top: root.current.scrollTop, moved: false };
      }}
      onPointerMove={(event) => {
        const node = root.current;
        const current = drag.current;
        if (!node || !current || current.id !== event.pointerId) return;
        const dy = event.clientY - current.y;
        if (!current.moved) {
          if (Math.abs(dy) < DRAG_SLOP) return;
          current.moved = true;
          suppressClick.current = true;
          node.setPointerCapture(event.pointerId);
          // Mandatory snapping would pull the wheel back to a row under the pointer while it is dragged.
          node.style.scrollSnapType = 'none';
        }
        node.scrollTop = current.top - dy;
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onClickCapture={(event) => {
        if (!suppressClick.current) return;
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {years.map((year, row) => (
        <Row
          key={year}
          id={`${id}-${year}`}
          year={year}
          distance={Math.min(4, Math.abs(row - active))}
          selected={year === value}
          onChoose={choose}
        />
      ))}
    </div>
  );
}
