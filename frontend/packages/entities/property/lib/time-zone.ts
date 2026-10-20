import type { Accommodation } from '../model/property.schema';

/** The accommodation zone the backend falls back to. */
export const DEFAULT_ACCOMMODATION_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export const accommodationTimeZone = (accommodation: Pick<Accommodation, 'timeZone'> | null | undefined) =>
  accommodation?.timeZone || DEFAULT_ACCOMMODATION_TIME_ZONE;
