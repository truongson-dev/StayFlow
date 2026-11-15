import { createWidthPreference } from '@di/ui/width-preference';

const narrowQuery = '(max-width: 479px)';

export const navigationWidthLimits = { min: 56, max: 128 } as const;
export const clampNavigationWidth = (width: number) =>
  Math.min(navigationWidthLimits.max, Math.max(navigationWidthLimits.min, Math.round(width)));

/** Saved manual width wins; untouched panels follow their own window width. */
const navigationWidth = createWidthPreference({
  key: 'stayflow:extension-navigation-width',
  clamp: clampNavigationWidth,
  fallback: () => (window.matchMedia(narrowQuery).matches ? 56 : 88),
  fallbackQueries: [narrowQuery],
});

export const getNavigationWidth = navigationWidth.get;
export const setNavigationWidth = navigationWidth.set;
export const subscribeNavigationWidth = navigationWidth.subscribe;
