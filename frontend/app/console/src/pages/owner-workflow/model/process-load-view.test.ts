import { describe, expect, it } from 'vitest';
import { barTooltip, labelEvery, loadBars, peakBar, peakSummary } from './process-load-view';

const t = (key: string, ...values: unknown[]) =>
  values.reduce<string>((text, value, i) => text.replace(`{${i}}`, String(value)), key);
const hour = (h: number, parts: Partial<Record<'good' | 'watch' | 'warn' | 'bad' | 'none', number>> = {}) => ({
  hour: h,
  good: 0,
  watch: 0,
  warn: 0,
  bad: 0,
  none: 0,
  ...parts,
});

describe('loadBars', () => {
  it('always gives the 24 hours of the day, empty ones included, and no peak without cases', () => {
    const bars = loadBars([]);
    expect(bars.map((bar) => bar.hour)).toEqual(Array.from({ length: 24 }, (_, i) => i));
    expect(bars.every((bar) => bar.total === 0 && bar.parts.length === 0 && bar.scale === 0)).toBe(true);
    expect(peakBar(bars)).toBeUndefined();
  });

  it('totals an hour across its tones and lists only the tones that have cases', () => {
    const bar = loadBars([hour(9, { good: 2, warn: 1, none: 3 })])[9];
    expect(bar?.total).toBe(6);
    expect(bar?.parts).toEqual([
      { tone: 'good', count: 2 },
      { tone: 'warn', count: 1 },
      { tone: 'none', count: 3 },
    ]);
  });

  it('scales every bar against the busiest hour', () => {
    const bars = loadBars([hour(8, { good: 2 }), hour(9, { good: 4 }), hour(10, { bad: 1 })]);
    expect(bars.slice(8, 11).map((bar) => bar.scale)).toEqual([0.5, 1, 0.25]);
    expect(bars[0]?.scale).toBe(0);
  });

  it('keeps the hours without cases as empty bars in hour order', () => {
    const bars = loadBars([hour(14, { good: 1 }), hour(3), hour(7, { watch: 2 })]);
    expect(bars).toHaveLength(24);
    expect(bars.filter((bar) => bar.total > 0).map((bar) => bar.hour)).toEqual([7, 14]);
    expect(bars[3]?.total).toBe(0);
  });

  it('leaves out an hour outside the day', () => {
    const bars = loadBars([hour(24, { good: 5 }), hour(-1, { good: 5 })]);
    expect(bars.every((bar) => bar.total === 0)).toBe(true);
  });
});

describe('peakBar', () => {
  it('picks the busiest hour', () => {
    expect(peakBar(loadBars([hour(8, { good: 2 }), hour(9, { good: 5 })]))?.hour).toBe(9);
  });

  it('takes the earliest hour among those tied', () => {
    expect(peakBar(loadBars([hour(15, { good: 4 }), hour(9, { bad: 4 }), hour(11, { good: 4 })]))?.hour).toBe(9);
  });

  it('never picks an empty hour', () => {
    expect(peakBar(loadBars([hour(22, { good: 1 })]))?.hour).toBe(22);
  });
});

describe('wording', () => {
  it('names the peak hour as a span with its cases', () => {
    const peak = peakBar(loadBars([hour(9, { good: 12 })]))!;
    expect(peakSummary(peak, t)).toBe('Cao điểm: 9–10h, 12 lượt');
  });

  it('says the tooltip without the parts that have no case', () => {
    const bar = loadBars([hour(9, { good: 10, warn: 2 })])[9];
    expect(barTooltip(bar!, t)).toBe('9h: 12 lượt — đúng hạn 10, chậm 2');
    const all = loadBars([hour(10, { good: 1, watch: 1, warn: 1, bad: 1, none: 1 })])[10];
    expect(barTooltip(all!, t)).toBe('10h: 5 lượt — đúng hạn 1, sắp trễ 1, chậm 1, rất chậm 1, chưa có chuẩn 1');
  });
});

describe('labelEvery', () => {
  it('labels every bar while they fit and thins the labels as they crowd', () => {
    expect(labelEvery(1)).toBe(1);
    expect(labelEvery(8)).toBe(1);
    expect(labelEvery(9)).toBe(2);
    expect(labelEvery(24)).toBe(3);
  });
});
