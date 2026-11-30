const debtPrefix = '/hotel/finance/debts/';
const cashShiftPrefix = '/hotel/finance/cash-shifts/';

/** Opaque server IDs stay in the route; the hotel they belong to rides in the query, as for reservations. */
const withHotel = (path: string, accommodationId: string) =>
  `${path}?${new URLSearchParams({ accommodationId }).toString()}`;

export const debtPath = (id: string, accommodationId: string) =>
  withHotel(`${debtPrefix}${encodeURIComponent(id)}`, accommodationId);
export const cashShiftPath = (id: string, accommodationId: string) =>
  withHotel(`${cashShiftPrefix}${encodeURIComponent(id)}`, accommodationId);
export const cashShiftsPath = (accommodationId: string) => withHotel('/hotel/finance/cash-shifts', accommodationId);

function idAfter(path: string, prefix: string): string | undefined {
  if (!path.startsWith(prefix)) return undefined;
  try {
    return decodeURIComponent(path.slice(prefix.length)) || undefined;
  } catch {
    return undefined;
  }
}
export const debtIdFromPath = (path: string) => idAfter(path, debtPrefix);
export const cashShiftIdFromPath = (path: string) => idAfter(path, cashShiftPrefix);
