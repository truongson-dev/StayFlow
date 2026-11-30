import { useState } from 'react';
import { MAX_OCCUPANTS, type ManualPerson } from '../manual-person';
import {
  addManualEntry,
  changeManualEntry,
  initialManualEntries,
  manualEntriesOccupants,
  manualEntriesStarted,
  promoteManualEntry,
  removeManualEntry,
} from './manual-entries';
import type { ManualEntry } from './manual-people-errors';

const newKey = () => globalThis.crypto.randomUUID();

/**
 * The state of the guests typed at the desk (see `manual-entries`): always at least the primary guest, at most what a
 * room takes. Check the blocks with `manualPeopleFieldErrors`; send `occupants` through `toCheckInPerson`.
 * [opening] fills the primary guest from the booking being received (`bookedGuestPerson`); it may arrive after the
 * first render and is shown until the desk first edits the list.
 */
export function useManualEntries(today: string, opening: ManualPerson | null = null) {
  const [firstKey] = useState(newKey);
  const [edited, setEdited] = useState<ManualEntry[] | null>(null);
  const opened = initialManualEntries(firstKey, opening);
  const entries = edited ?? opened;
  const setEntries = (next: (rows: ManualEntry[]) => ManualEntry[]) => setEdited((rows) => next(rows ?? opened));
  return {
    entries,
    occupants: manualEntriesOccupants(entries, today),
    /** Anything typed or a second guest added: leaving would lose it. */
    started: manualEntriesStarted(entries, opening),
    canAdd: entries.length < MAX_OCCUPANTS,
    canRemove: entries.length > 1,
    change: (key: string, person: ManualPerson) => setEntries((rows) => changeManualEntry(rows, key, person)),
    add: () => setEntries((rows) => addManualEntry(rows, newKey())),
    remove: (key: string) => setEntries((rows) => removeManualEntry(rows, key)),
    promote: (key: string) => setEntries((rows) => promoteManualEntry(rows, key)),
    /** Back to the single empty block, e.g. to receive the next guests. */
    reset: () => setEdited(initialManualEntries(newKey())),
  };
}
