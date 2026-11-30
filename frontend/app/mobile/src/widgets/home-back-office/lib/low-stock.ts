import type { CatalogItem } from '@repo/entities/inventory';

/** Goods on sale at or below their threshold, the furthest below first. */
export function lowStockItems(items: readonly CatalogItem[]): CatalogItem[] {
  return items
    .filter((item) => item.isActive && item.type === 'GOODS' && item.low)
    .sort((a, b) => a.stock - a.lowThreshold - (b.stock - b.lowThreshold) || a.name.localeCompare(b.name));
}
