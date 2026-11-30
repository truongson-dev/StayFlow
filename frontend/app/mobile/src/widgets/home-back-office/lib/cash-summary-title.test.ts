import { expect, it, vi } from 'vitest';
import { cashSummaryTitle } from './cash-summary-title';

// The real barrel loads React Native; these helpers only need the catalog marker.
vi.mock('../../../shared/lib', () => ({ markText: (key: string) => key }));

it('names the card by what the role reads, never "today" over all-time debts (R7-android-08)', () => {
  expect(cashSummaryTitle({ canReadCash: true, canReadDebts: true })).toBe('Thu chi & công nợ');
  expect(cashSummaryTitle({ canReadCash: false, canReadDebts: true })).toBe('Công nợ chưa tất toán');
  expect(cashSummaryTitle({ canReadCash: true, canReadDebts: false })).toBe('Thu chi');
});
