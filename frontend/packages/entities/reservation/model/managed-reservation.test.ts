import { describe, expect, it } from 'vitest';
import { managedReservationSchema, receivedReservationSchema, reservationCheckoutSchema } from '../index';

const stay = {
  id: 'stay',
  bookingId: null,
  code: 'AB12CD34',
  status: 'IN_HOUSE',
  roomId: 'r1',
  roomCode: '101',
  roomTypeId: 'type',
  roomTypeName: 'Standard',
  ratePlan: 'DAY',
  checkIn: '2026-10-21T04:00:00Z',
  checkOut: '2026-10-22T05:00:00Z',
  checkedOutAt: null,
  overdue: false,
  occupants: [
    { identityId: 'person', guestId: null, ageGroup: 'ADULT', isPrimary: true, fullName: null, erased: false },
  ],
  price: null,
};
describe('managed reservation contracts', () => {
  it.each([null, 'IN_PROGRESS', 'AWAITING_INSPECTION', 'AWAITING_PAYMENT'])(
    'accepts the additive checkout stage %s and old clients strip it',
    (checkoutStage) => {
      const response = { ...stay, checkoutStage };
      expect(managedReservationSchema.parse(response).checkoutStage).toBe(checkoutStage);
      expect(managedReservationSchema.omit({ checkoutStage: true }).parse(response)).toEqual(stay);
    },
  );
  it('rejects a checkout stage outside the server contract', () => {
    expect(managedReservationSchema.safeParse({ ...stay, checkoutStage: 'REFUND_REQUIRED' }).success).toBe(false);
  });
  it('preserves missing booking provenance and permission-hidden names and prices', () => {
    expect(managedReservationSchema.parse(stay)).toEqual(stay);
    expect(managedReservationSchema.safeParse({ ...stay, price: undefined }).success).toBe(false);
    expect(managedReservationSchema.safeParse({ ...stay, status: 'PENDING' }).success).toBe(false);
  });
  it('rejects unsafe monetary values and keeps captured nightly details', () => {
    const price = {
      baseAmount: 100,
      roomTotal: 80,
      nights: [{ date: '2026-10-21', amount: 80, roomId: null, roomTypeId: null }],
    };
    expect(managedReservationSchema.parse({ ...stay, price }).price).toEqual(price);
    expect(
      managedReservationSchema.safeParse({ ...stay, price: { ...price, roomTotal: Number.MAX_SAFE_INTEGER + 1 } })
        .success,
    ).toBe(false);
  });
  it('accepts an ended idempotent receipt without minting a credential', () => {
    const receipt = {
      reservation: { id: 'stay', code: 'AB12CD34', roomId: 'r1', expiresAt: stay.checkOut },
      folioId: 'folio',
      guestCredential: null,
      idempotent: true,
    };
    expect(receivedReservationSchema.parse(receipt)).toEqual(receipt);
  });
  it('does not convert a permission-hidden checkout balance to zero', () => {
    const state = {
      reservationId: 'stay',
      state: 'PAYMENT_REQUIRED',
      folioId: 'folio',
      balance: null,
      inspectionTaskId: null,
    };
    expect(reservationCheckoutSchema.parse(state).balance).toBeNull();
    expect(reservationCheckoutSchema.safeParse({ ...state, state: 'READY' }).success).toBe(false);
  });
});
