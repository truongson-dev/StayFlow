import { useSyncExternalStore } from 'react';
import type { UITheme } from '@di/ui';

const key = 'stayflow-guest:theme';
const dark = '(prefers-color-scheme: dark)';
const listeners = new Set<() => void>();
// Keeps a choice made while storage is unavailable, until the page closes.
let chosen: UITheme | null = null;

function savedTheme(): UITheme | null {
  try {
    const value = localStorage.getItem(key);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function systemTheme(): UITheme {
  return typeof matchMedia === 'function' && matchMedia(dark).matches ? 'dark' : 'light';
}

/** Saved choice, else the phone's colour scheme, so a guest in dark mode is not met by a white page. */
export function getGuestTheme(): UITheme {
  if (typeof window === 'undefined') return 'light';
  return chosen ?? savedTheme() ?? systemTheme();
}

/** Server rendering and hydration use the light theme; the client switches after mount. */
export const getServerGuestTheme = (): UITheme => 'light';

export function setGuestTheme(theme: UITheme) {
  chosen = theme;
  try {
    localStorage.setItem(key, theme);
  } catch {
    /* The choice is kept in memory only. */
  }
  for (const listener of listeners) listener();
}

/** Notifies on the guest's choice, a choice made in another tab and, until one is made, the phone's scheme. */
export function subscribeGuestTheme(listener: () => void) {
  listeners.add(listener);
  const storage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      chosen = null;
      listener();
    }
  };
  const scheme = typeof matchMedia === 'function' ? matchMedia(dark) : null;
  window.addEventListener('storage', storage);
  scheme?.addEventListener('change', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', storage);
    scheme?.removeEventListener('change', listener);
  };
}

/** The guest entries' theme: the platform store is the source of truth, rendered light on the server. */
export function useGuestTheme(): UITheme {
  return useSyncExternalStore(subscribeGuestTheme, getGuestTheme, getServerGuestTheme);
}
