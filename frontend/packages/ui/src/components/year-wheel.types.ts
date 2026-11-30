export interface YearWheelProps {
  /** The years to scroll through, oldest first. */
  years: readonly number[];
  /** The year in the band. Changing it moves the wheel there. */
  value: number;
  /** A scroll, drag or key brought `year` into the band. */
  onValueChange: (year: number) => void;
  /** A tap on the row of `year`, or Enter/Space on the wheel (web), chose it; scrolling alone never does. */
  onChoose: (year: number) => void;
  /** Accessible name of the wheel. */
  label: string;
  /** Rows in view; the middle one is the band. Defaults to 7. */
  rows?: 5 | 7;
  /** Web: moves keyboard focus onto the wheel when it appears, so its keys work at once. */
  autoFocus?: boolean;
}

/** Height of one row; every row is a snap point, and the band is one row tall. */
export const YEAR_WHEEL_ROW = 34;

/** The row that sits in the band when the wheel is scrolled to `offset`. */
export function nearestRow(offset: number, count: number): number {
  return Math.min(Math.max(0, count - 1), Math.max(0, Math.round(offset / YEAR_WHEEL_ROW)));
}

/** Rows fade and shrink with their distance (in rows) from the band. */
export function yearWheelRowLook(distance: number): { scale: number; opacity: number } {
  if (distance === 0) return { scale: 1.2, opacity: 1 };
  if (distance === 1) return { scale: 0.92, opacity: 0.7 };
  if (distance === 2) return { scale: 0.78, opacity: 0.42 };
  return { scale: 0.66, opacity: 0.2 };
}
