import { expect, it } from 'vitest';
import { cashShiftVariance } from './cash-shift-view';

it('reads the count against the expected cash', () => {
  expect(cashShiftVariance({ variance: null })).toEqual({ kind: 'open' });
  expect(cashShiftVariance({ variance: 0 })).toEqual({ kind: 'match' });
  expect(cashShiftVariance({ variance: -200_000 })).toEqual({ kind: 'short', amount: 200_000 });
  expect(cashShiftVariance({ variance: 5_000 })).toEqual({ kind: 'over', amount: 5_000 });
});
