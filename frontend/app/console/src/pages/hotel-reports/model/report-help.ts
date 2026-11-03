import type { Translate } from '@repo/shared/i18n';
// Relative on purpose: this model runs under the root Vitest config, which has no `@/` alias.
import { numberHelp, type NumberHelpKey } from '../../../shared/lib';

/**
 * Which explanation each report column carries. The same word can mean different things in different reports
 * ("Doanh thu" is the total in the revenue reports, the room money in "by room type"), so a column is explained by the
 * report it is in. A column with no entry (names, dates, codes) is self-explanatory and has no "?".
 */
const revenueColumns = {
  bookings: 'bookingsByPeriod',
  room: 'roomMoney',
  service: 'service',
  surcharge: 'surcharge',
  discount: 'discount',
  adjustment: 'adjustment',
  fees: 'fees',
  revenue: 'revenue',
  vat: 'vat',
} as const satisfies Record<string, NumberHelpKey>;

const columns: Readonly<Record<string, Readonly<Record<string, NumberHelpKey>>>> = {
  'revenue-daily': revenueColumns,
  'revenue-monthly': revenueColumns,
  occupancy: {
    sold: 'sold',
    available: 'available',
    occupancy: 'occupancy',
    adr: 'adr',
    revpar: 'revpar',
    dayUse: 'dayUse',
    overnightRevenue: 'overnightRevenue',
    dayUseRevenue: 'dayUseRevenue',
    roomRevenue: 'roomMoney',
  },
  'by-room-type': { nights: 'roomNights', revenue: 'roomMoney' },
  'by-source': { bookings: 'bookings', revenue: 'revenue', vat: 'vat' },
  services: { qty: 'serviceQty', revenue: 'serviceMoney', vat: 'vat' },
  inventory: { stock: 'stock', received: 'received', issued: 'issued', value: 'stockValue' },
  guests: { stays: 'guestStays', nights: 'guestNights', revenue: 'guestRevenue' },
  debts: {
    kind: 'debtKind',
    total: 'debtTotal',
    settled: 'debtSettled',
    remaining: 'debtRemaining',
    agingBucket: 'debtAging',
  },
  'cash-shifts': {
    openingCash: 'cashOpening',
    expectedCash: 'cashExpected',
    countedCash: 'cashCounted',
    variance: 'cashVariance',
  },
  vouchers: { uses: 'voucherUses', discount: 'voucherDiscount' },
  tax: { baseAmount: 'taxBase', vatPercent: 'taxRate', vatAmount: 'taxAmount', total: 'taxTotal' },
};

/** The explanation of one report column, in the reader's language; undefined for a self-explanatory column. */
export function reportColumnHelp(reportKey: string | undefined, columnKey: string, translate: Translate) {
  const key = reportKey && Object.hasOwn(columns, reportKey) ? columns[reportKey]![columnKey] : undefined;
  return key ? numberHelp(key, translate) : undefined;
}
