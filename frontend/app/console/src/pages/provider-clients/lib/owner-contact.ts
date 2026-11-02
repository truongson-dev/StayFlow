import type { Accommodation } from '@repo/entities/property';

type OwnedHotel = Pick<Accommodation, 'ownerId' | 'owner'>;

/**
 * R5-05/R6-web-07: people know an Owner by the name and contact they registered with, never by the account id. A
 * client list always carries `owner`; a row that somehow lacks it shows a dash, not the id.
 */
export function ownerName(hotel: OwnedHotel): string {
  return hotel.owner?.name ?? '—';
}

/** What a search on the client list matches for the Owner. */
export function ownerSearchText(hotel: OwnedHotel): string {
  return [hotel.ownerId, hotel.owner?.name, hotel.owner?.email, hotel.owner?.phone].filter(Boolean).join(' ');
}

/** One choice per Owner of the listed hotels, by name, labelled so two Owners with one name stay apart. */
export function ownerOptions(hotels: readonly OwnedHotel[]): { value: string; label: string }[] {
  const byOwner = new Map(hotels.map((hotel) => [hotel.ownerId, hotel]));
  return [...byOwner.values()]
    .map((hotel) => ({
      value: hotel.ownerId,
      label: hotel.owner ? `${hotel.owner.name} · ${hotel.owner.email}` : '—',
    }))
    .sort((left, right) => left.label.localeCompare(right.label, 'vi'));
}
