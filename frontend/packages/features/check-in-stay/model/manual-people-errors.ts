import { apiErrorCode, apiErrorField } from '@repo/shared/api';
import type { FieldErrors } from '@repo/shared/lib';
import type { ManualPerson } from '../manual-person';
import { personFieldErrors, personFieldOrder, type PersonField } from './person-field-errors';

/** One guest typed at the desk, keyed so several of them share one form. */
export interface ManualEntry {
  key: string;
  person: ManualPerson;
}
/** A field of one guest in a form of several: `<guest key>.<field>`. */
export type ManualEntryField = `${string}.${PersonField}`;
export const manualEntryField = (key: string, field: PersonField): ManualEntryField => `${key}.${field}`;

/**
 * Every guest's fields in the order the form shows them: the first problem found is the first guest's. `fields` is the
 * order a screen lays one guest's fields out in; by default the shared one.
 */
export const manualPeopleFieldOrder = (
  entries: readonly ManualEntry[],
  fields: readonly PersonField[] = personFieldOrder,
): ManualEntryField[] => entries.flatMap(({ key }) => fields.map((field) => manualEntryField(key, field)));

/** The same rule as `personFieldErrors`, for each guest of the form. */
export function manualPeopleFieldErrors(entries: readonly ManualEntry[], today: string): FieldErrors<ManualEntryField> {
  const errors: FieldErrors<ManualEntryField> = {};
  for (const { key, person } of entries) {
    const found = personFieldErrors(person, today);
    for (const field of personFieldOrder) {
      const message = found[field];
      if (message) errors[manualEntryField(key, field)] = message;
    }
  }
  return errors;
}

/** Every guest's field values by name, so a form can tell whether a server problem still applies to one. */
export const manualPeopleFieldValues = (entries: readonly ManualEntry[]) =>
  Object.fromEntries(
    entries.flatMap(({ key, person }) =>
      personFieldOrder.map((field) => [manualEntryField(key, field), person[field]]),
    ),
  ) as Partial<Record<ManualEntryField, unknown>>;

/** The form fields a manual check-in refused by the backend can point at; a screen shows anything else on its own. */
export type ManualCheckInField = 'roomId' | 'people' | ManualEntryField;

const refusedPerson = /^people\[(\d+)\](?:\.(\w+))?$/;
const isPersonField = (field: string | undefined): field is PersonField =>
  (personFieldOrder as readonly (string | undefined)[]).includes(field);

/** The field of `entries`, sent in that order, that a refused `POST .../check-in` names; undefined when it names none. */
export function manualCheckInField(error: unknown, entries: readonly ManualEntry[]): ManualCheckInField | undefined {
  const code = apiErrorCode(error);
  if (code === 'BOOKING_ROOM_NOT_AVAILABLE' || code === 'BOOKING_ROOM_NOT_READY') return 'roomId';
  if (code === 'BOOKING_ROOM_CAPACITY_EXCEEDED') return 'people';
  const field = apiErrorField(error);
  if (field === 'roomId' || field === 'people') return field;
  const person = field?.match(refusedPerson);
  if (!person) return undefined;
  const entry = entries[Number(person[1])];
  if (!entry) return 'people';
  const part = person[2] === 'ageGroup' ? 'dateOfBirth' : person[2];
  return manualEntryField(entry.key, isPersonField(part) ? part : 'fullName');
}
