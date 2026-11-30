import type { MyAccess } from '@repo/entities/access';

/** An external management link selects only a hotel already available to the signed-in account. */
export function requestedHotelFromSearch(
  pathname: string,
  search: Pick<URLSearchParams, 'getAll'> | null,
): string | null | undefined {
  if (!pathname.startsWith('/hotel/') && !pathname.startsWith('/owner/')) return undefined;
  const values = search?.getAll('accommodationId') ?? [];
  if (values.length === 0) return undefined;
  return values.length === 1 && values[0]?.trim() ? values[0] : null;
}

/** An Owner ticket route names its hotel: `/owner/tickets/{hotel}/…` or `/owner/tickets/inbox/{hotel}`. */
function routedHotelFromPath(pathname: string): string | undefined {
  if (!pathname.startsWith('/owner/tickets/')) return undefined;
  const parts = pathname.split('/');
  return parts[parts[3] === 'inbox' ? 4 : 3];
}

/**
 * The hotel an Owner's Workspace opens: the external hotel link (none when it names another hotel), else the ticket
 * route's hotel, else the hotel chosen in the Workspace, else the first one.
 */
export function ownerWorkspaceHotel<T extends { id: string }>(
  hotels: readonly T[] | undefined,
  pathname: string,
  search: Pick<URLSearchParams, 'getAll'> | null,
  chosenId: string,
): T | undefined {
  const requested = requestedHotelFromSearch(pathname, search);
  if (requested !== undefined) return hotels?.find((hotel) => hotel.id === requested);
  const routed = routedHotelFromPath(pathname);
  return (
    hotels?.find((hotel) => encodeURIComponent(hotel.id) === routed) ??
    hotels?.find((hotel) => hotel.id === chosenId) ??
    hotels?.[0]
  );
}

/** Staff reads its assigned hotel's record only with this right, after work-shift filtering. */
export function readsStaffHotel(access: Pick<MyAccess, 'permissionCodes'> | undefined): boolean {
  return access?.permissionCodes.includes('property.accommodation.read') === true;
}

export function canOpenHotelLink(
  requested: string | null | undefined,
  identity: { type: string; accommodationId?: string | null },
  ownedHotels: readonly { id: string }[],
): boolean {
  if (requested === undefined) return true;
  if (!requested) return false;
  if (identity.type === 'STAFF') return requested === identity.accommodationId;
  return identity.type === 'OWNER' && ownedHotels.some((hotel) => hotel.id === requested);
}

/** An authorized hotel administrator keeps its existing route when opening the Staff settings entrance. */
export function hotelSettingsPath(pathname: string, hotelAdministrator: boolean): string {
  return pathname === '/hotel/settings' && hotelAdministrator ? '/owner/settings' : pathname;
}
