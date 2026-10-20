import { describe, expect, it } from 'vitest';
import { RING_STROKE, clampShare, ringDash, ringGeometry } from './countdown-ring';

describe('countdown ring geometry', () => {
  it('holds a share to 0..1 and reads a missing number as nothing', () => {
    expect(clampShare(0.4)).toBe(0.4);
    expect(clampShare(-0.2)).toBe(0);
    expect(clampShare(3)).toBe(1);
    expect(clampShare(Number.NaN)).toBe(0);
    expect(clampShare(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it('keeps the stroke inside the square so the round cap is never cut off', () => {
    const { center, radius, circumference } = ringGeometry(150);
    expect(center).toBe(75);
    expect(radius + RING_STROKE / 2).toBe(75);
    expect(circumference).toBeCloseTo(2 * Math.PI * radius);
    expect(ringGeometry(4).radius).toBe(0);
  });

  it('paints the used share clockwise from the start and nothing when none is used', () => {
    const { circumference } = ringGeometry(150);
    const half = ringDash(0.5, circumference)!;
    expect(half.dash).toBeCloseTo(circumference / 2);
    expect(half.dash + half.gap).toBeCloseTo(circumference);
    expect(ringDash(0, circumference)).toBeNull();
    expect(ringDash(-1, circumference)).toBeNull();
    expect(ringDash(Number.NaN, circumference)).toBeNull();
    expect(ringDash(2, circumference)).toEqual({ dash: circumference, gap: 0 });
  });
});
