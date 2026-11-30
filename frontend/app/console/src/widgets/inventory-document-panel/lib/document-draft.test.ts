import { describe, expect, it } from 'vitest';
import { inventoryDocumentFieldErrors, noPaymentDraft } from '@repo/features/post-inventory-document';
import { draftInput, draftOf, type DocumentDraft } from './document-draft';

const later = { mode: 'LATER' as const, method: 'CASH' as const, dueDate: '2026-10-25' };
const draft = (change: Partial<DocumentDraft>): DocumentDraft => ({
  type: 'IN',
  supplierId: 'sup-1',
  documentDate: '2026-09-25',
  payment: later,
  note: ' ',
  lines: [{ key: 'a', itemId: 'item-1', qtyText: '10', costText: '12.000' }],
  ...change,
});

describe('inventory document draft', () => {
  it('builds a receipt paid later with its due date', () => {
    expect(draftInput(draft({}))).toEqual({
      supplierId: 'sup-1',
      documentDate: '2026-09-25',
      payment: { mode: 'LATER', dueDate: '2026-10-25' },
      note: null,
      lines: [{ itemId: 'item-1', qty: 10, unitCost: 12000 }],
    });
  });

  it('builds a receipt paid at once with its method, supplier or not', () => {
    const paid = { ...later, mode: 'PAID' as const, method: 'BANK_TRANSFER' as const };
    expect(draftInput(draft({ payment: paid }))).toMatchObject({ payment: { mode: 'PAID', method: 'BANK_TRANSFER' } });
    expect(draftInput(draft({ payment: paid, supplierId: '' }))).toMatchObject({
      supplierId: null,
      payment: { mode: 'PAID', method: 'BANK_TRANSFER' },
    });
  });

  it('sends no payment while none is chosen, so an edit clears it', () => {
    expect(draftInput(draft({ payment: noPaymentDraft }))).toMatchObject({ payment: null });
  });

  it('sends no payment for a document that owes no money', () => {
    expect(draftInput(draft({ type: 'OUT' }))).toMatchObject({ payment: null });
    const free = [{ key: 'a', itemId: 'i', qtyText: '1', costText: '' }];
    expect(draftInput(draft({ lines: free, supplierId: '' }))).toMatchObject({ supplierId: null, payment: null });
  });

  it('refuses a payment later without a supplier and an empty document', () => {
    expect(draftInput(draft({ supplierId: '' }))).toBeNull();
    expect(draftInput(draft({ lines: [] }))).toBeNull();
  });

  it('reads a stored document back into the editor', () => {
    const stored = draftOf({
      id: 'd',
      code: 'PN-1',
      type: 'IN',
      status: 'DRAFT',
      supplierId: 'sup-1',
      documentDate: '2026-09-25',
      payment: { mode: 'LATER', method: null, dueDate: '2026-10-25' },
      total: 120000,
      note: null,
      voidReason: null,
      lines: [{ id: 'l', itemId: 'item-1', qty: 10, unitCost: 12000, lineTotal: 120000 }],
      createdBy: { type: 'STAFF', id: 'k' },
      postedBy: null,
      voidedBy: null,
      postedAt: null,
      voidedAt: null,
      createdAt: '2026-09-25T00:00:00Z',
      updatedAt: '2026-09-25T00:00:00Z',
    });
    expect(stored.payment).toEqual(later);
    expect(draftInput(stored)).toMatchObject({ payment: { mode: 'LATER', dueDate: '2026-10-25' } });
  });

  it('is refused exactly when the editor reports a problem to fix when saving a draft', () => {
    const line = (qtyText: string, costText = '', itemId = 'i', key = 'a') => ({ key, itemId, qtyText, costText });
    const drafts = [
      draft({}),
      draft({ supplierId: '' }),
      draft({ supplierId: '', payment: { ...later, mode: 'PAID' } }),
      draft({ payment: noPaymentDraft }),
      draft({ type: 'OUT' }),
      draft({ lines: [line('1')] }),
      draft({ lines: [line('1')], supplierId: '' }),
      draft({ lines: [line('0')] }),
      draft({ lines: [line('2', 'abc')] }),
      draft({ lines: [line('2', '', '')] }),
      draft({ type: 'ADJUST', lines: [line('-2')] }),
      draft({ type: 'STOCKTAKE', lines: [line('0'), line('3', '', 'i', 'b')] }),
      draft({ note: 'x'.repeat(501) }),
    ];
    for (const value of drafts)
      expect(Object.keys(inventoryDocumentFieldErrors(value, false)).length > 0, JSON.stringify(value)).toBe(
        draftInput(value) === null,
      );
  });
});
