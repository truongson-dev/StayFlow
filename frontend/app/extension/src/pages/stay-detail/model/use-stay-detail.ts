import { useQuery } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { managedReservationQueryOptions } from '@repo/entities/reservation';
import { readableQueryData } from '@/shared/lib';
import { stayDetail, type StayDetail } from './stay-detail';

interface Input {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  reservationId: string;
}

/** A 403/404 hides warm cached stay data, a transient failure keeps it readable. */
export function useStayDetail({ dependencies: d, reservationId }: Input) {
  const query = useQuery(managedReservationQueryOptions(d.client, d.sessionScope, d.accommodationId, reservationId));
  const stay = readableQueryData(query);
  const detail: StayDetail | undefined = stay && stayDetail(stay);
  return {
    detail,
    nativePms: stay?.nativePms,
    /** The hotel zone the booking API reports for this stay. */
    timeZone: stay?.timeZone,
    pending: query.isPending,
    error: query.error,
    refetch: () => void query.refetch(),
  };
}
