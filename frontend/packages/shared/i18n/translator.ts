import { createInstance, type i18n as I18nInstance } from 'i18next';
import { defaultLocale, isLocale, type Locale } from './locale';

/**
 * Vietnamese source copy is the key; a catalog maps it to one target language.
 * `{0}`, `{1}`… are positional slots that every translation must keep.
 */
export type Catalog = Readonly<Record<string, string>>;
export type Catalogs = Readonly<Record<Exclude<Locale, 'vi'>, Catalog>>;
export type I18n = I18nInstance;

/** Copy produced below the UI (features, entities) is translated by the application that shows it. */
export interface Message {
  key: string;
  values?: readonly unknown[];
}

export function createI18n(namespaces: Readonly<Record<string, Catalogs>>, locale: Locale = defaultLocale): I18n {
  const i18n = createInstance();
  // Vietnamese is the source copy, so its namespaces are empty but must exist to count as loaded.
  const resources: Record<string, Record<string, Catalog>> = { vi: {}, en: {}, ko: {} };
  for (const [namespace, catalogs] of Object.entries(namespaces)) {
    resources.vi![namespace] = {};
    resources.en![namespace] = catalogs.en;
    resources.ko![namespace] = catalogs.ko;
  }
  void i18n.init({
    resources,
    lng: locale,
    supportedLngs: ['vi', 'en', 'ko'],
    fallbackLng: false,
    ns: Object.keys(namespaces),
    defaultNS: Object.keys(namespaces)[0],
    initAsync: false,
    keySeparator: false,
    nsSeparator: false,
    returnEmptyString: false,
    interpolation: { prefix: '{', suffix: '}', escapeValue: false },
    react: { useSuspense: false },
  });
  return i18n;
}

export const activeLocale = (i18n: I18n): Locale => (isLocale(i18n.language) ? i18n.language : defaultLocale);

/**
 * Translates source copy. Surrounding whitespace is kept, values are substituted but never
 * translated, and copy without a catalog entry (backend names, user content) passes through.
 */
export function translate(
  i18n: I18n,
  namespace: string,
  key: string,
  values: readonly unknown[] = [],
  locale: Locale = activeLocale(i18n),
): string {
  const trimmed = key.trim();
  const slots: Record<string, string> = {};
  values.forEach((value, index) => (slots[index] = String(value ?? '')));
  const options = { ns: namespace, lng: locale };
  const template = i18n.exists(trimmed, options) ? i18n.t(trimmed, options) : trimmed;
  const text = template.replace(/\{(\d+)\}/g, (marker, index: string) => slots[index] ?? marker);
  return trimmed === key ? text : key.replace(trimmed, () => text);
}
