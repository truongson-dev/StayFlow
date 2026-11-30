import { createI18n, translate, useTranslator, type Locale } from '@repo/shared/i18n';
import { uiCatalogs, uiNamespace } from '@di/ui';
import { uiMessages } from './ui-messages';
import { uiMessagesKo } from './ui-messages-ko';

const namespace = 'pwa';
/**
 * One instance per document. It starts in Vietnamese so server and hydration output match;
 * App switches it to the guest's language after mount.
 */
export const uiI18n = createI18n({ [namespace]: { en: uiMessages, ko: uiMessagesKo }, [uiNamespace]: uiCatalogs });

/** Guest copy in the active language; re-renders the caller when the language changes. */
export const useGuestText = () => useTranslator(namespace);

export const translateGuest = (locale: Locale, key: string, ...values: unknown[]) =>
  translate(uiI18n, namespace, key, values, locale);
