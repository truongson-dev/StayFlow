import { createI18n, translate } from '@repo/shared/i18n';
import { uiCatalogs, uiNamespace } from '@di/ui';
import { mobileCatalogs, mobileNamespace } from '../../shared/lib';
import { getAppLanguage } from '../../shared/platform';

/** One instance per app process; screens read it through `I18nProvider`, native copy through `translateApp`. */
export const mobileI18n = createI18n(
  {
    [mobileNamespace]: mobileCatalogs,
    [uiNamespace]: { en: { ...uiCatalogs.en, ...mobileCatalogs.en }, ko: { ...uiCatalogs.ko, ...mobileCatalogs.ko } },
  },
  getAppLanguage(),
);

/** Copy handed to Android outside React (notification channels, foreground service). */
export const translateApp = (key: string, ...values: unknown[]) =>
  translate(mobileI18n, mobileNamespace, key, values, getAppLanguage());
