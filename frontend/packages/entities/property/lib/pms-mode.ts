import type { Accommodation } from '../model/property.schema';

// Backend NATIVE_PMS_PROFILE_ID: the accommodation runs bookings, finance, stock and invoices inside StayFlow.
// It is also the default: an accommodation that never chose a PMS runs StayFlow natively.
export const NATIVE_PMS_PROFILE_ID = 'StayFlow';
// Backend EXTERNAL_PMS_PROFILE_ID: rooms are mirrored from a third-party PMS the Owner chose. The id is one of exactly
// two values (the accommodations CHECK), so StayFlow never knows which software the external PMS is.
export const EXTERNAL_PMS_PROFILE_ID = 'EXTERNAL';
export type PmsProfileId = typeof NATIVE_PMS_PROFILE_ID | typeof EXTERNAL_PMS_PROFILE_ID;

// native = StayFlow is the PMS; external = rooms mirrored from a third-party PMS the Owner chose.
export type PmsOperatingMode = 'native' | 'external';

export function pmsModeOf(accommodation: Pick<Accommodation, 'pmsProfileId'>): PmsOperatingMode {
  return accommodation.pmsProfileId === NATIVE_PMS_PROFILE_ID ? 'native' : 'external';
}

// PMS write actions (booking, cash, stock, invoices) are only offered in native mode; an unloaded accommodation is not native yet.
export const isNativePmsMode = (accommodation: Pick<Accommodation, 'pmsProfileId'> | null | undefined) =>
  !!accommodation && pmsModeOf(accommodation) === 'native';
