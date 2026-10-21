import { describe, expect, it } from 'vitest';
import { parseChargeLines, type CheckoutState } from '@repo/entities/booking';
import {
  awaitsManagerRefund,
  checkoutStage,
  guestRequestedCheckout,
  recordedChargeDecision,
  recordedChargeLines,
} from './checkout-stage';

const at = '2026-09-25T05:00:00Z';
const state = (checkout: Partial<NonNullable<CheckoutState['checkout']>> | null): CheckoutState => ({
  bookingId: 'b1',
  bookingStatus: 'CHECKED_IN',
  checkout: checkout && {
    triggerSource: 'RECEPTION',
    initiatedAt: at,
    inspectionRequired: true,
    inspectionTaskIds: [],
    ...checkout,
  },
});

describe('checkout stage', () => {
  it('walks the contract order and settles the folio to 0 before the key and finalize', () => {
    expect(checkoutStage(state(null), null, false)).toBe('start');
    expect(checkoutStage(state({}), null, false)).toBe('inspection');
    // Nothing chosen yet is still the inspection stage; skipping it goes straight to the fees.
    expect(checkoutStage(state({ inspectionRequired: false }), null, false)).toBe('inspection');
    expect(checkoutStage(state({ inspectionRequired: false, inspectionSkippedAt: at }), null, false)).toBe('charges');
    expect(checkoutStage(state({ inspectionCompletedAt: at }), null, false)).toBe('charges');
    const charged = state({ inspectionCompletedAt: at, chargesRecordedAt: at });
    expect(checkoutStage(charged, 100, false)).toBe('invoice');
    expect(checkoutStage(charged, 100, true)).toBe('payment');
    expect(checkoutStage(charged, 0, true)).toBe('key');
    expect(
      checkoutStage(
        state({ inspectionRequired: false, inspectionSkippedAt: at, chargesRecordedAt: at, invoicePrintedAt: at }),
        -5,
        false,
      ),
    ).toBe('payment');
    const keyed = state({ chargesRecordedAt: at, inspectionCompletedAt: at, keyReturnedAt: at });
    expect(checkoutStage(keyed, 0, true)).toBe('finalize');
    expect(checkoutStage(keyed, -5, true)).toBe('payment');
    // Another operator may post a charge after the key was returned; settlement must reopen.
    expect(checkoutStage(keyed, 100000, true)).toBe('payment');
    expect(checkoutStage({ ...state(null), bookingStatus: 'CHECKED_OUT' }, null, false)).toBe('done');
  });

  it('follows the settled flag when the desk may not read the folio balance', () => {
    const charged = state({ inspectionCompletedAt: at, chargesRecordedAt: at });
    expect(checkoutStage({ ...charged, settled: false }, null, true)).toBe('payment');
    expect(checkoutStage({ ...charged, settled: true }, null, true)).toBe('key');
    expect(checkoutStage(charged, null, true)).toBe('payment');
    const keyed = state({ chargesRecordedAt: at, inspectionCompletedAt: at, keyReturnedAt: at });
    expect(checkoutStage({ ...keyed, settled: false }, null, true)).toBe('payment');
    expect(checkoutStage({ ...keyed, settled: true }, null, true)).toBe('finalize');
  });

  it('starts an edit from the recorded extra charges in their order, each with its VAT', () => {
    const charge = (id: string, refType: string | null, refId: string | null, vatPercent: number | null) => ({
      id,
      description: `Line ${id}`,
      quantity: 2,
      unitAmount: 30000,
      vatPercent,
      refType,
      refId,
      originReservationId: 'room-2',
    });
    const drafts = recordedChargeLines([
      charge('room', 'BOOKING_ROOM', 'br-1', 8),
      charge('damage', 'CHECKOUT_EXTRA', 'b-1:10', null),
      charge('beer', 'CHECKOUT_EXTRA', 'b-1:2', 10),
      charge('water', 'CHECKOUT_EXTRA', 'b-1:1', 8),
      charge('late', 'LATE_CHECK_OUT', 'br-1', 8),
    ]);
    expect(drafts.map((draft) => [draft.key, draft.vat])).toEqual([
      ['water', 'HOTEL_RATE'],
      ['beer', 'FULL_RATE'],
      ['damage', 'NONE'],
    ]);
    expect(drafts[0]).toEqual({
      key: 'water',
      description: 'Line water',
      quantity: '2',
      unitAmount: '30000',
      vat: 'HOTEL_RATE',
      bookingRoomId: 'room-2',
    });
    // Saved again unchanged, the edit records exactly what was recorded.
    expect(parseChargeLines(drafts)).toHaveLength(3);
    expect(parseChargeLines(drafts)?.[0]?.bookingRoomId).toBe('room-2');
    expect(recordedChargeLines([])).toEqual([]);
  });

  it('waits for a manager only when the folio is overpaid and the desk may not refund', () => {
    expect(awaitsManagerRefund(-50000, false)).toBe(true);
    expect(awaitsManagerRefund(-50000, true)).toBe(false);
    expect(awaitsManagerRefund(0, false)).toBe(false);
    expect(awaitsManagerRefund(100, false)).toBe(false);
    expect(awaitsManagerRefund(null, false)).toBe(false);
  });

  it('marks an open checkout the guest started', () => {
    expect(guestRequestedCheckout(state({ triggerSource: 'GUEST' }))).toBe(true);
    expect(guestRequestedCheckout(state({ triggerSource: 'RECEPTION' }))).toBe(false);
    expect(guestRequestedCheckout(state({ triggerSource: 'GUEST', finalizedAt: at }))).toBe(false);
    expect(guestRequestedCheckout(state(null))).toBe(false);
  });

  it('restores the fee decision a recorded charges step stands for, "no fee" included', () => {
    const extra = {
      id: 'water',
      description: 'Water',
      quantity: 1,
      unitAmount: 20000,
      vatPercent: null,
      refType: 'CHECKOUT_EXTRA',
      refId: 'b-1:1',
      originReservationId: 'room-1',
    };
    expect(recordedChargeDecision(state({ chargesRecordedAt: at }).checkout, [])).toEqual({
      choice: 'none',
      lines: [],
    });
    expect(recordedChargeDecision(state({ chargesRecordedAt: at }).checkout, [extra])?.choice).toBe('fee');
    // Never recorded: nothing was decided, so nothing is preselected.
    expect(recordedChargeDecision(state({}).checkout, [extra])).toBeNull();
    expect(recordedChargeDecision(null, [])).toBeNull();
  });
});
