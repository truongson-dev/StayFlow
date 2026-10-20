import { useEffect, useRef } from 'react';

/** How long an image or a video may take to finish loading before the load counts as failed. */
export const mediaLoadBudgetMs = 20_000;

/**
 * Bounds one media load, so a load that stalls without ever raising an error does not spin for ever. While `settled`
 * is false (the media is wanted and has neither finished nor failed) a budget runs; when it runs out `onExpire` is
 * called once, and the caller shows the failed state it already has for a load error. A load that settles in time
 * never calls it. Every change of `settled` from true to false starts a fresh budget, which is how a retry gets its
 * own; a caller that is not looking (app in the background, media hidden) settles the load, so no budget runs then.
 */
export function useMediaLoadBudget(settled: boolean, onExpire: () => void): void {
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  });
  useEffect(() => {
    if (settled) return;
    const timer = setTimeout(() => expire.current(), mediaLoadBudgetMs);
    return () => clearTimeout(timer);
  }, [settled]);
}
