import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  acceptsQuantity,
  catalogItemCollectionQueryOptions,
  catalogItemSchema,
  documentTotal,
  inventoryDocumentCollectionQueryOptions,
  inventoryDocumentSchema,
  stockMovementSchema,
  supplierSchema,
} from '.';

const item = (id: string, change: object = {}) => ({
  id,
  code: `HH-${id}`,
  name: 'Nước suối',
  type: 'GOODS',
  group: 'MINIBAR',
  unit: 'chai',
  price: 15000,
  hasVat: true,
  stock: 3,
  lowThreshold: 5,
  low: true,
  isActive: true,
  createdAt: '2026-09-01T00:00:00Z',
  updatedAt: '2026-09-01T00:00:00Z',
  ...change,
});
const document = (id: string, change: object = {}) => ({
  id,
  code: `PN-${id}`,
  type: 'IN',
  status: 'DRAFT',
  supplierId: 'sup',
  documentDate: '2026-09-25',
  payment: { mode: 'LATER', method: null, dueDate: '2026-10-25' },
  total: 240000,
  note: null,
  voidReason: null,
  lines: [{ id: 'l1', itemId: 'i1', qty: 24, unitCost: 10000, lineTotal: 240000 }],
  createdBy: { type: 'STAFF', id: 'k' },
  postedBy: null,
  voidedBy: null,
  postedAt: null,
  voidedAt: null,
  createdAt: '2026-09-25T00:00:00Z',
  updatedAt: '2026-09-25T00:00:00Z',
  ...change,
});

it('parses suppliers, items, documents and movements as the backend sends them', () => {
  expect(
    supplierSchema.parse({
      id: 's',
      code: 'NCC-1',
      name: 'Công ty A',
      phone: null,
      email: null,
      taxCode: '0101',
      address: null,
      note: null,
      isActive: true,
      payable: 240000,
      createdAt: '2026-09-01T00:00:00Z',
      updatedAt: '2026-09-01T00:00:00Z',
    }).payable,
  ).toBe(240000);
  expect(catalogItemSchema.parse(item('i1')).low).toBe(true);
  expect(catalogItemSchema.safeParse(item('i1', { group: 'BAR' })).success).toBe(false);
  expect(inventoryDocumentSchema.parse(document('d1')).lines[0]?.lineTotal).toBe(240000);
  // A draft may hold no payment yet; a receipt paid on the spot names its method and no due date.
  expect(inventoryDocumentSchema.parse(document('d2', { payment: null })).payment).toBeNull();
  expect(
    inventoryDocumentSchema.parse(document('d3', { payment: { mode: 'PAID', method: 'CASH', dueDate: null } })).payment,
  ).toEqual({ mode: 'PAID', method: 'CASH', dueDate: null });
  expect(
    inventoryDocumentSchema.safeParse(document('d4', { payment: { mode: 'INSTALMENT', method: null, dueDate: null } }))
      .success,
  ).toBe(false);
  expect(inventoryDocumentSchema.safeParse(document('d5', { payment: undefined })).success).toBe(false);
  // Paid on the spot always names its method; paid later never does.
  for (const payment of [
    { mode: 'PAID', method: null, dueDate: null },
    { mode: 'PAID', method: 'CASH', dueDate: '2026-10-25' },
    { mode: 'LATER', method: 'CASH', dueDate: null },
  ])
    expect(inventoryDocumentSchema.safeParse(document('d6', { payment })).success, JSON.stringify(payment)).toBe(false);
  expect(
    stockMovementSchema.parse({
      id: 'm',
      itemId: 'i1',
      source: 'DOCUMENT',
      sourceId: 'd1',
      qtyDelta: 24,
      stockBefore: 3,
      stockAfter: 27,
      unitCost: 10000,
      note: null,
      createdAt: '2026-09-25T00:00:00Z',
    }).stockAfter,
  ).toBe(27);
});

it('accepts line quantities by document type like the backend', () => {
  expect([acceptsQuantity('IN', 1), acceptsQuantity('IN', 0), acceptsQuantity('OUT', -1)]).toEqual([
    true,
    false,
    false,
  ]);
  expect([acceptsQuantity('ADJUST', -2), acceptsQuantity('ADJUST', 0)]).toEqual([true, false]);
  expect([acceptsQuantity('STOCKTAKE', 0), acceptsQuantity('STOCKTAKE', -1), acceptsQuantity('IN', 1.5)]).toEqual([
    true,
    false,
    false,
  ]);
});

it('reads low-stock items and draft receipts with server filters', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ items: [item('i1')], page: 0, size: 100, hasNext: false }))
    .mockResolvedValueOnce(Response.json({ items: [document('d1')], page: 0, size: 100, hasNext: false }));
  const queryClient = new QueryClient();
  const d = {
    client: createHttpClient({ baseUrl: 'https://test.invalid', fetcher }),
    sessionScope: 's',
    accommodationId: 'h',
  };
  expect(await queryClient.fetchQuery(catalogItemCollectionQueryOptions(d, { low: true }))).toHaveLength(1);
  expect(
    await queryClient.fetchQuery(inventoryDocumentCollectionQueryOptions(d, { type: 'IN', status: 'DRAFT' })),
  ).toHaveLength(1);
  expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
    'https://test.invalid/api/inventory/accommodations/h/items?low=true&page=0&size=100',
    'https://test.invalid/api/inventory/accommodations/h/documents?type=IN&status=DRAFT&page=0&size=100',
  ]);
  queryClient.clear();
});

it('totals a document like the backend: absolute quantities, a missing cost counting 0', () => {
  expect(
    documentTotal([{ qty: 3, unitCost: 10000 }, { qty: -2, unitCost: 5000 }, { qty: 4 }, { qty: 1, unitCost: null }]),
  ).toBe(40000);
  expect(documentTotal([])).toBe(0);
});
