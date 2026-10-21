import { useCallback, useRef, useState } from 'react';

export type ToastTone = 'error' | 'success' | 'warning' | 'info';
export type ToastMessage = {
  message: string;
  tone?: ToastTone;
  id?: string;
  duration?: number;
  action?: { label: string; onPress: () => void };
  onDismiss?: () => void;
  /** The failure this toast reports. Once the user has closed a toast for an event, that same event is not shown again. */
  event?: unknown;
};
export type ToastEntry = ToastMessage & { id: string; revision: number };

/** Only an object is an identity: the same error object is the same event, whichever screen instance holds it. */
const isEvent = (value: unknown): value is object =>
  (typeof value === 'object' && value !== null) || typeof value === 'function';

/**
 * The toasts on screen and the events the user has already answered. A toast belongs to a screen that can unmount
 * and mount again while its error stays the same (the app leaves the foreground for a system dialog, a list
 * re-opens); the closing the user did must outlive that screen, so it is remembered here, once per event.
 */
export function useToastQueue() {
  const [entries, setEntries] = useState<ToastEntry[]>([]);
  const serial = useRef(0);
  const [answered] = useState(() => new WeakSet<object>());
  const show = useCallback(
    (value: ToastMessage) => {
      if (!value.message.trim()) return;
      if (isEvent(value.event) && answered.has(value.event)) return;
      const revision = ++serial.current;
      const id = value.id ?? `feedback-${revision}`;
      setEntries((current) => [...current.filter((entry) => entry.id !== id), { ...value, id, revision }]);
    },
    [answered],
  );
  const dismiss = useCallback((id: string) => {
    // A closed toast leaves at once: lingering for an exit slide would keep its height in the bottom inset and
    // shift the screen it covers.
    setEntries((current) => current.filter((entry) => entry.id !== id));
  }, []);
  /** The user closed the toast on purpose: its event stays closed until a different one happens. */
  const answer = useCallback(
    ({ event }: ToastMessage) => {
      if (isEvent(event)) answered.add(event);
    },
    [answered],
  );
  return { entries, show, dismiss, answer };
}
