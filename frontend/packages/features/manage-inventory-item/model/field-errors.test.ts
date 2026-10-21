import { describe, expect, it, vi } from 'vitest';
import { inventoryItemFieldErrors } from './field-errors';

const goods = {
  name: 'Nước suối',
  type: 'GOODS' as const,
  group: 'FNB' as const,
  unit: 'chai',
  priceText: '10000',
  price: 10000,
  hasVat: true,
  lowThreshold: 0,
};

describe('inventory item field errors', () => {
  it('accepts a complete draft', () => {
    expect(inventoryItemFieldErrors(goods)).toEqual({});
  });

  it('asks goods for a unit while a service keeps the backend default', () => {
    for (const unit of ['', '   ']) {
      expect(inventoryItemFieldErrors({ ...goods, unit })).toEqual({ unit: { key: 'Nhập đơn vị tính.' } });
      expect(inventoryItemFieldErrors({ ...goods, type: 'SERVICE', unit })).toEqual({});
    }
  });

  it('says how to fix each problem, in field order', () => {
    const errors = inventoryItemFieldErrors({ ...goods, name: ' ', priceText: 'abc', price: null, lowThreshold: null });
    expect(Object.keys(errors)).toEqual(['name', 'price', 'lowThreshold']);
    expect(errors.name).toEqual({ key: 'Nhập tên mặt hàng.' });
    expect(errors.price).toEqual({ key: 'Số tiền không hợp lệ. Nhập số nguyên, không âm (VND).' });
    expect(errors.lowThreshold).toEqual({ key: 'Nhập số nguyên từ 0.' });
    expect(inventoryItemFieldErrors({ ...goods, priceText: '', price: null }).price).toEqual({
      key: 'Nhập giá bán của mặt hàng.',
    });
  });

  it('names the length limits the request schema refuses', () => {
    const errors = inventoryItemFieldErrors({ ...goods, name: 'a'.repeat(161), unit: 'b'.repeat(41) });
    expect(errors.name).toEqual({ key: 'Tối đa {0} ký tự.', values: [160] });
    expect(errors.unit).toEqual({ key: 'Tối đa {0} ký tự.', values: [40] });
    expect(inventoryItemFieldErrors({ ...goods, name: 'a'.repeat(160), unit: 'b'.repeat(40) })).toEqual({});
  });

  it('ignores the low stock threshold of a service', () => {
    expect(inventoryItemFieldErrors({ ...goods, type: 'SERVICE', lowThreshold: null })).toEqual({});
  });

  it('places every refusal of the editor input on a field', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const drafts = [
      { ...goods, name: '' },
      { ...goods, name: 'a'.repeat(161) },
      { ...goods, unit: 'b'.repeat(41) },
      { ...goods, unit: ' ' },
      { ...goods, priceText: '', price: null },
      { ...goods, price: -1 },
      { ...goods, price: 1.5 },
    ];
    for (const draft of drafts) expect(Object.keys(inventoryItemFieldErrors(draft)).length).toBeGreaterThan(0);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
