import { expect, it } from 'vitest';
import type { AdminSubscriptionPrices } from '@repo/entities/subscription';
import { comboPriceChange, comboPriceDraft } from './price-actions';

const plan: AdminSubscriptionPrices = {
  code: 'PRO',
  versionId: 'pro-v1',
  prices: [
    { months: 1, amount: 399000, discountBps: null, estimated: false },
    { months: 3, amount: 1137000, discountBps: 501, estimated: true },
    { months: 6, amount: 2155000, discountBps: 998, estimated: true },
    { months: 12, amount: 3974000, discountBps: 1700, estimated: true },
  ],
};

it('only sends the changed discount when the monthly price is unchanged', () => {
  const draft = comboPriceDraft(plan, 'vi-VN');
  expect(comboPriceChange(plan, draft).change).toBeNull();
  draft.discounts[6] = '12,5';
  const result = comboPriceChange(plan, draft);
  expect(result.invalid).toEqual([]);
  expect(result.change).toEqual({
    code: 'PRO',
    expectedVersionId: 'pro-v1',
    discounts: [{ months: 6, discountBps: 1250 }],
  });
});

it('sends confirmed discounts for all terms when the monthly price changes', () => {
  const draft = comboPriceDraft(plan, 'vi-VN');
  draft.monthly = '449.000';
  draft.discounts[3] = '5';
  expect(comboPriceChange(plan, draft).change).toEqual({
    code: 'PRO',
    expectedVersionId: 'pro-v1',
    monthlyAmount: 449000,
    discounts: [
      { months: 3, discountBps: 500 },
      { months: 6, discountBps: 998 },
      { months: 12, discountBps: 1700 },
    ],
  });
  draft.discounts[12] = '100';
  expect(comboPriceChange(plan, draft)).toEqual({ change: null, invalid: [12] });
});
