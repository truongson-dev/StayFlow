import type { Accommodation } from '@repo/entities/property';

/** Resolve only the signed-in Owner's properties; multiple choices require an explicit selection. */
export function resolveOwnerAccommodationId(
  accommodations: readonly Pick<Accommodation, 'id' | 'ownerId'>[],
  ownerId: string,
  configuredId: string,
  selectedId: string,
) {
  const owned = accommodations.filter((item) => item.ownerId === ownerId);
  for (const id of [selectedId, configuredId]) {
    if (id && owned.some((item) => item.id === id)) return id;
  }
  return owned.length === 1 ? owned[0]!.id : '';
}

/**
 * An Owner with several hotels can go back to the hotel picker. A build configured with one of the Owner's hotels
 * pins that hotel (`resolveOwnerAccommodationId` returns it again whenever nothing is selected), so there the
 * picker is never reachable and no switch is offered.
 */
export function canSwitchOwnerAccommodation(
  accommodations: readonly Pick<Accommodation, 'id' | 'ownerId'>[],
  ownerId: string,
  configuredId: string,
) {
  const owned = accommodations.filter((item) => item.ownerId === ownerId);
  return owned.length >= 2 && !owned.some((item) => item.id === configuredId);
}
