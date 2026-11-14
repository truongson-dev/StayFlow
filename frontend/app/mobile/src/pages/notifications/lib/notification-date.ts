import { addDays, formatZonedDate, formatZonedTimeDate, zonedDate } from '@repo/shared/lib';
import { intlLocale, type Locale, type Translate } from '@repo/shared/i18n';

/**
 * Group by the hotel's calendar day and provide its full `HH:mm dd/MM/yyyy` stamp.
 * The mobile inbox shows only HH:mm beside each title because the day heading already supplies the date.
 */
export function notificationDate(createdAt: string, now: Date, locale: Locale, timeZone: string, t: Translate) {
  const dateLocale = intlLocale(locale);
  const day = zonedDate(createdAt, timeZone);
  const today = zonedDate(now, timeZone);
  return {
    key: day,
    group:
      day === today
        ? t('Hôm nay')
        : day === addDays(today, -1)
          ? t('Hôm qua')
          : formatZonedDate(createdAt, dateLocale, timeZone),
    time: formatZonedTimeDate(createdAt, dateLocale, timeZone),
  };
}
