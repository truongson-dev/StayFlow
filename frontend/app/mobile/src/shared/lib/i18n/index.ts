import { useCallback } from 'react';
import { intlLocale, useTranslator, type Catalogs } from '@repo/shared/i18n';
import { describeError } from '../feedback';
import { useHotelClock, useHotelTimeZone } from '../hotel-clock';
import { mobileMessages } from './messages-en';
import { mobileMessagesKo } from './messages-ko';

/** Mobile screen copy; shared components translate their own copy under `uiNamespace`. */
export const mobileNamespace = 'mobile';
export const mobileCatalogs: Catalogs = { en: mobileMessages, ko: mobileMessagesKo };

/**
 * Marks Vietnamese source copy kept in a module-level map so it is translated at render time,
 * never when the module loads. The catalog coverage test collects these keys.
 */
export const markText = <T extends string>(key: T): T => key;

/**
 * Re-renders on a language switch; `dateLocale` feeds Intl number formatting and pickers, and every shown date goes
 * through the hotel-clock formatters (`formatDate`, `formatClock`, `formatDateTime`).
 */
export function useMobileText() {
  const { t, locale, message } = useTranslator(mobileNamespace);
  const dateLocale = intlLocale(locale);
  const clock = useHotelClock(dateLocale);
  // Errors name hotel times only inside a hotel, never on the device clock that stands in before sign-in.
  const hotelClock = useHotelTimeZone() ? clock : null;
  const errorText = useCallback(
    (error: unknown, kind?: Parameters<typeof describeError>[1]) =>
      message(describeError(error, kind, { clock: hotelClock })),
    [message, hotelClock],
  );
  return { t, locale, message, errorText, dateLocale, ...clock };
}
