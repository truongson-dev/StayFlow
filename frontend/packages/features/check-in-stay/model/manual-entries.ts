import {
  emptyPerson,
  withNationality,
  manualOccupant,
  MAX_OCCUPANTS,
  personStarted,
  type ManualPerson,
  type Occupant,
} from '../manual-person';
import type { ManualEntry } from './manual-people-errors';

// The guests typed at the desk are one list of blocks: the block on screen is the primary guest and "add another"
// appends an empty one. There is no separate draft and no "add to the list" step: every block is a guest of the
// request, and the form checks each block's own fields when the desk confirms. These are the list's only
// transitions; screens render the list.

/** The list a form opens with: the primary guest's block, empty or filled from the booking being received. */
export const initialManualEntries = (key: string, opening?: ManualPerson | null): ManualEntry[] => [
  { key, person: opening ?? emptyPerson() },
];

/** Another empty block below the others, unless the room already takes `MAX_OCCUPANTS`. */
export const addManualEntry = (entries: readonly ManualEntry[], key: string): ManualEntry[] =>
  entries.length < MAX_OCCUPANTS ? [...entries, { key, person: emptyPerson() }] : [...entries];

/** Drops a block. The last one stays: a stay always has its primary guest. */
export const removeManualEntry = (entries: readonly ManualEntry[], key: string): ManualEntry[] =>
  entries.length > 1 ? entries.filter((entry) => entry.key !== key) : [...entries];

export const changeManualEntry = (entries: readonly ManualEntry[], key: string, person: ManualPerson): ManualEntry[] =>
  entries.map((entry) =>
    entry.key === key
      ? {
          ...entry,
          person:
            entry.person.nationality === person.nationality ? person : withNationality(person, person.nationality),
        }
      : entry,
  );

/** Makes a block the primary guest: it moves to the top and keeps what was typed. */
export function promoteManualEntry(entries: readonly ManualEntry[], key: string): ManualEntry[] {
  const chosen = entries.find((entry) => entry.key === key);
  return chosen ? [chosen, ...entries.filter((entry) => entry !== chosen)] : [...entries];
}

/**
 * Whether leaving would lose something: a second block, or anything typed or picked beyond the defaults, or beyond
 * what the primary guest's block opened with when it came from a booking.
 */
export const manualEntriesStarted = (entries: readonly ManualEntry[], opening?: ManualPerson | null): boolean =>
  entries.length > 1 ||
  entries.some(({ person }, index) => personStarted(person, index === 0 ? (opening ?? undefined) : undefined));

/** What the blocks become for the request and the room's capacity; the age group follows each birth date (CI-02). */
export const manualEntriesOccupants = (entries: readonly ManualEntry[], today: string): Occupant[] =>
  entries.map(({ key, person }) => manualOccupant(key, person, today));
