import { expect, it, vi } from 'vitest';
import { orderEditFieldErrors, stockFieldErrors } from './field-errors';

const removed = [{ itemId: 'water', name: 'Nước', qty: 2 }];

it('accepts a disposition that adds up, with its reason', () => {
  expect(
    stockFieldErrors({
      removed,
      draft: { water: { returnedQty: '1', consumedQty: '1', wastedQty: '0' } },
      reason: 'Khách trả lại',
      reasonRequired: false,
    }),
  ).toEqual({});
  expect(stockFieldErrors({ removed: [], draft: {}, reason: '', reasonRequired: false })).toEqual({});
});

it('reports quantities that do not add up and the missing or long reason', () => {
  expect(
    stockFieldErrors({
      removed,
      draft: { water: { returnedQty: '1', consumedQty: '', wastedQty: '0' } },
      reason: '',
      reasonRequired: false,
    }),
  ).toEqual({
    stock: { key: 'Số hàng xử lý chưa khớp: nhập cả ba số, tổng phải bằng số lượng giảm.' },
    reason: { key: 'Nhập lý do.' },
  });
  expect(stockFieldErrors({ removed: [], draft: {}, reason: 'x'.repeat(501), reasonRequired: true })).toEqual({
    reason: { key: 'Lý do tối đa 500 ký tự.' },
  });
});

it('explains the goods and the note of an edit', () => {
  const water = [{ itemId: 'water', qty: 1 }];
  expect(orderEditFieldErrors({ items: water, itemsValid: true, note: 'Ít đá' })).toEqual({});
  expect(orderEditFieldErrors({ items: [], itemsValid: false, note: 'x'.repeat(501) })).toEqual({
    items: { key: 'Thêm ít nhất một mặt hàng.' },
    note: { key: 'Ghi chú tối đa 500 ký tự.' },
  });
  expect(orderEditFieldErrors({ items: [{ itemId: 'water', qty: 0 }], itemsValid: false, note: '' }).items).toEqual({
    key: 'Mỗi mặt hàng cần số lượng từ 1.',
  });
  expect(orderEditFieldErrors({ items: water, itemsValid: false, note: '' }).items).toEqual({
    key: 'Mỗi mặt hàng cần số lượng từ 1.',
  });
});

it('places every schema refusal of the edit and the disposition on a field', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const edits = [
    { items: [] },
    { items: [{ itemId: '', qty: 1 }] },
    { items: [{ itemId: 'water', qty: 1.5 }] },
    { items: Array.from({ length: 101 }, (_, i) => ({ itemId: `item-${i}`, qty: 1 })) },
    { items: [{ itemId: 'water', qty: 1 }], note: 'x'.repeat(501) },
  ];
  for (const edit of edits)
    expect(Object.keys(orderEditFieldErrors({ note: '', ...edit, itemsValid: true })).length).toBeGreaterThan(0);
  const dispositions = [
    { draft: { water: { returnedQty: 'a', consumedQty: '1', wastedQty: '1' } }, reason: 'Trả' },
    { draft: { water: { returnedQty: '0', consumedQty: '0', wastedQty: '0' } }, reason: 'Trả' },
    { draft: { water: { returnedQty: '2', consumedQty: '0', wastedQty: '0' } }, reason: ' ' },
    { draft: { water: { returnedQty: '2', consumedQty: '0', wastedQty: '0' } }, reason: 'x'.repeat(501) },
  ];
  for (const disposition of dispositions)
    expect(Object.keys(stockFieldErrors({ removed, ...disposition, reasonRequired: false })).length).toBeGreaterThan(0);
  expect(stockFieldErrors({ removed: [], draft: {}, reason: ' ', reasonRequired: true })).toEqual({
    reason: { key: 'Nhập lý do.' },
  });
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});
