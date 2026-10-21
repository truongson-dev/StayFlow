import { describe, expect, it } from 'vitest';
import { checkoutChargeLinesSchema, parseChargeLines } from './charge-line';

describe('checkout charge lines', () => {
  it('rejects unsafe line and aggregate totals before submitting checkout', () => {
    const line = { description: 'Damage', quantity: 10000, unitAmount: 1_000_000_000_000, vat: 'NONE' as const };
    expect(checkoutChargeLinesSchema.safeParse([line]).success).toBe(false);
    expect(
      checkoutChargeLinesSchema.safeParse([
        { ...line, quantity: 5000 },
        { ...line, quantity: 5000 },
      ]).success,
    ).toBe(false);
    expect(checkoutChargeLinesSchema.safeParse([{ ...line, quantity: 9000 }]).success).toBe(true);
    expect(parseChargeLines([{ ...line, key: 'one', quantity: '10000', unitAmount: '1000000000000' }])).toBeNull();
    expect(
      checkoutChargeLinesSchema.safeParse(Array.from({ length: 51 }, () => ({ ...line, quantity: 1, unitAmount: 1 })))
        .success,
    ).toBe(false);
  });

  it('parses extra charge lines and refuses an incomplete one', () => {
    const line = {
      key: 'a',
      description: ' Minibar ',
      quantity: '2',
      unitAmount: '25.000',
      vat: 'HOTEL_RATE' as const,
    };
    expect(parseChargeLines([line, { key: 'b', description: '', quantity: '1', unitAmount: '', vat: 'NONE' }])).toEqual(
      [{ description: 'Minibar', quantity: 2, unitAmount: 25000, vat: 'HOTEL_RATE' }],
    );
    // A line sends a room only when one was named, because a single stay's checkout has no such field.
    expect(parseChargeLines([line])?.[0]).not.toHaveProperty('bookingRoomId');
    expect(parseChargeLines([{ ...line, bookingRoomId: 'room-2' }])?.[0]?.bookingRoomId).toBe('room-2');
    // CO-02: each line keeps its own VAT.
    expect(parseChargeLines([{ ...line, vat: 'FULL_RATE' }])?.[0]?.vat).toBe('FULL_RATE');
    expect(parseChargeLines([{ ...line, quantity: '0' }])).toBeNull();
    expect(parseChargeLines([{ ...line, description: '' }])).toBeNull();
    expect(parseChargeLines([{ ...line, quantity: '1.5' }])).toBeNull();
    expect(parseChargeLines([{ ...line, unitAmount: 'abc' }])).toBeNull();
    // The backend caps a description at 300 characters.
    expect(parseChargeLines([{ ...line, description: 'x'.repeat(301) }])).toBeNull();
    expect(parseChargeLines([])).toEqual([]);
  });
});
