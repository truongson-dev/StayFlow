import { isNativePmsMode, type Accommodation } from '@repo/entities/property';

export type MoneyAccess = { canReadCash: boolean; canReadDebts: boolean; canReadRevenue: boolean };

/**
 * An external-PMS hotel keeps no money in StayFlow (T11): the cash and debt cards, the cash screen and the revenue
 * figures of the management dashboard belong to native StayFlow hotels only. Until the accommodation has loaded the
 * mode is unknown, which `isNativePmsMode` reports as not native, so an external hotel never flashes them. The
 * granted permissions still decide inside a native hotel.
 */
export function moneyAccess(
  accommodation: Pick<Accommodation, 'pmsProfileId'> | null | undefined,
  granted: MoneyAccess,
): MoneyAccess {
  const native = isNativePmsMode(accommodation);
  return {
    canReadCash: native && granted.canReadCash,
    canReadDebts: native && granted.canReadDebts,
    canReadRevenue: native && granted.canReadRevenue,
  };
}
