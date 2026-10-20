import { describe, expect, it } from 'vitest';
import { ageGroupFor, ageOn, emptyPerson, MAX_OCCUPANTS, toCheckInPerson, type ManualPerson } from '../manual-person';
import {
  addManualEntry,
  changeManualEntry,
  initialManualEntries,
  manualEntriesOccupants,
  manualEntriesStarted,
  promoteManualEntry,
  removeManualEntry,
} from './manual-entries';
import { manualPeopleFieldErrors, type ManualEntry } from './manual-people-errors';

const today = '2026-10-29';
const adult: ManualPerson = {
  ...emptyPerson(),
  fullName: 'Nguyễn Văn An',
  dateOfBirth: '1990-01-02',
  gender: 'male',
  documentNumber: '001090000001',
  address: '12 Lê Lợi, Huế',
  stayPurpose: 'leisure',
};
const child: ManualPerson = { ...adult, fullName: 'Nguyễn Bảo An', dateOfBirth: '2020-03-04', documentNumber: '' };
const keys = (entries: readonly ManualEntry[]) => entries.map((entry) => entry.key);

describe('the guests typed at the desk', () => {
  it('open as one empty block, the primary guest', () => {
    expect(initialManualEntries('a')).toEqual([{ key: 'a', person: emptyPerson() }]);
  });

  it('count a filled block as a guest of the request with no step to add it', () => {
    const [only] = manualEntriesOccupants([{ key: 'a', person: adult }], today);
    expect(only).toEqual({ key: 'a', kind: 'manual', person: adult, ageGroup: 'ADULT', age: 36 });
    expect(manualEntriesOccupants(changeManualEntry(initialManualEntries('a'), 'a', adult), today)).toHaveLength(1);
  });

  it('send the same people, in the same order, as the guests added one by one did before', () => {
    const entries: ManualEntry[] = [
      { key: 'a', person: adult },
      { key: 'b', person: child },
    ];
    // The removed flow added each valid person as exactly this occupant.
    const added = [adult, child].map((person) => {
      const age = ageOn(person.dateOfBirth, today);
      return toCheckInPerson({ key: 'k', kind: 'manual', person, ageGroup: ageGroupFor(age), age });
    });
    expect(manualEntriesOccupants(entries, today).map(toCheckInPerson)).toEqual(added);
    expect(added.map((person) => ('ageGroup' in person ? person.ageGroup : null))).toEqual(['ADULT', 'CHILD']);
  });

  it('add an empty block below the others, up to what a room takes', () => {
    let entries = addManualEntry(initialManualEntries('a'), 'b');
    expect(entries).toEqual([
      { key: 'a', person: emptyPerson() },
      { key: 'b', person: emptyPerson() },
    ]);
    for (let n = 0; n < 2 * MAX_OCCUPANTS; n++) entries = addManualEntry(entries, `k${n}`);
    expect(entries).toHaveLength(MAX_OCCUPANTS);
    expect(keys(entries).slice(0, 3)).toEqual(['a', 'b', 'k0']);
  });

  it('remove any block while another remains, the primary guest included, and never the last one', () => {
    const three = ['a', 'b', 'c'].reduce((rows, key) => addManualEntry(rows, key), [] as ManualEntry[]);
    expect(keys(removeManualEntry(three, 'a'))).toEqual(['b', 'c']);
    expect(keys(removeManualEntry(three, 'b'))).toEqual(['a', 'c']);
    const last = initialManualEntries('a');
    expect(removeManualEntry(last, 'a')).toEqual(last);
  });

  it('change only the block they are given and keep every key', () => {
    const entries = addManualEntry(initialManualEntries('a'), 'b');
    const changed = changeManualEntry(entries, 'b', adult);
    expect(changed).toEqual([
      { key: 'a', person: emptyPerson() },
      { key: 'b', person: adult },
    ]);
    expect(changed[0]).toBe(entries[0]);
  });

  it('make a block the primary guest by moving it up with what was typed', () => {
    const entries: ManualEntry[] = [
      { key: 'a', person: adult },
      { key: 'b', person: child },
      { key: 'c', person: emptyPerson() },
    ];
    expect(promoteManualEntry(entries, 'c').map((entry) => entry.key)).toEqual(['c', 'a', 'b']);
    expect(promoteManualEntry(entries, 'b')[0]).toBe(entries[1]);
    expect(promoteManualEntry(entries, 'missing')).toEqual(entries);
  });

  it('are started once anything is typed or picked, or another block is added', () => {
    expect(manualEntriesStarted(initialManualEntries('a'))).toBe(false);
    expect(
      manualEntriesStarted(changeManualEntry(initialManualEntries('a'), 'a', { ...emptyPerson(), phone: '1' })),
    ).toBe(true);
    expect(manualEntriesStarted(addManualEntry(initialManualEntries('a'), 'b'))).toBe(true);
  });

  it('open on the booked guest, which is not started until the desk changes it', () => {
    const booked: ManualPerson = {
      ...emptyPerson(),
      fullName: 'Hoàng Quốc Việt',
      profile: { guestId: 'g-1', fullName: 'Hoàng Quốc Việt' },
    };
    const entries = initialManualEntries('a', booked);
    expect(entries).toEqual([{ key: 'a', person: booked }]);
    expect(manualEntriesStarted(entries, booked)).toBe(false);
    expect(manualEntriesStarted(changeManualEntry(entries, 'a', { ...booked, phone: '1' }), booked)).toBe(true);
    expect(manualEntriesStarted(addManualEntry(entries, 'b'), booked)).toBe(true);
  });

  it('are checked block by block, an empty extra block on its own fields like any other', () => {
    const entries = addManualEntry(changeManualEntry(initialManualEntries('a'), 'a', adult), 'b');
    expect(manualPeopleFieldErrors(entries, today)).toEqual({
      'b.fullName': { key: 'Họ tên từ 2 đến 120 ký tự và không chứa chữ số.' },
      'b.dateOfBirth': expect.anything(),
      'b.gender': { key: 'Chọn giới tính của người ở.' },
      'b.documentNumber': expect.anything(),
      'b.address': { key: 'Địa chỉ từ 5 đến 300 ký tự.' },
      'b.stayPurpose': expect.anything(),
    });
    // The filled block has nothing to say.
    expect(manualPeopleFieldErrors(entries.slice(0, 1), today)).toEqual({});
  });
});

it('resets document type and number when any caller changes nationality', () => {
  const entries = [
    { key: 'a', person: { ...emptyPerson(), documentType: 'passport' as const, documentNumber: 'B1234567' } },
  ];
  const changed = changeManualEntry(entries, 'a', { ...entries[0]!.person, nationality: 'US' });
  expect(changed[0]!.person).toMatchObject({ nationality: 'US', documentType: 'passport', documentNumber: '' });
  const back = changeManualEntry(changed, 'a', {
    ...changed[0]!.person,
    nationality: 'VN',
    documentNumber: 'B1234567',
  });
  expect(back[0]!.person).toMatchObject({ nationality: 'VN', documentType: 'cccd', documentNumber: '' });
  expect(entries[0]!.person.documentNumber).toBe('B1234567');
});
