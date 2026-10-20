import type { RatePlan } from '@repo/entities/booking';
import { addDays, zonedInstant } from '@repo/shared/lib';

/** Why a walk-in departure cannot be used yet: no valid time, or a moment already past. */
export type DepartureProblem = 'missing' | 'past';

/**
 * The walk-in check-out instant on the hotel clock, and why it is unusable, if it is. Availability is asked only
 * for a usable departure, so a past one must be explained instead of waiting for rooms (B60).
 */
export function walkInDeparture(
  date: string,
  time: string,
  timeZone: string,
  now: number,
): { checkOut: string; problem: DepartureProblem | null } {
  const checkOut = /^\d{2}:\d{2}$/.test(time) ? zonedInstant(date, time, timeZone) : '';
  if (!checkOut) return { checkOut, problem: 'missing' };
  return { checkOut, problem: Date.parse(checkOut) > now ? null : 'past' };
}

/**
 * CI-06: the departure a rate plan starts from. An HOUR stay leaves today at a time the desk enters; a DAY or
 * OVERNIGHT stay leaves on the declared group's date (else tomorrow) at the hotel's standard check-out time.
 */
export function walkInDefaultDeparture(
  plan: RatePlan,
  groupDate: string | undefined,
  today: string,
  standardCheckOut: string,
): { date: string; time: string } {
  if (plan === 'HOUR') return { date: today, time: '' };
  return { date: groupDate ?? addDays(today, 1), time: standardCheckOut };
}
