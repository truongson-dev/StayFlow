import type { GuestOrderCase } from './place-guest-order';

// Source: backend GuestServiceRequestCase.ENTRY_WINDOW; unsubmitted cases expire after 30 minutes.
const ENTRY_WINDOW_MS = 30 * 60 * 1000;

/** One BPMN case per cart, across tab changes and placement retries. The app owns its session scope. */
export function createGuestOrderCase(start: () => Promise<GuestOrderCase>, now: () => number = Date.now) {
  let pending: Promise<GuestOrderCase> | null = null;
  let openedAt = 0;
  return {
    begin() {
      if (pending && now() - openedAt < ENTRY_WINDOW_MS) return pending;
      openedAt = now();
      const started = Promise.resolve().then(start);
      pending = started;
      void started.catch(() => {
        if (pending === started) pending = null;
      });
      return started;
    },
    complete() {
      pending = null;
    },
  };
}
