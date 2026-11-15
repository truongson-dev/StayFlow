import { expect, it } from 'vitest';
import { inventoryDocumentSchema, type InventoryDocument } from '@repo/entities/inventory';
import { receiptDrafts } from './inventory-view';

const document = (id: string, patch: Partial<InventoryDocument>): InventoryDocument =>
  inventoryDocumentSchema.parse({
    id,
    code: id.toUpperCase(),
    type: 'IN',
    status: 'DRAFT',
    supplierId: null,
    documentDate: '2026-09-24',
    payment: null,
    total: 0,
    note: null,
    voidReason: null,
    lines: [],
    createdBy: { type: 'STAFF', id: 'staff-1' },
    postedBy: null,
    voidedBy: null,
    postedAt: null,
    voidedAt: null,
    createdAt: '2026-09-24T02:00:00Z',
    updatedAt: '2026-09-24T02:00:00Z',
    ...patch,
  });

it('offers only draft receipts, the oldest first', () => {
  const documents = [
    document('pn-2', { documentDate: '2026-09-25' }),
    document('pn-1', {}),
    document('px-1', { type: 'OUT' }),
    document('pn-3', { status: 'POSTED' }),
  ];
  expect(receiptDrafts(documents).map((entry) => entry.id)).toEqual(['pn-1', 'pn-2']);
});
