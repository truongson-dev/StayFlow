import { defaultLocale, isLocale, matchLocale, type Locale } from '@repo/shared/i18n';
import { createSecureStorage } from '../storage';

const storage = createSecureStorage();
const languageKey = 'stayflow.preferences.language.v1';
const listeners = new Set<() => void>();
let hydration: Promise<void> | undefined;

/** Hermes resolves the default Intl locale from the Android system locale; no extra native module is needed. */
export function deviceLanguage(): Locale {
  try {
    return matchLocale(Intl.DateTimeFormat().resolvedOptions().locale) ?? defaultLocale;
  } catch {
    return defaultLocale;
  }
}

let language: Locale = deviceLanguage();
const notify = () => listeners.forEach((listener) => listener());
export const getAppLanguage = () => language;
export const subscribeAppLanguage = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
/** A saved choice wins over the device language; a failed read keeps the device language. */
export function hydrateAppLanguage() {
  return (hydration ??= storage
    .get(languageKey)
    .then((value) => {
      if (isLocale(value) && value !== language) {
        language = value;
        notify();
      }
    })
    .catch((error) => {
      hydration = undefined;
      throw error;
    }));
}
export async function setAppLanguage(value: Locale) {
  await hydrateAppLanguage().catch(() => undefined);
  await storage.set(languageKey, value);
  if (value === language) return;
  language = value;
  notify();
}
