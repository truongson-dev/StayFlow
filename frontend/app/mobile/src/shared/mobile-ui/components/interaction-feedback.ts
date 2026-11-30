/**
 * Width of the keyboard focus ring. `FocusModality` (UIProvider) sets `--di-focus-ring-scale` to 0 while the last input
 * was a pointer, so a browser that shows `:focus-visible` for a script-made focus (Safari after an overlay closes)
 * still paints no ring; keyboard users and the first load keep the full width.
 */
const focusRingWidth = 'calc(2px * var(--di-focus-ring-scale, 1))';

/** Paint inside the control so focus survives clipped cards/scroll areas without changing geometry. */
export const insetFocus = {
  outlineWidth: 0,
  borderColor: '$primary',
  boxShadow: `inset 0 0 0 ${focusRingWidth} var(--primary)`,
} as const;

/** Filled actions need a contrasting inner ring. Native press/focus retains the same frame. */
export const filledInsetFocus = {
  outlineWidth: 0,
  boxShadow: `inset 0 0 0 ${focusRingWidth} var(--primaryForeground)`,
} as const;

/**
 * For controls with no padding whose text reaches the edge (links, plain content cards, unboxed disclosures): the ring
 * is an outline two pixels outside the box, so it never paints over the glyphs and takes no space in the layout. Place
 * such a control where there are four pixels of room around it; in a clipped slot that hugs the control, use `insetFocus`.
 */
export const outsetFocus = {
  boxShadow: 'none',
  outlineWidth: focusRingWidth,
  outlineStyle: 'solid',
  outlineColor: '$primary',
  outlineOffset: 2,
} as const;

/**
 * A disabled web control stays hit-testable so the `not-allowed` cursor (see `CursorStyle`) can show; the browser and
 * Tamagui already drop its presses. A touch screen has no cursor, so native keeps the press from reaching it at all.
 */
export const disabledTouch = {} as const;
