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
