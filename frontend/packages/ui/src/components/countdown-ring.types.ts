export interface CountdownRingProps {
  /** Time left, already formatted by the caller (for example `04:33`); drawn large in the middle. */
  remaining: string;
  /** Share of the whole that is already used, 0..1; values outside it are held to the nearest end. */
  progress: number;
  /** Small caption under the time, such as "còn lại". */
  label: string;
  /** The whole figure as one announcement, such as "Ca còn 04:33"; the drawing and its text stay silent. */
  accessibleLabel: string;
  /** Outer diameter in pixels. */
  size?: number;
}
