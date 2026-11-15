import { describe, expect, it } from 'vitest';
import { cashEntrySchema, cashSummarySchema } from '@repo/entities/cash-book';
import { debtSchema, debtSummarySchema } from '@repo/entities/debt';
import { catalogItemSchema } from '@repo/entities/inventory';
import {
  developmentCashEntries,
  developmentCashSummary,
  developmentDebtSummary,
  developmentDebts,
  developmentLowStockCatalogItems,
} from './home-back-office-preview';

describe('development home back office preview', () => {
  const today = '2026-11-16';

  it('provides valid cash summary', () => {
    const { businessDate, summary } = developmentCashSummary(today);
    expect(businessDate).toBe(today);
    expect(() => cashSummarySchema.parse(summary)).not.toThrow();
    expect(summary.totalIn).toBeGreaterThan(0);
    expect(summary.totalOut).toBeGreaterThan(0);
  });

  it('provides valid debt summary', () => {
    const debtSummary = developmentDebtSummary(today);
    expect(() => debtSummarySchema.parse(debtSummary)).not.toThrow();
    expect(debtSummary.items).toHaveLength(2);
  });

  it('provides valid low stock items', () => {
    const items = developmentLowStockCatalogItems('dev-hotel-a');
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(() => catalogItemSchema.parse(item)).not.toThrow();
      expect(item.low).toBe(true);
    }
  });

  it('provides valid cash entries', () => {
    const entries = developmentCashEntries(today);
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(() => cashEntrySchema.parse(entry)).not.toThrow();
    }
  });

  it('provides valid debt items for both AR and AP', () => {
    const debts = developmentDebts(today);
    expect(debts.length).toBeGreaterThan(0);
    const kinds = new Set(debts.map((d) => d.kind));
    expect(kinds.has('AR')).toBe(true);
    expect(kinds.has('AP')).toBe(true);
    for (const debt of debts) {
      expect(() => debtSchema.parse(debt)).not.toThrow();
    }
  });
});
