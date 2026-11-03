import { intlLocale, type Locale } from '@repo/shared/i18n';
import { formatMoney } from '@repo/shared/lib';

/** A VND amount in the guest's active language. */
export function formatPrice(amount: number, locale: Locale): string {
  return formatMoney(amount, intlLocale(locale));
}
