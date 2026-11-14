import { defaultLocale, isLocale, type Locale } from '@repo/shared/i18n';
import { getDisplayWindow } from './display-mode';
export type UiLanguage = Locale;
const key = 'stayflow:language';
const listeners = new Set<() => void>();
export function getSavedUiLanguage(): UiLanguage | null {
  try {
    const value = localStorage.getItem(key);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}
export const getUiLanguage = (): UiLanguage => getSavedUiLanguage() ?? defaultLocale;
export function setUiLanguage(language: UiLanguage) {
  localStorage.setItem(key, language);
  document.documentElement.lang = language;
  const displayDocument = getDisplayWindow().document;
  if (displayDocument) displayDocument.documentElement.lang = language;
  for (const listener of listeners) listener();
}
/** Documents start with a static `lang`; apply the saved language before the first paint. */
export function applyDocumentLanguage() {
  document.documentElement.lang = getUiLanguage();
}
export function subscribeUiLanguage(listener: () => void) {
  listeners.add(listener);
  const storage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      document.documentElement.lang = getUiLanguage();
      listener();
    }
  };
  window.addEventListener('storage', storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', storage);
  };
}
