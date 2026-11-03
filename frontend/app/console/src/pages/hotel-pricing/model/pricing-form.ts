import { addDays, parseMoney, zonedDate, zonedDayStart } from '@repo/shared/lib';

export interface BusinessRange {
  start: string;
  end: string;
}

/**
 * A voucher is valid over whole business days of the hotel: from the zone's midnight of the first day to the
 * last millisecond of the last day.
 */
export function voucherValidity(range: BusinessRange | null, timeZone: string) {
  if (!range) return { validFrom: null, validTo: null };
  const nextDay = Date.parse(zonedDayStart(addDays(range.end, 1), timeZone));
  return {
    validFrom: zonedDayStart(range.start, timeZone),
    validTo: new Date(nextDay - 1).toISOString(),
  };
}

/** The business days a voucher covers when both sides are set; an open-ended voucher has no day range. */
export function voucherDays(validFrom: string | null, validTo: string | null, timeZone: string): BusinessRange | null {
  return validFrom && validTo ? { start: zonedDate(validFrom, timeZone), end: zonedDate(validTo, timeZone) } : null;
}

/** Percent is an integer contract, not a grouped currency amount. Never strip its decimal separator. */
export function parseVoucherValue(text: string, type: 'PERCENT' | 'FIXED'): number | null {
  if (type === 'FIXED') return parseMoney(text);
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value >= 1 && value <= 100 ? value : null;
}
