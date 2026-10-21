/** The digit grouping separator a locale writes (`.` in vi, `,` in en and ko). */
export function moneyGroupSeparator(locale: string): string {
  return new Intl.NumberFormat(locale).formatToParts(1000000).find((part) => part.type === 'group')?.value ?? '.';
}

/**
 * Typed money text regrouped as the cashier types: digits only (a leading minus kept when [signed]), grouped by
 * thousands with the locale's separator, so `3056400` reads `3.056.400`. `parseMoney` reads it back.
 */
export function groupMoneyDraft(text: string, locale: string, signed = false): string {
  const negative = signed && text.trim().startsWith('-');
  const digits = text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, moneyGroupSeparator(locale));
  return negative ? `-${grouped}` : grouped;
}
