import { describe, expect, it } from 'vitest';
import {
  ageGroupFor,
  ageOn,
  capacityProblem,
  emptyPerson,
  personProblems,
  toCheckInPerson,
  type Occupant,
} from './index';
import { parseCheckinGroupCode } from '@repo/entities/checkin-group';

const adult = {
  ...emptyPerson(),
  fullName: 'Trần Bình',
  stayPurpose: 'business' as const,
  gender: 'female' as const,
  dateOfBirth: '1990-04-02',
  documentNumber: '001190000001',
  address: '12 Lý Thường Kiệt, Hà Nội',
};

describe('check-in people', () => {
  it('counts whole years on the business date', () => {
    expect(ageOn('2014-09-26', '2026-09-25')).toBe(11);
    expect(ageOn('2014-09-25', '2026-09-25')).toBe(12);
    expect(ageOn('2026-09-25', '2026-09-25')).toBe(0);
    expect(ageOn('2026-09-26', '2026-09-25')).toBeNull();
  });

  it('mirrors the guest rules for adults, children and documents', () => {
    expect(personProblems(adult, '2026-09-25')).toEqual([]);
    expect(personProblems({ ...adult, documentNumber: '' }, '2026-09-25')).toEqual(['document']);
    expect(personProblems({ ...adult, documentNumber: '12345' }, '2026-09-25')).toEqual(['document-format']);
    expect(personProblems({ ...adult, nationality: 'KR', documentNumber: 'M1234567' }, '2026-09-25')).toEqual([]);
    expect(personProblems({ ...adult, dateOfBirth: '2020-01-01', documentNumber: '' }, '2026-09-25')).toEqual([]);
    expect(personProblems({ ...adult, fullName: 'A1' }, '2026-09-25')).toEqual(['name']);
    // CI-04: a document is due from 14, while the child age group stays under 12.
    expect(personProblems({ ...adult, dateOfBirth: '2012-09-26', documentNumber: '' }, '2026-09-25')).toEqual([]);
    expect(personProblems({ ...adult, dateOfBirth: '2012-09-25', documentNumber: '' }, '2026-09-25')).toEqual([
      'document',
    ]);
    expect(ageGroupFor(ageOn('2014-09-25', '2026-09-25'))).toBe('ADULT');
    expect(ageGroupFor(ageOn('2014-09-26', '2026-09-25'))).toBe('CHILD');
    // CI-03: a Vietnamese citizen's passport is checked as a passport.
    expect(personProblems({ ...adult, documentType: 'passport', documentNumber: 'C1234567' }, '2026-09-25')).toEqual(
      [],
    );
    expect(personProblems({ ...adult, documentType: 'passport', documentNumber: 'C123' }, '2026-09-25')).toEqual([
      'document-format',
    ]);
  });

  it('sends typed people with the document type of their nationality', () => {
    expect(
      toCheckInPerson({
        key: 'k',
        kind: 'manual',
        person: { ...adult, nationality: 'kr', documentType: 'cccd' },
        ageGroup: 'ADULT',
        age: 36,
      }),
    ).toEqual({
      fullName: 'Trần Bình',
      gender: 'female',
      stayPurpose: 'business',
      dateOfBirth: '1990-04-02',
      ageGroup: 'ADULT',
      address: '12 Lý Thường Kiệt, Hà Nội',
      nationality: 'KR',
      documentNumber: '001190000001',
      documentType: 'passport',
    });
    expect(
      toCheckInPerson({
        key: 'v',
        kind: 'manual',
        person: { ...adult, documentType: 'passport', documentNumber: 'c1234567' },
        ageGroup: 'ADULT',
        age: 36,
      }),
    ).toMatchObject({ nationality: 'VN', documentNumber: 'C1234567', documentType: 'passport' });
    expect(
      toCheckInPerson({ key: 'i', kind: 'identity', identityId: 'id-1', name: 'x', ageGroup: 'CHILD', age: 5 }),
    ).toEqual({
      identityId: 'id-1',
    });
  });

  it('checks each age group against the room type', () => {
    const people: Occupant[] = [
      { key: '1', kind: 'identity', identityId: '1', name: 'a', ageGroup: 'ADULT', age: 30 },
      { key: '2', kind: 'identity', identityId: '2', name: 'b', ageGroup: 'ADULT', age: 30 },
      { key: '3', kind: 'identity', identityId: '3', name: 'c', ageGroup: 'CHILD', age: 3 },
    ];
    expect(capacityProblem(people, { maxAdult: 2, maxChildren: 0 })).toEqual({
      adults: 2,
      children: 1,
      overAdults: false,
      overChildren: true,
    });
    expect(capacityProblem(people, null).overChildren).toBe(false);
  });

  it('reads a typed group code or the pre-check-in QR of this accommodation only', () => {
    expect(parseCheckinGroupCode(' ab12cd ', 'acc-1')).toEqual({ code: 'AB12CD' });
    expect(parseCheckinGroupCode('{"accommodationId":"acc-1","code":"ab12cd"}', 'acc-1')).toEqual({ code: 'AB12CD' });
    expect(parseCheckinGroupCode('{"accommodationId":"acc-2","code":"AB12CD"}', 'acc-1')).toEqual({
      problem: 'other-accommodation',
    });
    expect(parseCheckinGroupCode('{"code":', 'acc-1')).toEqual({ problem: 'unreadable' });
    expect(parseCheckinGroupCode('   ', 'acc-1')).toEqual({ problem: 'empty' });
    for (const bad of ['ABCDE', 'ABCDEFG', 'AB_123', 'https://bad.example', '{"code":"ABCDE"}'])
      expect(parseCheckinGroupCode(bad, 'acc-1')).toEqual({ problem: 'unreadable' });
  });
});
