import { useEffect } from 'react';

export interface NavigationState {
  dirty: boolean;
  pending: boolean;
  /** The committed workflow is complete; its shell must not offer navigation back into the draft. */
  completed?: boolean;
}
export type NavigationReporter = (state: NavigationState) => void;
/** App owns navigation; each view reports only whether leaving would lose work. */
export function useNavigationState(dirty: boolean, pending: boolean, report?: NavigationReporter, completed = false) {
  useEffect(() => {
    report?.(completed ? { dirty, pending, completed: true } : { dirty, pending });
  }, [dirty, pending, completed, report]);
  useEffect(() => () => report?.({ dirty: false, pending: false }), [report]);
  useEffect(() => {
    if (!dirty && !pending) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty, pending]);
}
