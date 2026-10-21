import { zonedDate, zonedTime } from '@repo/shared/lib';

const QUARTER = 15;
const DAY_MINUTES = 24 * 60;

function minutesOf(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function timeOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/**
 * B86: the check-in time a new booking for [date] starts with (`HH:mm`). Another date takes the standard check-in of
 * `stay.check_in_out`; today takes the later of that and now rounded up to the next quarter hour, so a booking made
 * after the standard time does not start in the past. Should rounding run past midnight, the current minute is kept
 * (the backend accepts a check-in up to 15 minutes in the past).
 */
export function defaultCheckInTime(
  date: string,
  standardCheckIn: string,
  now: string | number | Date,
  timeZone: string,
): string {
  if (date !== zonedDate(now, timeZone)) return standardCheckIn;
  const current = minutesOf(zonedTime(now, timeZone));
  const rounded = Math.ceil(current / QUARTER) * QUARTER;
  const earliest = rounded < DAY_MINUTES ? rounded : current;
  return minutesOf(standardCheckIn) >= earliest ? standardCheckIn : timeOf(earliest);
}
