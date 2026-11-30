import type { Reservation } from '../model/reservation.schema';

/** Time left uses one unit, rounded up so an unfinished unit never displays zero. */
export function stayProgress(stay: Reservation, now: number) {
  const end = Date.parse(stay.expiresAt);
  const start = stay.startsAt ? Date.parse(stay.startsAt) : NaN;
  const remaining = Math.max(0, end - now);
  const progress =
    Number.isFinite(start) && end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : null;
  if (remaining === 0) return { progress, unit: 'expired' as const, count: 0 };
  if (remaining > 86400000) return { progress, unit: 'day' as const, count: Math.ceil(remaining / 86400000) };
  if (remaining > 3600000) return { progress, unit: 'hour' as const, count: Math.ceil(remaining / 3600000) };
  if (remaining > 60000) return { progress, unit: 'minute' as const, count: Math.ceil(remaining / 60000) };
  return { progress, unit: 'soon' as const, count: 0 };
}
