import { describe, expect, it } from 'vitest';
import {
  ageOn,
  documentTypeOf,
  documentTypesFor,
  emptyPersonDraft,
  personDraftFromIdentity,
  personPayload,
  validatePersonDraft,
  type PersonDraft,
} from '@repo/entities/checkin-group';

const today = '2026-09-25';
const adult: PersonDraft = {
  ...emptyPersonDraft(),
  fullName: '  Nguyễn   Thị An ',
  dateOfBirth: '1990-05-12',
  gender: 'female',
  documentNumber: '001 190 012 345',
  phone: '090 123 4567',
  email: ' An@Example.VN ',
  address: '12 Lý Thường Kiệt, Hà Nội',
};

describe('person draft', () => {
  it('builds the strict backend payload with the derived document type and blanks as null', () => {
    expect(personPayload(adult)).toEqual({
      fullName: 'Nguyễn Thị An',
      dateOfBirth: '1990-05-12',
      documentType: 'cccd',
      documentNumber: '001190012345',
      phone: '0901234567',
      email: 'an@example.vn',
      address: '12 Lý Thường Kiệt, Hà Nội',
      relation: null,
      gender: 'female',
      nationality: 'VN',
    });
    expect(personPayload({ ...adult, nationality: 'kr', documentNumber: 'm1234567' }).documentType).toBe('passport');
    expect(personPayload({ ...adult, documentNumber: ' ' }).documentType).toBeNull();
    // CI-03: a Vietnamese citizen may send a passport; another nationality falls back to one.
    expect(personPayload({ ...adult, documentType: 'passport', documentNumber: 'c1234567' }).documentType).toBe(
      'passport',
    );
    expect(
      personPayload({ ...adult, nationality: 'KR', documentType: 'cccd', documentNumber: 'M1234567' }).documentType,
    ).toBe('passport');
  });

  it('offers seven document types for Vietnamese citizens and passport for other nationalities', () => {
    expect(documentTypesFor(' vn ')).toEqual([
      'cccd',
      'cmnd',
      'driving_license',
      'passport',
      'birth_certificate',
      'health_insurance',
      'personal_identifier_notice',
    ]);
    expect(documentTypesFor('KR')).toEqual(['passport']);
    expect(documentTypeOf({ nationality: 'VN', documentType: 'passport' })).toBe('passport');
    expect(documentTypeOf({ nationality: 'FR', documentType: 'cccd' })).toBe('passport');
  });

  it.each([
    ['cccd', '001190012345'],
    ['cmnd', '123456789'],
    ['driving_license', 'DL/123'],
    ['passport', 'C1234567'],
    ['birth_certificate', '01/KS'],
    ['health_insurance', 'DN1234567890123'],
    ['personal_identifier_notice', '001126012345'],
  ] as const)('preserves and validates %s without changing its document type', (documentType, documentNumber) => {
    const draft = { ...adult, documentType, documentNumber };
    expect(validatePersonDraft(draft, 'MEMBER', today)).toEqual({});
    expect(personPayload(draft)).toMatchObject({ documentType, documentNumber });
  });

  it('counts whole years across the birthday', () => {
    expect(ageOn('2008-09-25', today)).toBe(18);
    expect(ageOn('2008-09-26', today)).toBe(17);
    expect(ageOn('not-a-date', today)).toBeNull();
  });

  it('accepts a newborn on the stay date and rejects a future birth', () => {
    expect(validatePersonDraft({ ...adult, dateOfBirth: today, documentNumber: '' }, 'MEMBER', today)).toEqual({});
    expect(
      validatePersonDraft({ ...adult, dateOfBirth: '2026-09-26', documentNumber: '' }, 'MEMBER', today).dateOfBirth,
    ).toBe('invalid');
  });

  it('mirrors the backend person rules', () => {
    expect(validatePersonDraft(adult, 'REPRESENTATIVE', today)).toEqual({});
    expect(validatePersonDraft({ ...adult, dateOfBirth: '2008-09-26' }, 'REPRESENTATIVE', today)).toEqual({});
    expect(validatePersonDraft({ ...adult, dateOfBirth: '2008-09-26' }, 'MEMBER', today)).toEqual({});
    // Under twelve needs no document.
    expect(validatePersonDraft({ ...adult, dateOfBirth: '2020-01-01', documentNumber: '' }, 'MEMBER', today)).toEqual(
      {},
    );
    // CI-04: neither does a 13-year-old (identity cards from 14), while a 14-year-old does.
    expect(validatePersonDraft({ ...adult, dateOfBirth: '2012-09-26', documentNumber: '' }, 'MEMBER', today)).toEqual(
      {},
    );
    expect(validatePersonDraft({ ...adult, dateOfBirth: '2012-09-25', documentNumber: '' }, 'MEMBER', today)).toEqual({
      documentNumber: 'required',
    });
    // CI-03: a citizen's passport follows passport rules, so a CCCD-length number is fine and 5 characters are not.
    expect(
      validatePersonDraft({ ...adult, documentType: 'passport', documentNumber: 'C1234567' }, 'MEMBER', today),
    ).toEqual({});
    expect(
      validatePersonDraft({ ...adult, documentType: 'passport', documentNumber: 'C1234' }, 'MEMBER', today),
    ).toEqual({
      documentNumber: 'invalid',
    });
    expect(validatePersonDraft({ ...adult, documentNumber: '' }, 'MEMBER', today)).toEqual({
      documentNumber: 'required',
    });
    expect(validatePersonDraft({ ...adult, documentNumber: '12345' }, 'MEMBER', today)).toEqual({
      documentNumber: 'invalid',
    });
    expect(validatePersonDraft({ ...adult, nationality: 'KR', documentNumber: '12345' }, 'MEMBER', today)).toEqual({
      documentNumber: 'invalid',
    });
    expect(validatePersonDraft({ ...adult, nationality: '', documentNumber: 'M1234567' }, 'MEMBER', today)).toEqual({
      nationality: 'required',
    });
    expect(
      validatePersonDraft(
        {
          ...emptyPersonDraft(),
          fullName: 'An 2',
          dateOfBirth: '2026-09-26',
          address: 'Hà',
          email: 'a@b',
          phone: '1'.repeat(21),
        },
        'MEMBER',
        today,
      ),
    ).toEqual({
      fullName: 'invalid',
      dateOfBirth: 'invalid',
      documentNumber: 'required',
      address: 'too-short',
      email: 'invalid',
      phone: 'too-long',
    });
    expect(validatePersonDraft({ ...adult, dateOfBirth: '1899-12-31' }, 'MEMBER', today)).toEqual({
      dateOfBirth: 'invalid',
    });
  });

  it('rebuilds a draft from the decrypted copy, and none once purged', () => {
    const identity = {
      id: 'i',
      checkinGroupId: 'g',
      role: 'MEMBER' as const,
      ageGroup: 'ADULT' as const,
      gender: 'male' as const,
      birthYear: 1990,
      nationality: 'VN',
      purged: false,
      purgeAfter: null,
      person: {
        fullName: 'Trần Bình',
        dateOfBirth: '1990-01-02',
        documentType: 'cccd',
        documentNumber: '001190012345',
        phone: null,
        email: null,
        address: '1 Hàng Bài, Hà Nội',
        relation: 'Bạn',
      },
    };
    for (const documentType of documentTypesFor('VN')) {
      expect(personDraftFromIdentity({ ...identity, person: { ...identity.person, documentType } })?.documentType).toBe(
        documentType,
      );
    }
    expect(personDraftFromIdentity(identity)).toEqual({
      fullName: 'Trần Bình',
      dateOfBirth: '1990-01-02',
      gender: 'male',
      nationality: 'VN',
      documentType: 'cccd',
      documentNumber: '001190012345',
      phone: '',
      email: '',
      address: '1 Hàng Bài, Hà Nội',
      relation: 'Bạn',
    });
    expect(
      personDraftFromIdentity({ ...identity, person: { ...identity.person, documentType: 'passport' } })?.documentType,
    ).toBe('passport');
    expect(personDraftFromIdentity({ ...identity, person: null, purged: true })).toBeNull();
  });
});

it('preserves known visit reason and detail through edits while legacy omissions stay absent', () => {
  const current = { ...adult, stayPurpose: 'other' as const, stayPurposeDetail: 'Tham gia sự kiện' };
  expect(personPayload({ ...current, address: '24 Tran Phu' })).toMatchObject({
    stayPurpose: 'other',
    stayPurposeDetail: 'Tham gia sự kiện',
  });
  expect(validatePersonDraft({ ...current, stayPurposeDetail: '  ' }, 'MEMBER', today).stayPurposeDetail).toBe(
    'required',
  );
  expect(
    validatePersonDraft({ ...current, stayPurposeDetail: 'a'.repeat(501) }, 'MEMBER', today).stayPurposeDetail,
  ).toBe('too-long');
  expect(personPayload(adult)).not.toHaveProperty('stayPurpose');
  expect(personPayload(adult)).not.toHaveProperty('stayPurposeDetail');
});
