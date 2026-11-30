import type { Floor } from '@repo/entities/property';

/** Order suggested for a new floor: one above the highest existing floor, discontinued ones included. */
export function nextFloorSortOrder(floors: readonly Floor[]) {
  return floors.reduce((highest, floor) => Math.max(highest, floor.sortOrder), 0) + 1;
}
