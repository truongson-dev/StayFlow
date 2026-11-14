import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { availabilityQueryOptions, type RatePlan } from '@repo/entities/booking';
import { STAY_CHECK_IN_OUT_DEFAULT, stayCheckInOutQueryOptions } from '@repo/entities/configuration';
import { roomCollectionQueryOptions, roomTypeCollectionQueryOptions } from '@repo/entities/property';
import { reservationOperationalContextQueryOptions } from '@repo/entities/reservation';
import {
  arrivalRatePlan,
  arrivalTerms,
  receiveReservationTargets,
  walkInDefaultDeparture,
  walkInDeparture,
} from '@repo/features/receive-reservation';
import type { RegisterReservationDependencies } from '@repo/features/register-reservation';
import { zonedDate } from '@repo/shared/lib';

interface Options {
  dependencies: RegisterReservationDependencies;
  timeZone: string;
  /** The instant the desk opened the arrival: the stay starts now. */
  now: string;
  /** The date a declaration asks to leave on, where the departure starts; none for a guest typed at the desk. */
  declaredCheckOut?: string;
  /** `configuration.business_policy.read`: the checkout time starts at the hotel's `stay.check_in_out` (B35). */
  canReadPolicies: boolean;
  canReadRoomTypes: boolean;
  canReadRooms: boolean;
}

/**
 * The terms of a walk-in stay and the rooms that can take it: the rate plan (CI-06), the departure and the available
 * rooms in the statuses this hotel receives into. The backend's context decides whether a plan is sold at all: none
 * where an external PMS keeps the money (T11).
 */
export function useArrivalStay({
  dependencies: d,
  timeZone,
  now,
  declaredCheckOut,
  canReadPolicies,
  canReadRoomTypes,
  canReadRooms,
}: Options) {
  const today = zonedDate(now, timeZone);
  const stayTimes = useQuery({
    ...stayCheckInOutQueryOptions(d.client, d.sessionScope, d.accommodationId),
    enabled: canReadPolicies,
  });
  const context = useQuery(reservationOperationalContextQueryOptions(d.client, d.sessionScope, d.accommodationId));
  const { ratePlans, roomStatuses: arrivalStatuses } = arrivalTerms(context.data);
  const [plan, setPlan] = useState<RatePlan>('DAY');
  const [dateOverride, setDate] = useState<string | null>(null);
  const [timeOverride, setTime] = useState<string | null>(null);
  const departure = walkInDefaultDeparture(
    plan,
    declaredCheckOut,
    today,
    (stayTimes.data ?? STAY_CHECK_IN_OUT_DEFAULT).checkOut,
  );
  const date = dateOverride ?? departure.date;
  const time = timeOverride ?? '';
  const { checkOut, problem } = walkInDeparture(date, time, timeZone, Date.now());
  const validRange = problem === null;
  const availability = useQuery({
    ...availabilityQueryOptions(d.client, d.sessionScope, d.accommodationId, { checkIn: now, checkOut }),
    enabled: validRange,
    refetchInterval: 15_000,
  });
  const roomCatalog = useQuery({ ...roomCollectionQueryOptions(d), enabled: canReadRooms });
  const types = useQuery({ ...roomTypeCollectionQueryOptions(d), enabled: canReadRoomTypes });
  return {
    today,
    now,
    timeZone,
    context,
    ratePlans,
    priced: ratePlans.length > 0,
    /** The plan field of the request: none where the hotel sells no plan (T11). */
    ratePlanRequest: arrivalRatePlan({ ratePlans }, plan),
    arrivalStatuses,
    plan,
    /** The plan sets where the departure starts, so a new plan drops a typed date and time. */
    choosePlan: (value: RatePlan) => {
      setPlan(value);
      setDate(null);
      setTime(null);
    },
    date,
    time,
    setDate,
    setTime,
    checkOut,
    problem,
    validRange,
    availability,
    roomCatalog,
    types,
    ready: receiveReservationTargets(
      validRange && !availability.isError ? (availability.data ?? []) : [],
      arrivalStatuses,
    ).sort((a, b) => a.roomCode.localeCompare(b.roomCode, undefined, { numeric: true })),
    /** The desk moved the terms off their defaults. */
    changed: dateOverride !== null || timeOverride !== null || plan !== 'DAY',
  };
}

export type ArrivalStay = ReturnType<typeof useArrivalStay>;
