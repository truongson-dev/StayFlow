import { useSyncExternalStore } from 'react';

type MotionMedia = {
  matches: boolean;
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener: (event: string, listener: () => void) => void;
};
const mediaQuery = (value: string) =>
  (globalThis as unknown as { matchMedia: (query: string) => MotionMedia }).matchMedia(value);
const query = '(prefers-reduced-motion: reduce)';
const subscribe = (notify: () => void) => {
  const media = mediaQuery(query);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => mediaQuery(query).matches,
    () => true,
  );
}
