import { intlLocale, type Locale } from '@repo/shared/i18n';
import { formatZonedTimeDate } from '@repo/shared/lib';

/**
 * R5-10: an instant as the one date-time text of every app, `HH:mm dd/MM/yyyy` (24-hour, time first). The guest
 * holds no hotel zone, so it reads on the guest's own clock, which is the hotel's while they stay there.
 */
export function formatTime(
  value: string,
  locale: Locale,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): string {
  return formatZonedTimeDate(value, intlLocale(locale), timeZone);
}
