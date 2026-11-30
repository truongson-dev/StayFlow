import { roomTypeInputSchema, type RoomTypeInput } from './input';

/** The four guest counts of a room type, in visual order: each standard capacity beside the other, then the maxima. */
export const roomTypeCapacityFields = ['standardAdult', 'standardChildren', 'maxAdult', 'maxChildren'] as const;
export type RoomTypeCapacityField = (typeof roomTypeCapacityFields)[number];
type StandardCapacityField = 'standardAdult' | 'standardChildren';

/**
 * What the editor holds while a room type is typed: the capacities stay as the text typed, so text that is not a
 * whole number can be refused on its field instead of being swallowed. `RoomTypeInput` is what is saved.
 */
export type RoomTypeDraft = { code: string; name: string } & Record<RoomTypeCapacityField, string>;

/** A new room type starts at two adults and no children, the same standard and maximum. */
export function roomTypeDraft(roomType: RoomTypeInput | null): RoomTypeDraft {
  return {
    code: roomType?.code ?? '',
    name: roomType?.name ?? '',
    standardAdult: String(roomType?.standardAdult ?? 2),
    standardChildren: String(roomType?.standardChildren ?? 0),
    maxAdult: String(roomType?.maxAdult ?? 2),
    maxChildren: String(roomType?.maxChildren ?? 0),
  };
}

/** A guest count typed as digits only (at most nine, far under the backend's int range); anything else is null. */
const count = (text: string): number | null => (/^\d{1,9}$/.test(text.trim()) ? Number(text.trim()) : null);

/** The draft with every capacity as a number, null for text that is not a whole, non-negative count. */
export function parseRoomTypeDraft(draft: RoomTypeDraft) {
  return {
    code: draft.code,
    name: draft.name,
    standardAdult: count(draft.standardAdult),
    standardChildren: count(draft.standardChildren),
    maxAdult: count(draft.maxAdult),
    maxChildren: count(draft.maxChildren),
  };
}

/**
 * Sets a standard capacity. Raising it lifts its maximum with it, so the pair never drifts into an invalid one;
 * text that is not a count, or a maximum that is not one, leaves the maximum to be refused on its own field.
 */
export function setStandardCapacity(draft: RoomTypeDraft, field: StandardCapacityField, text: string): RoomTypeDraft {
  const maximum = field === 'standardAdult' ? 'maxAdult' : 'maxChildren';
  const standard = count(text);
  const current = count(draft[maximum]);
  return {
    ...draft,
    [field]: text,
    [maximum]: standard !== null && current !== null && current < standard ? String(standard) : draft[maximum],
  };
}

/** The room type to save once `roomTypeFieldErrors` found nothing. */
export function roomTypeInput(draft: RoomTypeDraft): RoomTypeInput {
  const parsed = parseRoomTypeDraft(draft);
  return roomTypeInputSchema.parse({ ...parsed, code: parsed.code.trim(), name: parsed.name.trim() });
}
