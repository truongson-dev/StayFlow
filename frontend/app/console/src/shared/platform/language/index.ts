import { defaultLocale, isLocale, matchLocale, type Locale } from '@repo/shared/i18n';

const storageKey = 'di-console-locale';
const listeners = new Set<() => void>();
let current: Locale | undefined;

function detect(): Locale {
  if (typeof window === 'undefined') return defaultLocale;
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (isLocale(stored)) return stored;
  } catch {
    /* storage unavailable: fall through to the browser language */
  }
  return matchLocale(window.navigator.language) ?? defaultLocale;
}

/** Saved preference, else the browser language; the server always renders Vietnamese. */
export function getLocale(): Locale {
  return (current ??= detect());
}

export function setLocale(next: Locale) {
  if (next === getLocale()) return;
  current = next;
  try {
    window.localStorage.setItem(storageKey, next);
  } catch {
    /* preference simply does not persist */
  }
  listeners.forEach((listener) => listener());
}

/** Follows this tab's switches and those made in other Console tabs. */
export function subscribeLocale(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== storageKey || !isLocale(event.newValue)) return;
    current = event.newValue;
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The server renders `lang="vi"` and Vietnamese metadata; the client keeps both in step with the choice. */
export function applyDocumentLanguage(locale: Locale, description: string) {
  document.documentElement.lang = locale;
  document.querySelector('meta[name="description"]')?.setAttribute('content', description);
}
