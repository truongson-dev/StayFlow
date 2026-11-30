import { useEffect, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { bookingListQueryOptions, bookingQueryOptions } from '@repo/entities/booking';
import {
  BOOKED_ARRIVAL_STATUSES,
  bookedArrivalRooms,
  bookedArrivalSearch,
  bookedArrivals,
  type CheckInStayDependencies,
} from '@repo/features/check-in-stay';

/** The pause after the last key before the hotel is searched. */
const TYPING_PAUSE_MS = 350;

/**
 * The bookings a guest typed at the desk may already hold: the existing bookings list searched by code, guest name or
 * phone, once per receivable status, then each booking read for the rooms it still awaits. [text] is what the desk
 * typed; the lists answer it once the desk pauses.
 */
export function useBookedArrivals(d: CheckInStayDependencies, text: string) {
  const [typed, setTyped] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setTyped(text), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const search = bookedArrivalSearch(typed);
  const lists = useQueries({
    queries: BOOKED_ARRIVAL_STATUSES.map((status) => ({
      ...bookingListQueryOptions(d.client, d.sessionScope, d.accommodationId, {
        q: search ?? undefined,
        status,
        size: 10,
      }),
      enabled: search !== null,
    })),
  });
  const found = bookedArrivals(lists.map((list) => list.data?.items ?? []));
  const details = useQueries({
    queries: found.map((booking) => ({
      ...bookingQueryOptions(d.client, d.sessionScope, d.accommodationId, booking.id),
      staleTime: 0,
    })),
  });
  const listsDone = lists.every((list) => !list.isPending && !list.isFetching);
  const detailsDone = details.every((detail) => !detail.isPending);
  const failure = [...lists, ...details].find((query) => query.error)?.error ?? null;
  const rows = found.flatMap((booking, index) => {
    const detail = details[index]?.data;
    const rooms = detail ? bookedArrivalRooms(detail) : null;
    return rooms ? [{ booking, rooms }] : [];
  });
  return {
    search,
    pending: search !== null && (!listsDone || !detailsDone),
    error: failure,
    rows,
    settled: search !== null && listsDone && detailsDone && !failure,
    retry: () => [...lists, ...details].forEach((query) => void query.refetch()),
  };
}
