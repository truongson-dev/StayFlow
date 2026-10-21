import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

/** Applications register `uiCatalogs` under this namespace in their i18n instance. */
export const uiNamespace = 'ui';

export type UiText = (key: string, ...values: unknown[]) => string;

const intlLocales: Readonly<Record<string, string>> = { vi: 'vi-VN', en: 'en-GB', ko: 'ko-KR' };

/**
 * Shared component copy in the active application language. Vietnamese source copy is the key;
 * without an application i18n instance the Vietnamese copy is shown unchanged.
 */
export function useUiText(): UiText {
  const { i18n } = useTranslation(uiNamespace);
  const language = i18n?.language;
  return useCallback<UiText>(
    (key, ...values) => {
      const template = i18n?.exists?.(key, { ns: uiNamespace }) ? i18n.t(key, { ns: uiNamespace }) : key;
      return template.replace(/\{(\d+)\}/g, (marker, index: string) =>
        Number(index) < values.length ? String(values[Number(index)] ?? '') : marker,
      );
    },
    // language is a dependency so memoized consumers pick up a language switch.
    [i18n, language],
  );
}

/** Intl locale tag for dates and numbers rendered by shared components. */
export function useUiLocale(): string {
  const { i18n } = useTranslation(uiNamespace);
  return intlLocales[i18n?.language ?? ''] ?? intlLocales.vi!;
}
