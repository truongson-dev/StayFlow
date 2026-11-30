import { describe, expect, it } from 'vitest';
import { isActiveLowStockItem } from './inventory.schema';

describe('dashboard current low-stock selection', () => {
  it('keeps the server low flag authoritative and excludes inactive goods and services', () => {
    expect(isActiveLowStockItem({ type: 'GOODS', isActive: true, low: true })).toBe(true);
    expect(isActiveLowStockItem({ type: 'GOODS', isActive: false, low: true })).toBe(false);
    expect(isActiveLowStockItem({ type: 'SERVICE', isActive: true, low: true })).toBe(false);
    expect(isActiveLowStockItem({ type: 'GOODS', isActive: true, low: false })).toBe(false);
  });
});
