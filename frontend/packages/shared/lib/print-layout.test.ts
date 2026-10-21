import { describe, expect, it } from 'vitest';
import { fitPrintImage } from './print-layout';

describe('print image sizing', () => {
  it('fits a tall receipt on one A6 page without clipping or distortion', () => {
    const result = fitPrintImage(307, 700, { width: 105, height: 148 });
    expect(result.pageWidth).toBe(105);
    expect(result.pageHeight).toBe(148);
    expect(result.height).toBe(140);
    expect(result.width / result.height).toBeCloseTo(307 / 700);
    expect(result.x).toBeGreaterThanOrEqual(4);
  });
  it('extends an 80mm roll to fit the complete receipt', () => {
    const result = fitPrintImage(300, 600, { width: 80 });
    expect(result).toEqual({ pageWidth: 80, pageHeight: 152, width: 72, height: 144, x: 4, y: 4 });
  });
  it('rejects missing layout or paper too small for its margins', () => {
    expect(() => fitPrintImage(0, 100, { width: 80 })).toThrow();
    expect(() => fitPrintImage(100, 100, { width: 8 })).toThrow();
    expect(() => fitPrintImage(100, 100, { width: 80, height: NaN })).toThrow();
  });
});
