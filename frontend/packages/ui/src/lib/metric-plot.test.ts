import { describe, expect, it } from 'vitest';
import { metricPlot } from './metric-plot';
const points = (...values: (number | null)[]) =>
  values.map((value, index) => ({ key: String(index), label: String(index), value }));
describe('metric plot', () => {
  it('places negative and positive values on opposite sides of the zero baseline', () => {
    const plot = metricPlot(points(-10, 0, 30));
    expect(plot.min).toBe(-10);
    expect(plot.max).toBe(30);
    expect(plot.positions[0]?.y).toBeGreaterThan(plot.zero);
    expect(plot.positions[1]?.y).toBe(plot.zero);
    expect(plot.positions[2]?.y).toBeLessThan(plot.zero);
  });
  it('breaks the line at unknown points rather than interpolating or making them zero', () => {
    const plot = metricPlot(points(3, null, 8));
    expect(plot.positions[1]).toBeNull();
    expect(plot.path.match(/M/g)).toHaveLength(2);
    expect(plot.path).not.toContain('L');
  });
  it('keeps flat zero series and single points finite', () => {
    for (const input of [points(0), points(0, 0), points(-5)]) {
      const plot = metricPlot(input);
      expect(plot.path).not.toMatch(/NaN|Infinity/);
      expect(plot.max - plot.min).toBeGreaterThan(0);
    }
  });
  it('treats non-finite data as gaps and handles all missing data', () => {
    const plot = metricPlot(points(null, Number.NaN, Infinity));
    expect(plot.positions).toEqual([null, null, null]);
    expect(plot.path).toBe('');
  });
});
