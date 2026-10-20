/** Countdown-ring geometry without React, shared by the web and native renderers. */

/** Ring thickness in pixels; the radius follows the size so the stroke never scales with it. */
export const RING_STROKE = 7;

/** A share held to 0..1; NaN counts as nothing. */
export function clampShare(value: number): number {
  return Number.isNaN(value) ? 0 : Math.min(1, Math.max(0, value));
}

export interface RingGeometry {
  /** Centre of the square drawing area. */
  center: number;
  radius: number;
  circumference: number;
}

/** A circle whose outer edge touches the square drawing area. */
export function ringGeometry(size: number, stroke = RING_STROKE): RingGeometry {
  const radius = Math.max(0, (size - stroke) / 2);
  return { center: size / 2, radius, circumference: 2 * Math.PI * radius };
}

/** Dash pattern that paints `share` of the circumference from the start of the path; `null` paints nothing. */
export function ringDash(share: number, circumference: number): { dash: number; gap: number } | null {
  const dash = clampShare(share) * circumference;
  return dash > 0 ? { dash, gap: circumference - dash } : null;
}
