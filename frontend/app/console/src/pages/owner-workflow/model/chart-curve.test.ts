import { describe, expect, it } from 'vitest';
import { areaPath, smoothPath } from './chart-curve';

const numbers = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe('smoothPath', () => {
  it('draws nothing without points and a bare move for one', () => {
    expect(smoothPath([])).toBe('');
    expect(smoothPath([{ x: 4, y: 9 }])).toBe('M4,9');
  });

  it('passes through every point', () => {
    const path = smoothPath([
      { x: 0, y: 10 },
      { x: 10, y: 4 },
      { x: 20, y: 8 },
    ]);
    expect(path.startsWith('M0,10C')).toBe(true);
    expect(path).toContain(' 10,4C');
    expect(path.endsWith(' 20,8')).toBe(true);
  });

  it('never leaves the range of its points, so a flat step stays flat', () => {
    const path = smoothPath([
      { x: 0, y: 50 },
      { x: 10, y: 50 },
      { x: 20, y: 10 },
      { x: 30, y: 10 },
    ]);
    const ys = numbers(path).filter((_, index) => index % 2 === 1);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(10);
    expect(Math.max(...ys)).toBeLessThanOrEqual(50);
  });
});

describe('areaPath', () => {
  it('closes the curve down to the baseline', () => {
    const path = areaPath(
      [
        { x: 0, y: 5 },
        { x: 10, y: 7 },
      ],
      20,
    );
    expect(path.endsWith('L10,20L0,20Z')).toBe(true);
  });
});
