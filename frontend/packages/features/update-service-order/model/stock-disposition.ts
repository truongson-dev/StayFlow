import { z } from 'zod';
import type { CatalogItem } from '@repo/entities/inventory';
import type { ServiceOrder } from '@repo/entities/service-order';

const quantity = z.number().int().min(0).max(2147483647);
export const stockDispositionSchema = z
  .strictObject({
    reason: z.string().trim().min(1).max(500),
    items: z
      .array(
        z
          .strictObject({
            itemId: z.string().min(1),
            returnedQty: quantity,
            consumedQty: quantity,
            wastedQty: quantity,
          })
          .refine(
            (line) =>
              line.returnedQty + line.consumedQty + line.wastedQty > 0 &&
              line.returnedQty + line.consumedQty + line.wastedQty <= 2147483647,
          ),
      )
      .min(1)
      .max(100),
  })
  .refine((input) => new Set(input.items.map((line) => line.itemId)).size === input.items.length);
export type StockDisposition = z.infer<typeof stockDispositionSchema>;
export type RemovedOrderGood = { itemId: string; name: string; qty: number };
export type StockDispositionDraft = Record<string, { returnedQty: string; consumedQty: string; wastedQty: string }>;

/** Inventory types are immutable; include inactive catalog items when resolving already served goods. */
export function removedOrderGoods(
  order: Pick<ServiceOrder, 'status' | 'items'>,
  after: readonly { itemId: string; qty: number }[],
  catalog: readonly Pick<CatalogItem, 'id' | 'type'>[],
): { items: RemovedOrderGood[]; unresolved: boolean } {
  if (order.status !== 'SERVED') return { items: [], unresolved: false };
  const old = new Map<string, RemovedOrderGood>();
  for (const line of order.items) {
    const existing = old.get(line.itemId);
    old.set(line.itemId, { itemId: line.itemId, name: line.itemName, qty: (existing?.qty ?? 0) + line.qty });
  }
  const next = new Map<string, number>();
  for (const line of after) next.set(line.itemId, (next.get(line.itemId) ?? 0) + line.qty);
  const types = new Map(catalog.map((item) => [item.id, item.type]));
  const reduced = [...old.values()]
    .map((line) => ({ ...line, qty: line.qty - (next.get(line.itemId) ?? 0) }))
    .filter((line) => line.qty > 0);
  return {
    items: reduced.filter((line) => types.get(line.itemId) === 'GOODS'),
    unresolved: reduced.some((line) => !types.has(line.itemId)),
  };
}

/** The typed quantities of each removed good, as numbers (NaN when unreadable) for `stockDispositionSchema`. */
export function stockDispositionItems(removed: readonly RemovedOrderGood[], draft: StockDispositionDraft) {
  return removed.map(({ itemId }) => {
    const values = draft[itemId];
    const parse = (value: string | undefined) => (/^\d+$/.test(value?.trim() ?? '') ? Number(value) : Number.NaN);
    return {
      itemId,
      returnedQty: parse(values?.returnedQty),
      consumedQty: parse(values?.consumedQty),
      wastedQty: parse(values?.wastedQty),
    };
  });
}

export function parseStockDisposition(
  removed: readonly RemovedOrderGood[],
  draft: StockDispositionDraft,
  reason: string,
): StockDisposition | null {
  const parsed = stockDispositionSchema.safeParse({ reason, items: stockDispositionItems(removed, draft) });
  if (
    !parsed.success ||
    parsed.data.items.some((line, i) => line.returnedQty + line.consumedQty + line.wastedQty !== removed[i]?.qty)
  )
    return null;
  return parsed.data;
}
