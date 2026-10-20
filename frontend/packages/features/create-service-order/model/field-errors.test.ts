import { expect, it, vi } from 'vitest';
import { serviceOrderFieldErrors } from './field-errors';

const water = [{ itemId: 'water', qty: 1 }];

it('accepts goods with valid quantities and short texts', () => {
  expect(serviceOrderFieldErrors({ items: water, itemsValid: true, customerName: 'An', note: 'Ít đá' })).toEqual({});
});

it('explains the charge target, the goods and the texts', () => {
  expect(serviceOrderFieldErrors({ items: [], itemsValid: false, target: 'reservation' })).toEqual({
    target: { key: 'Chọn phòng đang ở để tính tiền.' },
    items: { key: 'Thêm ít nhất một mặt hàng.' },
  });
  expect(
    serviceOrderFieldErrors({
      items: [...water, { itemId: 'tea', qty: 0 }],
      itemsValid: false,
      target: 'booking',
      customerName: 'x'.repeat(161),
      note: 'x'.repeat(501),
    }),
  ).toEqual({
    target: { key: 'Chọn đặt phòng đang ở để tính tiền.' },
    items: { key: 'Mỗi mặt hàng cần số lượng từ 1.' },
    customerName: { key: 'Tối đa {0} ký tự.', values: [160] },
    note: { key: 'Ghi chú tối đa 500 ký tự.' },
  });
  const many = Array.from({ length: 101 }, (_, i) => ({ itemId: `item-${i}`, qty: 1 }));
  expect(serviceOrderFieldErrors({ items: many, itemsValid: true }).items).toEqual({
    key: 'Tối đa {0} mặt hàng.',
    values: [100],
  });
});

it('refuses a line the catalog cannot price, which the schema accepts', () => {
  expect(serviceOrderFieldErrors({ items: water, itemsValid: false })).toEqual({
    items: { key: 'Mỗi mặt hàng cần số lượng từ 1.' },
  });
});

it('places every schema refusal of the form on a field', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const drafts = [
    { items: [] },
    { items: [{ itemId: '', qty: 1 }] },
    { items: [{ itemId: 'water', qty: 1.5 }] },
    { items: Array.from({ length: 101 }, (_, i) => ({ itemId: `item-${i}`, qty: 1 })) },
    { items: water, customerName: 'x'.repeat(161) },
    { items: water, note: 'x'.repeat(501) },
  ];
  for (const draft of drafts)
    expect(Object.keys(serviceOrderFieldErrors({ ...draft, itemsValid: true })).length).toBeGreaterThan(0);
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});
