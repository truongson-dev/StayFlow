import type {
  CashDirection,
  CashEntry,
  CashEntryFilter,
  CashGroup,
  CashSummary,
  PaymentMethod,
} from '@repo/entities/cash-book';

/** Vietnamese catalog keys of the finance `CashGroup` codes. */
export const cashGroupLabels: Readonly<Record<CashGroup, string>> = {
  ROOM_PAYMENT: 'Tiền phòng',
  SERVICE: 'Dịch vụ',
  DEPOSIT: 'Tiền cọc',
  OTHER_IN: 'Thu khác',
  REFUND: 'Hoàn tiền',
  UTILITY: 'Điện nước',
  SALARY: 'Lương',
  SUPPLIER: 'Nhà cung cấp',
  OTHER_OUT: 'Chi khác',
};
export const cashDirectionLabels: Readonly<Record<CashDirection, string>> = { IN: 'Thu', OUT: 'Chi' };

/** Toolbar state; `''` is "all". Dates are business days of the hotel. */
export interface CashBookFilterState {
  from: string;
  to: string;
  direction: CashDirection | '';
  method: PaymentMethod | '';
}
export function cashEntryFilter(state: CashBookFilterState): CashEntryFilter {
  return {
    from: state.from,
    to: state.to,
    ...(state.direction ? { direction: state.direction } : {}),
    ...(state.method ? { method: state.method } : {}),
  };
}

/** Cash first, then bank transfer, then the rest in catalog order. */
const methodOrder: readonly PaymentMethod[] = ['CASH', 'BANK_TRANSFER', 'CARD', 'EWALLET', 'OTA_COLLECT'];
/** These two are always named on the grey line, even at zero; any other method only while it holds money. */
const alwaysListed: ReadonlySet<PaymentMethod> = new Set(['CASH', 'BANK_TRANSFER']);

/**
 * What is left per payment method over the filtered range (receipts minus payments), from the server's own sums,
 * never from the rows of one page.
 */
export function methodNetRows(summary: Pick<CashSummary, 'byMethod'>): { method: PaymentMethod; net: number }[] {
  const net = new Map<PaymentMethod, number>();
  for (const row of summary.byMethod) {
    net.set(row.method, (net.get(row.method) ?? 0) + (row.direction === 'IN' ? row.amount : -row.amount));
  }
  return methodOrder
    .map((method) => ({ method, net: net.get(method) ?? 0 }))
    .filter((row) => alwaysListed.has(row.method) || row.net !== 0);
}

/** A receipt reads `+`, a payment `−`, so the direction needs no column of its own. */
export const signedAmountText = (entry: Pick<CashEntry, 'direction'>, amountText: string) =>
  `${entry.direction === 'IN' ? '+' : '−'}${amountText}`;

/**
 * The small grey line under the item. Lines owned by a payment, debt settlement or service order carry their document
 * code in the note; a hand-made line carries the writer's own note.
 */
export const entryReference = (entry: Pick<CashEntry, 'note'>) => entry.note?.trim() || null;
