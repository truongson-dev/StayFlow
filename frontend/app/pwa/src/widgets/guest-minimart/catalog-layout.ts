/** Keep readable cards and touch targets; only the number of visible rows changes. */
export function catalogRows(availableHeight: number, measuredCardHeight: number): number {
  const height = Math.max(108, measuredCardHeight);
  return Math.max(1, Math.min(3, Math.floor((availableHeight + 8) / (height + 8))));
}

/** Spend available room on breathing space, without making product cards disproportionately tall. */
export function catalogCardHeight(availableHeight: number, intrinsicHeight: number, rows: number): number {
  const minimum = Math.max(108, intrinsicHeight);
  return Math.max(minimum, Math.min(144, Math.floor((availableHeight - 8 * (rows - 1)) / rows)));
}
