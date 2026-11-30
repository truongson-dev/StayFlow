import { useSyncExternalStore } from 'react';
import { createI18n, intlLocale, translate, type Message } from '@repo/shared/i18n';
import { uiCatalogs, uiNamespace } from '@di/ui';
import { getUiLanguage, subscribeUiLanguage, type UiLanguage } from '../platform';
import { uiMessages } from './ui-messages';
import { uiMessagesKo } from './ui-messages-ko';

const namespace = 'extension';
/** One instance per extension document; shared components read it through the provider. */
export const uiI18n = createI18n(
  { [namespace]: { en: uiMessages, ko: uiMessagesKo }, [uiNamespace]: uiCatalogs },
  getUiLanguage(),
);

export const useUiLanguage = () => useSyncExternalStore(subscribeUiLanguage, getUiLanguage);
export const getUiDateLocale = () => intlLocale(getUiLanguage());
/** Numbers such as file sizes use the reader's separators. */
export const formatUiNumber = (value: number, fractionDigits = 0) =>
  new Intl.NumberFormat(getUiDateLocale(), {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
export function translateUi(key: string, ...values: unknown[]): string;
export function translateUi(key: null | undefined, ...values: unknown[]): null | undefined;
export function translateUi(key: string | null | undefined, ...values: unknown[]): string | null | undefined;
export function translateUi(key: string | null | undefined, ...values: unknown[]) {
  return typeof key === 'string' ? translate(uiI18n, namespace, key, values, getUiLanguage()) : key;
}
/** Copy for a document in a chosen language, such as a printed guest receipt. */
export const translateIn = (language: UiLanguage, key: string, ...values: unknown[]) =>
  translate(uiI18n, namespace, key, values, language);
/** Counted copy keyed `{0} …`; a `1 …` entry gives languages with a singular form their own text. */
export const translateCount = (key: string, count: number) =>
  translateUi(count === 1 ? key.replace('{0}', '1') : key, count);
const isMessage = (value: unknown): value is Message =>
  typeof value === 'object' && value !== null && typeof (value as Message).key === 'string';
/** Copy produced below the UI; a value may itself be a message, such as a nested failure reason. */
export function translateMessage(message: Message): string;
export function translateMessage(message: Message | null | undefined): string | undefined;
export function translateMessage(message: Message | null | undefined): string | undefined {
  if (!message) return undefined;
  return translateUi(
    message.key,
    ...(message.values ?? []).map((value) => (isMessage(value) ? translateMessage(value) : value)),
  );
}
