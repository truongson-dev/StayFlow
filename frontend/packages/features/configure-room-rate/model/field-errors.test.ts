import { describe, expect, it } from 'vitest';
import { MAX_PRICING_AMOUNT } from '@repo/entities/pricing';
import { parseRoomRate, roomRateFieldErrors, roomRateInput } from './field-errors';
import { roomRateInputSchema } from './input';

const prices = { priceDay: '500000', priceOvernight: '400000', priceFirstHour: '100000', priceExtraHour: '50000' };

describe('roomRateFieldErrors', () => {
  it('accepts four whole amounts', () => {
    expect(roomRateFieldErrors(prices)).toEqual({});
    expect(roomRateInput(prices)).toEqual({
      priceDay: 500000,
      priceOvernight: 400000,
      priceFirstHour: 100000,
      priceExtraHour: 50000,
    });
  });

  it('asks for every price and caps it at the pricing limit', () => {
    expect(roomRateFieldErrors({ ...prices, priceDay: '', priceExtraHour: String(MAX_PRICING_AMOUNT + 1) })).toEqual({
      priceDay: { key: 'Nhập số tiền nguyên, không âm (VND).' },
      priceExtraHour: { key: 'Số tiền vượt mức tối đa cho phép. Nhập số tiền nhỏ hơn.' },
    });
  });

  it('never lets the schema refuse the typed prices without a field error', () => {
    for (const typed of [
      { ...prices, priceDay: '' },
      { ...prices, priceOvernight: '-1' },
      { ...prices, priceFirstHour: 'abc' },
      { ...prices, priceExtraHour: String(MAX_PRICING_AMOUNT + 1) },
    ]) {
      expect(roomRateInputSchema.safeParse(parseRoomRate(typed)).success).toBe(false);
      expect(Object.keys(roomRateFieldErrors(typed)).length).toBeGreaterThan(0);
    }
  });
});
