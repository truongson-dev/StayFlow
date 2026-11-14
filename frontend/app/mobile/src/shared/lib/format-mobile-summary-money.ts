import type { Translate } from '@repo/shared/i18n';

/** Full whole-dong values with one trailing unit throughout the mobile app. */
export function formatMobileMoney(amount: number, locale: string, t: Translate): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(amount)} ${t('đ')}`;
}

export const formatMobileSummaryMoney = formatMobileMoney;
