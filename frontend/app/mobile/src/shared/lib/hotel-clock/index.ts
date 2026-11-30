import { createContext, useContext, useMemo } from 'react';
import { formatZonedDate, formatZonedTimeDate, zonedDate, zonedTime } from '@repo/shared/lib';

type Instant = string | number | Date;

/**
 * The hotel's IANA time zone. Staff read every date on the hotel's wall clock, never the device's: the workspace
 * provides the accommodation zone, and the device zone only stands in before sign-in, where no date is shown.
 */
const HotelTimeZoneContext = createContext<string | null>(null);
export const HotelTimeZoneProvider = HotelTimeZoneContext.Provider;

/**
 * The one date text of every staff screen (B93, R5-10, shared with the desk and the console): `dd/MM/yyyy`, `HH:mm`
 * and `HH:mm dd/MM/yyyy` in Vietnamese, 24-hour, in [timeZone]; without the year a list keeps `HH:mm dd/MM` on one line.
 */
export function hotelClock(dateLocale: string, timeZone: string) {
  return {
    timeZone,
    /** The hotel's calendar day of an instant as `YYYY-MM-DD`, to group or filter by day. */
    hotelDay: (instant: Instant) => zonedDate(instant, timeZone),
    formatDate: (instant: Instant, withYear = true) => formatZonedDate(instant, dateLocale, timeZone, withYear),
    formatClock: (instant: Instant) => zonedTime(instant, timeZone),
    formatDateTime: (instant: Instant, withYear = true) => formatZonedTimeDate(instant, dateLocale, timeZone, withYear),
  };
}

export type HotelClock = ReturnType<typeof hotelClock>;

/** The active hotel's zone, or null outside a hotel (before sign-in), where no hotel time can be shown. */
export const useHotelTimeZone = () => useContext(HotelTimeZoneContext);

export function useHotelClock(dateLocale: string): HotelClock {
  const timeZone = useContext(HotelTimeZoneContext) ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return useMemo(() => hotelClock(dateLocale, timeZone), [dateLocale, timeZone]);
}
