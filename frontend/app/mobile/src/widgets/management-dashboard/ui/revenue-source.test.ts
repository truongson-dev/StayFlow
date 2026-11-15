import { describe, expect, it } from 'vitest';
import {
  buildAreaPath,
  buildSmoothPath,
  buildSourceDailyPoints,
  calculateNiceTicks,
  formatCompactMoney,
} from './revenue-source';

describe('revenue source utilities', () => {
  it('builds empty path for empty points', () => {
    expect(buildSmoothPath([])).toBe('');
    expect(buildAreaPath([], 100)).toBe('');
  });

  it('builds simple move command for single point', () => {
    expect(buildSmoothPath([{ x: 50, y: 30 }])).toBe('M 50.0 30.0');
    expect(buildAreaPath([{ x: 50, y: 30 }], 100)).toBe('');
  });

  it('builds smooth cubic bezier curve for multiple points', () => {
    const points = [
      { x: 10, y: 80 },
      { x: 50, y: 40 },
      { x: 90, y: 20 },
    ];
    const path = buildSmoothPath(points);
    expect(path).toContain('M 10.0 80.0');
    expect(path).toContain('C');
    expect(path).toContain('90.0 20.0');
  });

  it('builds closed area path for fill under curve', () => {
    const points = [
      { x: 10, y: 80 },
      { x: 50, y: 40 },
      { x: 90, y: 20 },
    ];
    const area = buildAreaPath(points, 120);
    expect(area).toContain('L 90.0 120.0 L 10.0 120.0 Z');
  });

  it('builds daily points with walkin and direct revenue across dates', () => {
    const points = buildSourceDailyPoints({
      start: '2026-11-10',
      end: '2026-11-16',
      walkinTotal: 7_000_000,
      directTotal: 14_000_000,
      dateLocale: 'vi-VN',
    });

    expect(points.length).toBe(7);
    expect(points[0]?.date).toBe('2026-11-10');
    expect(points[6]?.date).toBe('2026-11-16');
    const totalWalkin = points.reduce((sum, p) => sum + p.walkin, 0);
    const totalDirect = points.reduce((sum, p) => sum + p.direct, 0);
    expect(totalWalkin).toBeCloseTo(7_000_000, -3);
    expect(totalDirect).toBeCloseTo(14_000_000, -3);
  });

  it('calculates nice clean ticks and formats compact money correctly', () => {
    const ticks = calculateNiceTicks(1_000_000_000);
    expect(ticks[0]).toBe(0);
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(1_000_000_000);

    expect(formatCompactMoney(0)).toBe('0');
    expect(formatCompactMoney(500_000)).toBe('500 K');
    expect(formatCompactMoney(200_000_000)).toBe('200 Tr');
    expect(formatCompactMoney(1_000_000_000)).toBe('1 T');
    expect(formatCompactMoney(1_200_000_000)).toBe('1.20 T');
  });
});
