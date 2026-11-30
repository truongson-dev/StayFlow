import { describe, expect, it } from 'vitest';
import type { Debt } from '@repo/entities/debt';
import {
  agingOf,
  contactAfterSupplierChange,
  createDebtFilterState,
  debtFilterReducer,
  debtOrigin,
  sortDebts,
} from './debt-view';

const debt = (id: string, status: Debt['status'], dueDate: string | null, createdAt: string): Debt => ({
  id,
  code: id,
  kind: 'AP',
  supplierId: null,
  bookingId: null,
  sourceType: null,
  sourceId: null,
  partyName: 'Party',
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  total: 100,
  settled: 0,
  remaining: 100,
  dueDate,
  status,
  agingBucket: 'current',
  note: null,
  version: 0,
  createdAt,
  updatedAt: createdAt,
});

describe('debt view', () => {
  it('keeps the selected payable inside the unsettled preset and restores ordinary filters through history', () => {
    let state = createDebtFilterState(true);
    state = debtFilterReducer(state, { type: 'kind', kind: 'AP' });
    expect(state).toMatchObject({ visible: { kind: 'AP', status: 'UNSETTLED' }, preset: true });

    state = debtFilterReducer(state, { type: 'status', status: '' });
    expect(state).toEqual({
      visible: { kind: 'AP', status: '' },
      ordinary: { kind: 'AP', status: '' },
      preset: false,
    });
    state = debtFilterReducer(state, { type: 'preset', active: true });
    expect(state.visible).toEqual({ kind: '', status: 'UNSETTLED' });
    state = debtFilterReducer(state, { type: 'preset', active: false });
    expect(state.visible).toEqual({ kind: 'AP', status: '' });
  });

  it('keeps the direct-menu defaults and ordinary user choices independent of the Dashboard preset', () => {
    let state = createDebtFilterState(false);
    expect(state.visible).toEqual({ kind: 'AR', status: '' });
    state = debtFilterReducer(state, { type: 'kind', kind: 'AP' });
    state = debtFilterReducer(state, { type: 'status', status: 'PARTIAL' });
    expect(state).toEqual({
      visible: { kind: 'AP', status: 'PARTIAL' },
      ordinary: { kind: 'AP', status: 'PARTIAL' },
      preset: false,
    });
  });

  it('names the folio a receivable came from, with its booking note', () => {
    const translate = (key: string) => `[${key}]`;
    const folio = {
      ...debt('d', 'OPEN', null, '2026-10-04T00:00:00Z'),
      sourceType: 'FOLIO_PAYMENT',
      note: 'BK-1 · AG-9',
    };
    expect(debtOrigin(folio, translate)).toBe('[Từ hóa đơn lưu trú] · BK-1 · AG-9');
    expect(debtOrigin({ ...folio, note: null }, translate)).toBe('[Từ hóa đơn lưu trú]');
    expect(debtOrigin(debt('m', 'OPEN', null, '2026-10-04T00:00:00Z'), translate)).toBeNull();
    expect(debtOrigin({ ...folio, sourceType: 'SOMETHING_NEW' }, translate)).toBeNull();
  });

  describe('contact after the payable picks a supplier', () => {
    const none = { contactName: '', contactPhone: '', contactEmail: '' };
    const first = { phone: '0905 111 111', email: 'a@one.vn' };
    const second = { phone: '0905 222 222', email: null };

    it('fills the empty phone and email from the supplier and never the person', () => {
      expect(contactAfterSupplierChange(none, undefined, first)).toEqual({
        contactName: '',
        contactPhone: '0905 111 111',
        contactEmail: 'a@one.vn',
      });
      expect(contactAfterSupplierChange({ ...none, contactName: 'Anh Minh' }, undefined, first).contactName).toBe(
        'Anh Minh',
      );
    });

    it('keeps what the user typed when the supplier changes', () => {
      const typed = { contactName: 'Anh Minh', contactPhone: '0911 000 000', contactEmail: 'minh@abc.vn' };
      expect(contactAfterSupplierChange(typed, undefined, first)).toEqual(typed);
      expect(contactAfterSupplierChange(typed, first, second)).toEqual(typed);
    });

    it('follows the supplier while the values are unedited and clears what no longer applies', () => {
      const filled = contactAfterSupplierChange(none, undefined, first);
      expect(contactAfterSupplierChange(filled, first, second)).toEqual({
        contactName: '',
        contactPhone: '0905 222 222',
        contactEmail: '',
      });
      expect(contactAfterSupplierChange(filled, first, undefined)).toEqual(none);
    });

    it('keeps only the part the user edited and refreshes the other', () => {
      const filled = contactAfterSupplierChange(none, undefined, first);
      expect(contactAfterSupplierChange({ ...filled, contactPhone: '0905 111 112' }, first, second)).toEqual({
        contactName: '',
        contactPhone: '0905 111 112',
        contactEmail: '',
      });
    });
  });

  it('orders the aging buckets of a kind and owes zero for a kind the summary omits', () => {
    const summary = {
      asOf: '2026-09-25',
      items: [
        {
          kind: 'AP' as const,
          totalRemaining: 500,
          buckets: { current: 200, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 300 },
        },
      ],
    };
    expect(agingOf(summary, 'AP')).toEqual({
      totalRemaining: 500,
      buckets: [
        { bucket: 'current', amount: 200 },
        { bucket: '1-30', amount: 0 },
        { bucket: '31-60', amount: 0 },
        { bucket: '61-90', amount: 0 },
        { bucket: '90+', amount: 300 },
      ],
    });
    expect(agingOf(summary, 'AR').totalRemaining).toBe(0);
  });

  it('lists owed debts by due date before settled ones', () => {
    const rows = sortDebts([
      debt('settled', 'SETTLED', '2026-01-01', '2026-09-20T00:00:00Z'),
      debt('undated', 'OPEN', null, '2026-09-21T00:00:00Z'),
      debt('late', 'PARTIAL', '2026-08-01', '2026-09-01T00:00:00Z'),
      debt('soon', 'OPEN', '2026-10-01', '2026-09-22T00:00:00Z'),
    ]);
    expect(rows.map((row) => row.id)).toEqual(['late', 'soon', 'undated', 'settled']);
  });
});
