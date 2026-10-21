import { describe, expect, it } from 'vitest';
import {
  documentRequiredAt,
  emptyPerson,
  manualOccupant,
  personStarted,
  personProblems,
  toCheckInPerson,
  withNationality,
} from './manual-person';
import { checkInPersonSchema } from './index';

describe('manual person draft', () => {
  it('counts only what was typed or picked beyond the defaults as started', () => {
    expect(personStarted(emptyPerson())).toBe(false);
    expect(personStarted({ ...emptyPerson(), fullName: 'Nguyễn An' })).toBe(true);
    expect(personStarted({ ...emptyPerson(), nationality: 'KR' })).toBe(true);
    expect(personStarted({ ...emptyPerson(), documentType: 'passport' })).toBe(true);
  });
});

it('requires a chosen stay purpose and preserves the personal identifier notice code at the request boundary', () => {
  const person = {
    ...emptyPerson(),
    fullName: 'Nguyễn An',
    gender: 'female' as const,
    dateOfBirth: '1990-01-02',
    address: '12 Trần Phú',
    documentType: 'personal_identifier_notice' as const,
    documentNumber: '001190012345',
  };
  expect(personProblems(person, '2026-10-11')).toEqual(['purpose']);
  const ready = { ...person, stayPurpose: 'business' as const };
  expect(personProblems(ready, '2026-10-11')).toEqual([]);
  const input = toCheckInPerson({ key: 'person', kind: 'manual', person: ready, ageGroup: 'ADULT', age: 36 });
  expect(input).toMatchObject({ stayPurpose: 'business', documentType: 'personal_identifier_notice' });
  expect(checkInPersonSchema.safeParse(input).success).toBe(true);
});

it('requires a reason for other purpose and carries it only for that purpose', () => {
  const other = {
    ...emptyPerson(),
    fullName: 'Synthetic Citizen',
    dateOfBirth: '1990-01-02',
    gender: 'female' as const,
    documentNumber: '001190012345',
    address: '12 Tran Phu',
    stayPurpose: 'other' as const,
  };
  expect(personProblems(other, '2026-10-11')).toContain('purpose-detail');
  expect(personProblems({ ...other, stayPurposeDetail: 'a'.repeat(501) }, '2026-10-11')).toContain('purpose-detail');
  const person = { ...other, stayPurposeDetail: '  Tham gia sự kiện  ' };
  expect(personProblems(person, '2026-10-11')).toEqual([]);
  const occupant = { key: 'manual', kind: 'manual' as const, person, ageGroup: 'ADULT' as const, age: 36 };
  expect(toCheckInPerson(occupant)).toMatchObject({ stayPurpose: 'other', stayPurposeDetail: 'Tham gia sự kiện' });
  expect(toCheckInPerson({ ...occupant, person: { ...person, stayPurpose: 'business' } })).not.toHaveProperty(
    'stayPurposeDetail',
  );
});

it('asks a document of everyone until the birth date is known, then from 14 years', () => {
  expect(documentRequiredAt(null)).toBe(true);
  expect(documentRequiredAt(13)).toBe(false);
  expect(documentRequiredAt(14)).toBe(true);
});

it('drops the document pick and number when the nationality changes, as the accepted documents follow it', () => {
  const vietnamese = { ...emptyPerson(), documentType: 'cmnd' as const, documentNumber: '001090000001' };
  expect(withNationality(vietnamese, 'KR')).toMatchObject({
    nationality: 'KR',
    documentType: 'passport',
    documentNumber: '',
  });
  expect(withNationality({ ...vietnamese, nationality: 'KR' }, 'VN')).toMatchObject({
    nationality: 'VN',
    documentType: 'cccd',
    documentNumber: '',
  });
});

it('makes an occupant whose age group follows the birth date', () => {
  const child = manualOccupant('k', { ...emptyPerson(), dateOfBirth: '2020-01-01' }, '2026-10-29');
  expect(child).toMatchObject({ key: 'k', kind: 'manual', ageGroup: 'CHILD', age: 6 });
  expect(manualOccupant('a', { ...emptyPerson(), dateOfBirth: '1990-01-01' }, '2026-10-29').ageGroup).toBe('ADULT');
  expect(manualOccupant('x', emptyPerson(), '2026-10-29')).toMatchObject({ ageGroup: 'ADULT', age: null });
});
