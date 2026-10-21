import { inspectionChoice, type ChargeLineDraft, type CheckoutState } from '@repo/entities/booking';
import type { FolioCharge } from '@repo/entities/folio';

/**
 * Where the contract 03 §3 checkout stands:
 *
 * ```text
 * start ─► inspection ─► charges ─► invoice ─► payment ─► key ─► finalize ─► done
 * ```
 *
 * The inspection stage is the desk's choice (send the rooms or skip) and, once sent, the wait for housekeeping.
 *
 * The invoice is optional: once charges exist, the desk may skip it ([invoiceSkipped]). Payment settles the folio
 * to exactly 0: a balance due is collected and an overpayment refunded, since finalize refuses either
 * (BOOKING_BALANCE_DUE, BOOKING_REFUND_DUE). Any unsettled balance after the key was returned goes back to payment.
 * Without `billing.folio.read` the [balance] is null and the backend's `settled` decides instead (decision I9).
 */
export type CheckoutStage = 'start' | 'inspection' | 'charges' | 'invoice' | 'payment' | 'key' | 'finalize' | 'done';

export function checkoutStage(state: CheckoutState, balance: number | null, invoiceSkipped: boolean): CheckoutStage {
  const workflow = state.checkout;
  if (state.bookingStatus === 'CHECKED_OUT' || workflow?.finalizedAt) return 'done';
  if (!workflow) return 'start';
  const choice = inspectionChoice(workflow);
  if (choice === 'undecided' || (choice === 'sent' && !workflow.inspectionCompletedAt)) return 'inspection';
  if (!workflow.chargesRecordedAt) return 'charges';
  const settled = balance === null ? state.settled === true : balance === 0;
  if (!workflow.keyReturnedAt) {
    if (!workflow.invoicePrintedAt && !invoiceSkipped) return 'invoice';
    if (!settled) return 'payment';
    return 'key';
  }
  if (!settled) return 'payment';
  return 'finalize';
}

/**
 * Decision K2: an overpaid folio the desk may not refund waits for a manager; the page keeps rereading the folio
 * until the refund lands.
 */
export const awaitsManagerRefund = (balance: number | null, canRefund: boolean) =>
  !canRefund && balance !== null && balance < 0;

/** Decision K4: the guest started this checkout from the guest app and it is still open. */
export const guestRequestedCheckout = (state: CheckoutState) =>
  state.checkout?.triggerSource === 'GUEST' && !state.checkout.finalizedAt && state.bookingStatus !== 'CHECKED_OUT';

/** The standard VAT rate a `FULL_RATE` line carries. */
const FULL_RATE_PERCENT = 10;

type RecordedCharge = Pick<
  FolioCharge,
  'id' | 'description' | 'quantity' | 'unitAmount' | 'vatPercent' | 'refType' | 'refId' | 'originReservationId'
>;

/**
 * CO-01: the extra charges already recorded (`CHECKOUT_EXTRA` folio lines, ref id `<bookingId>:<position>`) in the
 * order they were entered, as drafts, so an edit starts from what is recorded instead of an empty form that would
 * wipe it. A line without VAT is `NONE`, one at 10 % `FULL_RATE` (the same 10 % when the hotel's own rate is 10 %),
 * any other `HOTEL_RATE`.
 */
export function recordedChargeLines(charges: readonly RecordedCharge[]): ChargeLineDraft[] {
  const position = (charge: RecordedCharge) => Number(charge.refId?.split(':').pop());
  return charges
    .filter((charge) => charge.refType === 'CHECKOUT_EXTRA')
    .sort((a, b) => position(a) - position(b))
    .map((charge) => ({
      key: charge.id,
      description: charge.description,
      quantity: String(charge.quantity),
      unitAmount: String(charge.unitAmount),
      vat: charge.vatPercent === null ? 'NONE' : charge.vatPercent === FULL_RATE_PERCENT ? 'FULL_RATE' : 'HOTEL_RATE',
      bookingRoomId: charge.originReservationId,
    }));
}

/**
 * The fee decision a recorded charges step stands for, so reopening the step shows it again: the recorded extra lines
 * (`fee`), or `none` when the step was recorded without any. Null while the charges step was never recorded.
 */
export function recordedChargeDecision(
  workflow: Pick<NonNullable<CheckoutState['checkout']>, 'chargesRecordedAt'> | null | undefined,
  charges: readonly RecordedCharge[],
): { choice: 'fee' | 'none'; lines: ChargeLineDraft[] } | null {
  if (!workflow?.chargesRecordedAt) return null;
  const lines = recordedChargeLines(charges);
  return { choice: lines.length ? 'fee' : 'none', lines };
}
