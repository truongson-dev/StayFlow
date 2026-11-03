import { expect, it } from 'vitest';
import { subscriptionTermPrice } from '@repo/entities/subscription';

it('uses the API term total instead of rounding the increased monthly price again', () => {
  const prices = [
    { months: 1, amount: 1180000, currency: 'VND' },
    { months: 3, amount: 3364000, currency: 'VND' },
  ] as const;
  expect(subscriptionTermPrice([...prices], 3)).toEqual({
    original: 3540000,
    total: 3364000,
    equivalentMonthly: 1121000,
    savingsPercent: 5,
  });
});
