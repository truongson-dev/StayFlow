import { ratePlanSchema, type RatePlan } from '@repo/entities/booking';
import type { ReservationOperationalContext } from '@repo/entities/reservation';

/** What the desk asks and which rooms it offers for a walk-in, as the backend's context decides it (T11). */
export interface ArrivalTerms {
  /** The plans to choose from; none where an external PMS keeps the hotel's money, so no plan is asked or sent. */
  ratePlans: RatePlan[];
  roomStatuses: readonly string[];
}

/**
 * Reads the walk-in terms from the reservation context. A context from an older server has neither list: it sells
 * every plan into READY rooms. Until the context is known no plan is offered and READY rooms are listed, the
 * statuses every server accepts.
 */
export function arrivalTerms(context: ReservationOperationalContext | undefined): ArrivalTerms {
  if (!context) return { ratePlans: [], roomStatuses: ['READY'] };
  const offered = context.arrivalRatePlans;
  return {
    ratePlans: ratePlanSchema.options.filter((value) => offered?.includes(value) ?? true),
    roomStatuses: context.arrivalRoomStatuses ?? ['READY'],
  };
}

/**
 * The plan a walk-in request carries: the chosen one where the hotel sells plans, none where an external PMS keeps the
 * money (T11). Typed and declared walk-ins both take it from here, so no price is ever sent for an external hotel.
 */
export function arrivalRatePlan(terms: Pick<ArrivalTerms, 'ratePlans'>, chosen: RatePlan): { ratePlan?: RatePlan } {
  return terms.ratePlans.length > 0 ? { ratePlan: chosen } : {};
}
