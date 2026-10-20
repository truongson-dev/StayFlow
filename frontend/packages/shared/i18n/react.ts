import { useCallback } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { activeLocale, translate, type Message } from './translator';
import type { Locale } from './locale';

export { I18nextProvider as I18nProvider };

export type Translate = (key: string, ...values: unknown[]) => string;

/** Subscribes the caller to language changes; the returned function is stable per language. */
export function useTranslator(namespace: string): {
  t: Translate;
  locale: Locale;
  message: (value: Message) => string;
} {
  const { i18n } = useTranslation(namespace);
  const locale = activeLocale(i18n);
  // locale is a dependency so memoized consumers re-render with the new catalog.
  const t = useCallback<Translate>(
    (key, ...values) => translate(i18n, namespace, key, values),
    [i18n, namespace, locale],
  );
  const message = useCallback((value: Message) => t(value.key, ...(value.values ?? [])), [t]);
  return { t, locale, message };
}
