import { defaultLocale, isLocale, matchLocale, type Locale } from '@repo/shared/i18n';

const key = 'stayflow-guest:language';
const listeners = new Set<() => void>();
// Keeps a choice made while storage is unavailable, until the page closes.
let chosen: Locale | null = null;

function savedLanguage(): Locale | null {
  try {
    const value = localStorage.getItem(key);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}

/** Saved choice, else the phone's language, so foreign guests start in their own language. */
export function getGuestLanguage(): Locale {
  if (typeof window === 'undefined') return defaultLocale;
  return chosen ?? savedLanguage() ?? matchLocale(navigator.language) ?? defaultLocale;
}

/** Server rendering and hydration use the source language; the client switches after mount. */
export const getServerGuestLanguage = (): Locale => defaultLocale;

export function setGuestLanguage(language: Locale) {
  chosen = language;
  try {
    localStorage.setItem(key, language);
  } catch {
    /* The choice is kept in memory only. */
  }
  for (const listener of listeners) listener();
}

export function subscribeGuestLanguage(listener: () => void) {
  listeners.add(listener);
  const storage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      chosen = null;
      listener();
    }
  };
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', storage);
  };
}

/** The server document is Vietnamese; the client applies the active language. */
export function applyDocumentLanguage(language: Locale) {
  document.documentElement.lang = language;
}
