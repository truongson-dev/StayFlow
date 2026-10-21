/** Manual activation: arrow keys move focus; Enter/Space still activate the focused tab. */
export function tabFocusIndex(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowLeft') return (index + count - 1) % count;
  return null;
}

/** Radios wrap into rows and a column alike, so the vertical arrows walk the same order as the horizontal ones. */
const radioWalk: Readonly<Record<string, string>> = { ArrowDown: 'ArrowRight', ArrowUp: 'ArrowLeft' };

/** A radio group moves focus and choice together: every arrow walks the options, Home and End jump to the ends. */
export function radioFocusIndex(key: string, index: number, count: number): number | null {
  return tabFocusIndex(radioWalk[key] ?? key, index, count);
}
