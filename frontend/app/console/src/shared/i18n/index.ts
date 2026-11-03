import { useSyncExternalStore } from 'react';
import { createI18n, defaultLocale, intlLocale, useTranslator, type Catalogs, type Locale } from '@repo/shared/i18n';
import { uiCatalogs, uiNamespace } from '@di/ui';
import { getLocale, setLocale, subscribeLocale } from '../platform';
import { messages } from './messages';

export { locales, localeLabels, intlLocale } from '@repo/shared/i18n';
export type { Locale, Message, Translate } from '@repo/shared/i18n';
export { getLocale, setLocale };

export const consoleNamespace = 'console';

export const consoleCatalogs: Catalogs = {
  en: Object.fromEntries(Object.entries(messages).map(([key, entry]) => [key, entry.en])),
  ko: Object.fromEntries(Object.entries(messages).map(([key, entry]) => [key, entry.ko])),
};

/** Starts in Vietnamese like the server render; the providers apply the saved language after mount. */
export const consoleI18n = createI18n({ [consoleNamespace]: consoleCatalogs, [uiNamespace]: uiCatalogs });

/** Chosen language; the server snapshot keeps hydration in Vietnamese. */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, () => defaultLocale);
}

/**
 * Console copy in the active language. Vietnamese source copy is the key; `{0}`, `{1}`… are
 * substituted. Callers re-render on a language switch and format dates with `intl`.
 */
export function useConsoleText() {
  const text = useTranslator(consoleNamespace);
  return { ...text, intl: intlLocale(text.locale) };
}
