/** Chart geometry without React, shared by the web and native renderers. */

export interface DonutArc {
  key: string;
  /** Stroke length along the circumference. */
  length: number;
  /** Length already drawn by earlier arcs; the arc starts there. */
  offset: number;
  /** Draw-in timing: arcs sweep one after another within `sweep` milliseconds. */
  delay: number;
  duration: number;
}

/** Arcs for the positive values, in order, filling `circumference` proportionally. */
export function donutArcs(
  values: readonly { key: string; value: number }[],
  circumference: number,
  sweep = 800,
): DonutArc[] {
  const shown = values.filter((item) => item.value > 0);
  const sum = shown.reduce((total, item) => total + item.value, 0);
  if (sum <= 0) return [];
  let offset = 0;
  return shown.map((item) => {
    const length = (item.value / sum) * circumference;
    const arc = {
      key: item.key,
      length,
      offset,
      delay: (offset / circumference) * sweep,
      duration: Math.max(120, (length / circumference) * sweep),
    };
    offset += length;
    return arc;
  });
}

/** Whole-number share of `sum`, or `null` when there is nothing to share. */
export function sharePercent(value: number, sum: number): number | null {
  return sum > 0 ? Math.round((Math.max(0, value) / sum) * 100) : null;
}

/** Most steps an axis takes from zero to its top. */
const MAX_TICK_STEPS = 5;

/**
 * Axis maximum and ticks from the top down to zero for stacked bars. The step is a round whole number (1, 2 or 5
 * times a power of ten, or 2.5 from 25 up) and the top the first multiple of it at or above the largest total, so the
 * axis reads 20/15/10/5/0 instead of 16,9/12,7/8,5 or 30/23/15/8 (R6 Low). At most five steps; counts never get
 * fractional ticks.
 */
export function trendScale(totals: readonly number[]): { max: number; ticks: number[] } {
  const largest = Math.max(1, ...totals);
  let power = 10 ** Math.max(0, Math.floor(Math.log10(largest / MAX_TICK_STEPS)));
  for (;;) {
    for (const factor of power >= 10 ? [1, 2, 2.5, 5] : [1, 2, 5]) {
      const step = factor * power;
      const steps = Math.ceil(largest / step);
      if (steps <= MAX_TICK_STEPS) {
        const max = steps * step;
        return { max, ticks: Array.from({ length: steps + 1 }, (_, index) => max - index * step) };
      }
    }
    power *= 10;
  }
}
