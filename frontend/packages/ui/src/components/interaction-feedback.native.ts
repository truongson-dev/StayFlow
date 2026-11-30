/** Native controls reserve their border at rest, so hardware-keyboard focus changes only its paint. */
export const insetFocus = { borderColor: '$primary' } as const;
export const filledInsetFocus = { borderColor: '$primaryForeground' } as const;
/** A native control has no outline; the same border tint marks focus whether the ring would be inside or outside. */
export const outsetFocus = insetFocus;

/** See the web twin: a disabled native control swallows the touch instead of passing it to what lies beneath. */
export const disabledTouch = { pointerEvents: 'none' } as const;
