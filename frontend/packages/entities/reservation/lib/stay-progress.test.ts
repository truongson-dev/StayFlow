import { describe, expect, it } from 'vitest';
import { stayProgress } from './stay-progress';

const now = Date.parse('2026-09-11T10:00:00Z');
const stay = (remaining: number, startsAt: string | null = new Date(now - 3600000).toISOString()) => ({
  id: 'stay',
  code: 'AB12CD34',
  roomId: 'room',
  startsAt,
  expiresAt: new Date(now + remaining).toISOString(),
});
describe('stay progress', () => {
  it.each([
    [86400001, 'day', 2],
    [86400000, 'hour', 24],
    [3600001, 'hour', 2],
    [3600000, 'minute', 60],
    [60001, 'minute', 2],
    [60000, 'soon', 0],
    [1, 'soon', 0],
    [0, 'expired', 0],
    [-1, 'expired', 0],
  ])('uses a single unit at %i ms remaining', (remaining, unit, count) => {
    expect(stayProgress(stay(remaining as number), now)).toMatchObject({ unit, count });
  });
  it('measures elapsed stay, clamps before arrival and after checkout', () => {
    expect(stayProgress(stay(3600000), now).progress).toBe(0.5);
    expect(stayProgress(stay(3600000, new Date(now + 60000).toISOString()), now).progress).toBe(0);
    expect(stayProgress(stay(-1), now).progress).toBe(1);
  });
  it('does not invent arrival for legacy reservations', () => {
    expect(stayProgress(stay(3600000, null), now).progress).toBeNull();
  });
});
