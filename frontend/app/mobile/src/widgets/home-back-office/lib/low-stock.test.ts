import { expect, it } from 'vitest';
import { catalogItemSchema, type CatalogItem } from '@repo/entities/inventory';
import { lowStockItems } from './low-stock';

const item = (id: string, patch: Partial<CatalogItem>): CatalogItem =>
  catalogItemSchema.parse({
    id,
    code: id.toUpperCase(),
    name: id,
    type: 'GOODS',
    group: 'MINIBAR',
    unit: 'lon',
    price: 20000,
    hasVat: true,
    stock: 2,
    lowThreshold: 5,
    low: true,
    isActive: true,
    createdAt: '2026-09-24T02:00:00Z',
    updatedAt: '2026-09-24T02:00:00Z',
    ...patch,
  });

it('shows active goods at or below the threshold, the furthest below first', () => {
  const items = [
    item('coke', { stock: 4 }),
    item('water', { stock: 0 }),
    item('beer', { stock: 9, low: false }),
    item('juice', { isActive: false }),
    item('massage', { type: 'SERVICE', stock: 0 }),
  ];
  expect(lowStockItems(items).map((entry) => entry.id)).toEqual(['water', 'coke']);
});
