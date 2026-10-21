export const locales = ['vi', 'en', 'ko'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'vi';

/** Each language is named in its own script so a reader can always find theirs. */
export const localeLabels: Readonly<Record<Locale, string>> = { vi: 'Tiếng Việt', en: 'English', ko: '한국어' };

const intlLocales: Readonly<Record<Locale, string>> = { vi: 'vi-VN', en: 'en-GB', ko: 'ko-KR' };

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

/** Maps a BCP 47 tag such as `ko-KR` or an Accept-Language entry to a supported locale. */
export function matchLocale(tag: string | null | undefined): Locale | null {
  const primary = tag?.trim().toLowerCase().split(/[-_]/)[0];
  return isLocale(primary) ? primary : null;
}

/** Locale tag for Intl date, number and collation APIs. */
export const intlLocale = (locale: Locale) => intlLocales[locale];
