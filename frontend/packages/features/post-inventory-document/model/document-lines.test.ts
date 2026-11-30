import { describe, expect, it } from 'vitest';
import { readDocumentLine, readDocumentLines } from './document-lines';

const line = (qtyText: string, costText = '', itemId = 'i', key = 'a') => ({ key, itemId, qtyText, costText });

describe('stock document lines', () => {
  it('reads a line with a blank cost as 0', () => {
    expect(readDocumentLine('IN', line(' 10 ', '12.000'))).toEqual({ line: { itemId: 'i', qty: 10, unitCost: 12000 } });
    expect(readDocumentLine('IN', line('2'))).toEqual({ line: { itemId: 'i', qty: 2, unitCost: 0 } });
  });

  it('says why a line cannot be read', () => {
    expect(readDocumentLine('IN', line('1', '', ''))).toEqual({ problem: { key: 'Chọn mặt hàng cho dòng này.' } });
    expect(readDocumentLine('IN', line('0'))).toEqual({ problem: { key: 'Nhập số lượng là số nguyên lớn hơn 0.' } });
    expect(readDocumentLine('ADJUST', line('0')).problem).toEqual({
      key: 'Nhập số lượng là số nguyên khác 0: số dương để tăng, số âm để giảm tồn.',
    });
    expect(readDocumentLine('STOCKTAKE', line('-1')).problem).toEqual({
      key: 'Nhập số lượng thực đếm là số nguyên từ 0.',
    });
    expect(readDocumentLine('IN', line('1.5')).problem).toEqual({ key: 'Nhập số lượng là số nguyên lớn hơn 0.' });
    expect(readDocumentLine('IN', line('2', 'abc')).problem).toEqual({
      key: 'Đơn giá không hợp lệ. Nhập số nguyên, không âm (VND) hoặc để trống.',
    });
    expect(readDocumentLine('ADJUST', line('-2')).line).toEqual({ itemId: 'i', qty: -2, unitCost: 0 });
  });

  it('keeps the readable lines, the problem of each other line, repeated stocktake items and the value', () => {
    const read = readDocumentLines('STOCKTAKE', [line('0'), line('3', '1000', 'i', 'b'), line('x', '', 'j', 'c')]);
    expect(read.lines).toEqual([
      { itemId: 'i', qty: 0, unitCost: 0 },
      { itemId: 'i', qty: 3, unitCost: 1000 },
    ]);
    expect([...read.problems.keys()]).toEqual(['c']);
    expect(read.duplicate).toBe(true);
    expect(read.total).toBe(3000);
  });
});
