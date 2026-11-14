import { describe, expect, it } from 'vitest';
import { formatRoomRevenue } from './format-room-revenue';

describe('room revenue formatting', () => {
  it('uses comma grouping and an explicit đồng suffix', () => {
    expect(formatRoomRevenue(15_500_000)).toBe('15,500,000 đ');
  });

  it('shows a numeric zero when revenue data is unavailable', () => {
    expect(formatRoomRevenue(null)).toBe('0 đ');
    expect(formatRoomRevenue(undefined)).toBe('0 đ');
  });
});
