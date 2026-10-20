import { describe, expect, it } from 'vitest';
import { noPaymentDraft } from './document-payment';
import { inventoryDocumentFieldErrors, inventoryDocumentFieldOrder, voidDocumentFieldErrors } from './field-errors';

const receipt = {
  type: 'IN' as const,
  supplierId: 'sup-1',
  payment: { ...noPaymentDraft, mode: 'PAID' as const },
  note: '',
  lines: [{ key: 'a', itemId: 'item-1', qtyText: '10', costText: '12.000' }],
};

describe('inventory document field errors', () => {
  it('accepts a receipt with readable lines', () => {
    expect(inventoryDocumentFieldErrors(receipt, true)).toEqual({});
  });

  it('reports each unreadable line on that line', () => {
    const errors = inventoryDocumentFieldErrors(
      {
        ...receipt,
        lines: [
          { key: 'a', itemId: '', qtyText: '', costText: '' },
          { key: 'b', itemId: 'i', qtyText: '0', costText: '' },
          { key: 'c', itemId: 'i', qtyText: '2', costText: '-1' },
        ],
      },
      true,
    );
    expect(errors).toEqual({
      'line.a': { key: 'Chọn mặt hàng cho dòng này.' },
      'line.b': { key: 'Nhập số lượng là số nguyên lớn hơn 0.' },
      'line.c': { key: 'Đơn giá không hợp lệ. Nhập số nguyên, không âm (VND) hoặc để trống.' },
    });
    expect(
      inventoryDocumentFieldErrors(
        { ...receipt, type: 'ADJUST', lines: [{ key: 'a', itemId: 'i', qtyText: '-2', costText: '' }] },
        true,
      ),
    ).toEqual({});
  });

  it('refuses a stocktake that counts an item twice and a long note', () => {
    const repeated = [
      { key: 'a', itemId: 'i', qtyText: '0', costText: '' },
      { key: 'b', itemId: 'i', qtyText: '3', costText: '' },
    ];
    expect(Object.keys(inventoryDocumentFieldErrors({ ...receipt, type: 'STOCKTAKE', lines: repeated }, true))).toEqual(
      ['lines'],
    );
    expect(Object.keys(inventoryDocumentFieldErrors({ ...receipt, note: 'x'.repeat(501) }, true))).toEqual(['note']);
  });

  it('asks a receipt with money how it was paid only when it is posted', () => {
    const undecided = { ...receipt, payment: noPaymentDraft };
    expect(inventoryDocumentFieldErrors(undecided, true)).toEqual({
      payment: { key: 'Chọn Đã trả hoặc Trả sau để nhập kho.' },
    });
    expect(inventoryDocumentFieldErrors(undecided, false)).toEqual({});
  });

  it('records no payment for a receipt worth 0 or a document that is not a receipt', () => {
    const free = [{ key: 'a', itemId: 'i', qtyText: '1', costText: '' }];
    const undecided = { ...receipt, payment: noPaymentDraft, lines: free };
    expect(inventoryDocumentFieldErrors(undecided, true)).toEqual({});
    expect(
      inventoryDocumentFieldErrors(
        { ...undecided, payment: { ...noPaymentDraft, mode: 'LATER' }, supplierId: '' },
        true,
      ),
    ).toEqual({});
    expect(inventoryDocumentFieldErrors({ ...receipt, type: 'OUT', payment: noPaymentDraft }, true)).toEqual({});
  });

  it('owes a supplier for a receipt paid later but not for one paid at once', () => {
    const later = { ...receipt, payment: { ...noPaymentDraft, mode: 'LATER' as const }, supplierId: '' };
    const refused = { supplierId: { key: 'Trả sau cần nhà cung cấp. Chọn nhà cung cấp hoặc chuyển sang Đã trả.' } };
    expect(inventoryDocumentFieldErrors(later, true)).toEqual(refused);
    expect(inventoryDocumentFieldErrors(later, false)).toEqual(refused);
    expect(inventoryDocumentFieldErrors({ ...later, supplierId: 'sup-1' }, true)).toEqual({});
    expect(inventoryDocumentFieldErrors({ ...receipt, supplierId: '' }, true)).toEqual({});
  });

  it('keeps a blank or exactly 500-character note', () => {
    expect(inventoryDocumentFieldErrors({ ...receipt, note: '   ' }, true)).toEqual({});
    expect(inventoryDocumentFieldErrors({ ...receipt, note: 'x'.repeat(500) }, true)).toEqual({});
  });

  it('orders the supplier before the lines, then the list, the payment and the note', () => {
    expect(inventoryDocumentFieldOrder([{ key: 'a' }, { key: 'b' }])).toEqual([
      'supplierId',
      'line.a',
      'line.b',
      'lines',
      'payment',
      'note',
    ]);
  });
});

describe('void document field errors', () => {
  it('requires a reason', () => {
    expect(voidDocumentFieldErrors({ reason: ' ' })).toEqual({ reason: { key: 'Nhập lý do hủy phiếu.' } });
    expect(voidDocumentFieldErrors({ reason: 'Nhập nhầm' })).toEqual({});
  });

  it('names the length limit of the reason the request schema refuses', () => {
    expect(voidDocumentFieldErrors({ reason: 'x'.repeat(501) })).toEqual({
      reason: { key: 'Tối đa {0} ký tự.', values: [500] },
    });
    expect(voidDocumentFieldErrors({ reason: 'x'.repeat(500) })).toEqual({});
  });
});
