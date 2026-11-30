import { useQuery } from '@tanstack/react-query';
import { reservationOperationalContextQueryOptions } from '@repo/entities/reservation';
import { accommodationQueryOptions, accommodationTimeZone, isNativePmsMode } from '@repo/entities/property';
import { readableQueryData } from '@/shared/lib';
import type { WorkspaceDependencies } from './operations-screen';

/** The hotel the workspace runs in: its profile when readable, else its operational context (time zone, PMS mode). */
export function useHotelContext(d: WorkspaceDependencies, allowed: (code: string) => boolean) {
  const accommodation = useQuery({
    ...accommodationQueryOptions(d.client, d.sessionScope, d.accommodationId),
    enabled: allowed('property.accommodation.read'),
  });
  // The hotel's operational context (time zone) for readers without the accommodation read.
  const canReadContext = [
    'booking.booking.read',
    'reservation.reservation.read',
    'booking.stay.check_in',
    'booking.stay.check_out',
  ].some(allowed);
  const operationalContext = useQuery({
    ...reservationOperationalContextQueryOptions(d.client, d.sessionScope, d.accommodationId),
    enabled: canReadContext && (!allowed('property.accommodation.read') || !!accommodation.error),
  });
  const propertyContext = allowed('property.accommodation.read') ? readableQueryData(accommodation) : undefined;
  const context = readableQueryData(operationalContext);
  const contextReady = Boolean(context ?? propertyContext);
  const timeZone = context?.timeZone ?? accommodationTimeZone(propertyContext);
  const nativePms = propertyContext ? isNativePmsMode(propertyContext) : context?.nativePms;
  return { accommodation, operationalContext, canReadContext, contextReady, timeZone, nativePms };
}
