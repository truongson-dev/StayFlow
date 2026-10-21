import type { OverdueStay } from './booking.schema';

/** What the checkout shows of a stay left on past its check-out: the nights, the late hours after them, their total. */
export interface OverdueStayLines {
  nights: { date: string; amount: number | null }[];
  /** The lateness left after the nights; null when there is none or the surcharge is zero. */
  late: { hours: number; minutes: number; amount: number | null } | null;
  /** Null while any amount is hidden (no `billing.folio.read`, decision I9). */
  total: number | null;
}

/** The structural part of an overdue stay the lines need, so a booking room and a reservation preview share it. */
export type OverdueStayInput = Pick<
  OverdueStay,
  'scheduledCheckOut' | 'departureAt' | 'lateMinutes' | 'lateAmount' | 'nights'
>;

/**
 * The checkout lines of [overdue]: each night at the price of its date, the late surcharge, and the total. A [waived]
 * surcharge (the desk chose "Miễn phụ thu") costs nothing and leaves only the nights in the total.
 */
export function overdueStayLines(overdue: OverdueStayInput, waived = false): OverdueStayLines {
  const late =
    overdue.lateMinutes > 0 && overdue.lateAmount !== 0
      ? {
          hours: Math.floor(overdue.lateMinutes / 60),
          minutes: overdue.lateMinutes % 60,
          amount: waived ? 0 : overdue.lateAmount,
        }
      : null;
  const amounts = [...overdue.nights.map((night) => night.amount), ...(late ? [late.amount] : [])];
  return {
    nights: overdue.nights,
    late,
    total: amounts.some((amount) => amount === null)
      ? null
      : amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0),
  };
}
