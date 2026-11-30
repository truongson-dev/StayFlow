import { markText } from '../../../shared/lib';

/**
 * The title of the back-office cash card and its detail screen, by what the role reads (R7-android-08): accounting-day
 * cash with the all-time open debts is "Thu chi & công nợ", debts alone (a storekeeper) "Công nợ chưa tất toán",
 * cash alone "Thu chi". A Vietnamese catalog key, translated by the caller.
 */
export function cashSummaryTitle({ canReadCash, canReadDebts }: { canReadCash: boolean; canReadDebts: boolean }) {
  if (canReadCash && canReadDebts) return markText('Thu chi & công nợ');
  if (canReadDebts) return markText('Công nợ chưa tất toán');
  return markText('Thu chi');
}
