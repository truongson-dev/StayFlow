import { expect, it } from 'vitest';
import { removedOrderGoods, parseStockDisposition, stockDispositionSchema } from './stock-disposition';
import type { ServiceOrder } from '@repo/entities/service-order';

const line = (itemId: string, qty: number): ServiceOrder['items'][number] => ({
  id: itemId,
  itemId,
  itemName: itemId,
  qty,
  unitPrice: 10,
  lineTotal: qty * 10,
});
const catalog = [
  { id: 'water', type: 'GOODS' as const },
  { id: 'massage', type: 'SERVICE' as const },
];
it('resolves reductions by item, including duplicate lines, while ignoring services and retained units', () => {
  expect(
    removedOrderGoods(
      { status: 'SERVED', items: [line('water', 2), line('water', 3), line('massage', 1)] },
      [{ itemId: 'water', qty: 2 }],
      catalog,
    ),
  ).toEqual({ items: [{ itemId: 'water', name: 'water', qty: 3 }], unresolved: false });
  expect(removedOrderGoods({ status: 'NEW', items: [line('water', 2)] }, [], [])).toEqual({
    items: [],
    unresolved: false,
  });
  expect(removedOrderGoods({ status: 'SERVED', items: [line('water', 2)] }, [], []).unresolved).toBe(true);
});
it('requires complete explicit physical allocation and revalidates it when edited quantity changes', () => {
  const draft = { water: { returnedQty: '1', consumedQty: '2', wastedQty: '0' } };
  const removed = [{ itemId: 'water', name: 'Water', qty: 3 }];
  expect(parseStockDisposition(removed, draft, '  Actual return  ')).toEqual({
    reason: 'Actual return',
    items: [{ itemId: 'water', returnedQty: 1, consumedQty: 2, wastedQty: 0 }],
  });
  expect(parseStockDisposition([{ ...removed[0]!, qty: 2 }], draft, 'Actual return')).toBeNull();
  expect(parseStockDisposition(removed, {}, 'Actual return')).toBeNull();
  expect(parseStockDisposition(removed, draft, '')).toBeNull();
  expect(
    parseStockDisposition(
      removed,
      { water: { returnedQty: '1.5', consumedQty: '1.5', wastedQty: '0' } },
      'Actual return',
    ),
  ).toBeNull();
});
it('rejects duplicate physical dispositions and quantities that overflow the stock ledger', () => {
  const item = { itemId: 'water', returnedQty: 1, consumedQty: 0, wastedQty: 0 };
  expect(stockDispositionSchema.safeParse({ reason: 'Return', items: [item, item] }).success).toBe(false);
  expect(
    stockDispositionSchema.safeParse({ reason: 'Return', items: [{ ...item, returnedQty: 2147483647, wastedQty: 1 }] })
      .success,
  ).toBe(false);
});
