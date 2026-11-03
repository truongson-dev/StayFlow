import { createWidthPreference } from '@di/ui/width-preference';

/** The rail that shows icons only. */
export const collapsedNavigationWidth = 76;
export const defaultNavigationWidth = 220;
export const navigationWidthLimits = { min: collapsedNavigationWidth, max: 320 } as const;
/** Below this width the labels no longer fit, so the sidebar shows icons only (and tooltips for the labels). */
const iconsOnlyBelow = 168;

export const clampNavigationWidth = (width: number) =>
  Math.min(navigationWidthLimits.max, Math.max(navigationWidthLimits.min, Math.round(width)));
export const isNavigationCollapsed = (width: number) => width < iconsOnlyBelow;

/**
 * Before the sidebar could be dragged the choice was `collapsed` or `expanded` under this same key: those words still
 * read as the rail and the default width, and the next resize overwrites them with a number.
 */
const navigationWidth = createWidthPreference({
  key: 'di-console-navigation',
  clamp: clampNavigationWidth,
  fallback: () => defaultNavigationWidth,
  parse: (stored) =>
    stored === 'collapsed'
      ? collapsedNavigationWidth
      : stored === 'expanded'
        ? defaultNavigationWidth
        : stored.trim() && Number.isFinite(Number(stored))
          ? Number(stored)
          : null,
});

export const getNavigationWidth = navigationWidth.get;
export const setNavigationWidth = navigationWidth.set;
export const subscribeNavigationWidth = navigationWidth.subscribe;
