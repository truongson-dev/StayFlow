import type { CashShift } from '@repo/entities/cash-shift';

export type CashShiftVariance =
  { kind: 'open' } | { kind: 'match' } | { kind: 'short'; amount: number } | { kind: 'over'; amount: number };

/** What the count said against what the drawer should hold: a shift still open has no count yet. */
export function cashShiftVariance(shift: Pick<CashShift, 'variance'>): CashShiftVariance {
  const variance = shift.variance;
  if (variance === null) return { kind: 'open' };
  if (variance === 0) return { kind: 'match' };
  return variance < 0 ? { kind: 'short', amount: -variance } : { kind: 'over', amount: variance };
}
