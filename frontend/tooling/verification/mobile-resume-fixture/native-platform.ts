import type { AppStateStatus } from 'react-native';
export * from '../mobile-chat-fixture/native-platform';

const listeners = new Set<(state: AppStateStatus) => void>();
/** Simulates OS lifecycle events only. Native audio and hardware remain outside browser proof. */
export const AppState = {
  currentState: 'active' as AppStateStatus,
  addEventListener(event: string, listener: (state: AppStateStatus) => void) {
    if (event === 'change') listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  },
};
export function emitAppState(state: AppStateStatus) {
  AppState.currentState = state;
  listeners.forEach((listener) => listener(state));
}
