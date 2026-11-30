import { expect, it } from 'vitest';
import { contentColumnWidth } from './column-width';

it('sizes a column to its widest cell or header (B82, B101)', () => {
  expect(contentColumnWidth('Thành tiền', ['2.400.000 ₫', '12.345.678.900 ₫'])).toBeGreaterThanOrEqual(
    '12.345.678.900 ₫'.length * 8,
  );
  expect(contentColumnWidth('Trạng thái', ['0'])).toBeGreaterThanOrEqual('Trạng thái'.length * 8);
});

it('adds fixed chrome to the cell text and caps free text', () => {
  expect(contentColumnWidth('A', ['Chờ nhận phòng'], { extra: 28 })).toBe(
    contentColumnWidth('A', ['Chờ nhận phòng']) + 28,
  );
  expect(contentColumnWidth('Khách', ['Công ty TNHH Du lịch và Thương mại Rất Dài Ở Hà Nội'], { max: 240 })).toBe(240);
});

it('leaves room after a header for its "?" help', () => {
  const plain = contentColumnWidth('Doanh thu', ['1 ₫']);
  expect(contentColumnWidth('Doanh thu', ['1 ₫'], { help: true })).toBe(plain + 26);
  expect(contentColumnWidth('Doanh thu', ['1.234.567.890 ₫'], { help: true })).toBe(
    contentColumnWidth('Doanh thu', ['1.234.567.890 ₫']),
  );
});
