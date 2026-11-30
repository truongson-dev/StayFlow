/** Whole Vietnamese đồng; the backend stores every amount as an integer VND value. */
export function formatMoney(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount);
}

/** Short đồng for chart axes, such as `1,2 Tr ₫` or `₫1.2M`, with at most one decimal. */
export function formatCompactMoney(amount: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'VND',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(amount);
}

/**
 * Typed money text back to an integer: grouping separators and spaces are ignored, a leading minus is kept only when
 * [signed]. Empty or non-numeric text is `null`.
 */
export function parseMoney(text: string, signed = false): number | null {
  const trimmed = text.trim();
  const negative = trimmed.startsWith('-');
  if (negative && !signed) return null;
  const digits = trimmed.replace(/[\s.,_]/g, '').replace(/^-/, '');
  if (!/^\d+$/.test(digits)) return null;
  const value = Number(digits);
  if (!Number.isSafeInteger(value)) return null;
  return negative ? -value : value;
}
