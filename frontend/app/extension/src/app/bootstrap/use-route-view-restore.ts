import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { NavigationState } from '@/shared/lib';
import { getDisplayWindow } from '@/shared/platform';
import type { Route } from './operations-route';

/**
 * Settles a screen once shown: a leave prompt is dropped when the draft is clean or the screen changes, the heading
 * takes focus and a returning screen gets back its scroll offset.
 */
export function useRouteViewRestore({
  route,
  navigation,
  setLeave,
  scrollPositions,
}: {
  route: Route;
  navigation: NavigationState;
  setLeave: Dispatch<SetStateAction<(() => void) | null>>;
  scrollPositions: RefObject<WeakMap<Route, number>>;
}) {
  useEffect(() => {
    if (!navigation.dirty && !navigation.pending) setLeave(null);
  }, [navigation]);
  useEffect(() => {
    setLeave(null);
    const display = getDisplayWindow();
    display.document.getElementById('operation-heading')?.focus({ preventScroll: true });
    const content = display.document.getElementById('operations-content');
    const section = content?.querySelector('section');
    const top = scrollPositions.current.get(route) ?? 0;
    let restoring = true;
    const stop = () => {
      restoring = false;
      observer.disconnect();
    };
    const restore = () => {
      if (!restoring || !content) return;
      content.scrollTo({ top });
      if (content.scrollHeight - content.clientHeight >= top) stop();
    };
    // A returning page can still be loading. Restore once its content can hold
    // the saved offset, and never move it after the user starts interacting.
    const observer = new ResizeObserver(restore);
    if (section) observer.observe(section);
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    for (const event of events) content?.addEventListener(event, stop, { passive: true });
    const frame = display.requestAnimationFrame(restore);
    return () => {
      stop();
      display.cancelAnimationFrame(frame);
      for (const event of events) content?.removeEventListener(event, stop);
    };
  }, [route]);
}
