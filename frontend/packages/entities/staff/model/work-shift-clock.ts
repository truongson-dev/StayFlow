import type { WorkShift } from './staff.schema';

/** Share of the shift already used, 0..1: nothing before it starts, everything once it is over or has no length. */
export function workShiftElapsedShare(
  shift: Pick<WorkShift, 'startedAt' | 'expectedEndAt'>,
  remainingMs: number,
): number {
  const length = Date.parse(shift.expectedEndAt) - Date.parse(shift.startedAt);
  if (!(length > 0) || !Number.isFinite(remainingMs)) return 1;
  return Math.min(1, Math.max(0, 1 - remainingMs / length));
}

/** Time left as HH:MM, rounded up to the minute so the last minute reads 00:01 rather than 00:00. */
export function formatWorkShiftRemaining(remainingMs: number): string {
  const minutes = Math.max(0, Math.ceil(remainingMs / 60000));
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
