import { createContext, useContext } from 'react';

/**
 * The active accommodation's IANA time zone, provided by the operations shell once the hotel context has loaded; null
 * outside it (sign-in, onboarding), where no hotel time can be shown.
 */
const HotelTimeZoneContext = createContext<string | null>(null);
export const HotelTimeZoneProvider = HotelTimeZoneContext.Provider;
export const useHotelTimeZone = () => useContext(HotelTimeZoneContext);
