import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Whether the app is in the foreground right now. */
export const isAppForeground = () => AppState.currentState === 'active';

/** True once the app has gone to the background; an inactive moment (a system sheet over the app) is not that. */
export const isAppInBackground = () => AppState.currentState === 'background';

/** Calls the listener with whether the app is in the foreground each time that changes; the result stops it. */
export function subscribeAppForeground(listener: (foreground: boolean) => void): () => void {
  const subscription = AppState.addEventListener('change', (state) => listener(state === 'active'));
  return () => subscription.remove();
}

/** Whether the app is in the foreground, following the operating system as it changes. */
export function useAppForeground(): boolean {
  const [foreground, setForeground] = useState(isAppForeground);
  useEffect(() => subscribeAppForeground(setForeground), []);
  return foreground;
}
