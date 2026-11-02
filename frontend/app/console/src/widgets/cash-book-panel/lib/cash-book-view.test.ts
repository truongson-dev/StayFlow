import { expect, it } from 'vitest';
import { cashEntryFilter, entryReference, methodNetRows, signedAmountText } from './cash-book-view';

it('sends only the chosen filters with the business-day range', () => {
  expect(cashEntryFilter({ from: '2026-09-01', to: '2026-09-25', direction: '', method: '' })).toEqual({
    from: '2026-09-01',
    to: '2026-09-25',
  });
  expect(cashEntryFilter({ from: '2026-09-01', to: '2026-09-25', direction: 'OUT', method: 'CASH' })).toEqual({
    from: '2026-09-01',
    to: '2026-09-25',
    direction: 'OUT',
    method: 'CASH',
  });
});

it('nets each method over the range, naming cash and transfer always and other methods only with money', () => {
  expect(
    methodNetRows({
      byMethod: [
        { method: 'CASH', direction: 'IN', amount: 2_647_000 },
        { method: 'CASH', direction: 'OUT', amount: 500_000 },
        { method: 'BANK_TRANSFER', direction: 'IN', amount: 4_868_531 },
      ],
    }),
  ).toEqual([
    { method: 'CASH', net: 2_147_000 },
    { method: 'BANK_TRANSFER', net: 4_868_531 },
  ]);
  expect(methodNetRows({ byMethod: [] })).toEqual([
    { method: 'CASH', net: 0 },
    { method: 'BANK_TRANSFER', net: 0 },
  ]);
  expect(
    methodNetRows({
      byMethod: [
        { method: 'EWALLET', direction: 'IN', amount: 90_000 },
        { method: 'CARD', direction: 'IN', amount: 120_000 },
        { method: 'OTA_COLLECT', direction: 'IN', amount: 40_000 },
        { method: 'OTA_COLLECT', direction: 'OUT', amount: 40_000 },
      ],
    }).map((row) => row.method),
  ).toEqual(['CASH', 'BANK_TRANSFER', 'CARD', 'EWALLET']);
});

it('signs receipts and payments and reads the document code from the note', () => {
  expect(signedAmountText({ direction: 'IN' }, '1.000 ₫')).toBe('+1.000 ₫');
  expect(signedAmountText({ direction: 'OUT' }, '1.000 ₫')).toBe('−1.000 ₫');
  expect(entryReference({ note: ' BK26-0010 ' })).toBe('BK26-0010');
  expect(entryReference({ note: '  ' })).toBeNull();
  expect(entryReference({ note: null })).toBeNull();
});
