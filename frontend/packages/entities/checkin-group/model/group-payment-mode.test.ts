import { expect, it } from 'vitest';
import { groupPaymentModeOptions, groupPaymentModeSchema } from '../index';

it('offers exactly the three ways a group pays, under their one name, with no mixed option', () => {
  const offered = groupPaymentModeOptions(({ key }) => key);
  expect(offered.map(({ value, title }) => [value, title])).toEqual([
    ['SHARED_ALL', 'Trả chung - toàn phần'],
    ['SEPARATE', 'Trả riêng'],
    ['SHARED_STAY', 'Trả chung - lưu trú'],
  ]);
  expect(offered.map(({ description }) => description).join(' ')).not.toMatch(/folio/i);
  expect(groupPaymentModeSchema.safeParse('MIXED').success).toBe(false);
});
