import {
  cashDenominations,
  countedTotal,
  type CashDenominationCount,
  type CashShift,
  type CloseMethod,
} from '@repo/entities/cash-shift';

export type DenominationDrafts = Partial<Record<(typeof cashDenominations)[number], string>>;

/** Banknote counts typed at the desk; null when one of them is not a whole number. */
export function parseDenominations(drafts: DenominationDrafts): CashDenominationCount | null {
  const count: CashDenominationCount = {};
  for (const value of cashDenominations) {
    const text = drafts[value]?.trim() ?? '';
    if (!text) continue;
    if (!/^\d{1,6}$/.test(text)) return null;
    const pieces = Number(text);
    if (pieces > 0) count[value] = pieces;
  }
  return count;
}

/**
 * Whether the cashier has started counting: any note count typed, zero included. Until then the desk shows the
 * expected cash and "not counted" rather than a variance of minus the whole drawer (OPERA and Mews cashier closures
 * show no difference before a count is entered).
 */
export function countStarted(drafts: DenominationDrafts): boolean {
  return Object.values(drafts).some((text) => Boolean(text?.trim()));
}

export type CloseTally = { expected: number; counted: number; variance: number };

/**
 * The figures a close settles on: a counted close compares the banknotes with the expected cash, and a close by the
 * system figure counts exactly the expected cash. Null while a typed count is not a whole number.
 */
export function closeTally(
  shift: CashShift,
  method: CloseMethod,
  count: CashDenominationCount | null,
): CloseTally | null {
  if (method === 'QUICK_SYSTEM' && shift.expectedCash < 0) return null;
  if (method === 'MANUAL' && !count) return null;
  const counted = method === 'MANUAL' && count ? countedTotal(count) : shift.expectedCash;
  return { expected: shift.expectedCash, counted, variance: counted - shift.expectedCash };
}

/**
 * What closing needs before it can be sent (finance CloseCashShift rules): a counted close needs a count
 * ([started], see `countStarted`), HANDOVER shifts close by count with a note, and a counted variance needs a note
 * too. The backend stays authoritative.
 */
export function closeShiftProblem(
  shift: CashShift,
  method: CloseMethod,
  count: CashDenominationCount | null,
  note: string,
  started: boolean,
): 'uncounted' | 'count' | 'handover-method' | 'negative-cash' | 'note' | null {
  if (method === 'QUICK_SYSTEM' && shift.expectedCash < 0) return 'negative-cash';
  if (method === 'MANUAL' && !started) return 'uncounted';
  if (method === 'MANUAL' && !count) return 'count';
  if (shift.modeAtOpen === 'HANDOVER' && method !== 'MANUAL') return 'handover-method';
  const variance = closeTally(shift, method, count)?.variance ?? 0;
  if ((shift.modeAtOpen === 'HANDOVER' || variance !== 0) && !note.trim()) return 'note';
  return null;
}
