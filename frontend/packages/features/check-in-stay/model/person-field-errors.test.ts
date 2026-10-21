import { expect, it } from 'vitest';
import { birthDateBounds, emptyPerson, personProblems, type ManualPerson } from '../manual-person';
import { personFieldErrors, personFieldOrder } from './person-field-errors';

const ready = {
  ...emptyPerson(),
  fullName: 'Nguyễn An',
  gender: 'female' as const,
  dateOfBirth: '1990-01-02',
  address: '12 Trần Phú',
  documentType: 'personal_identifier_notice' as const,
  documentNumber: '001190012345',
  stayPurpose: 'business' as const,
};

it('accepts a person personProblems accepts', () => {
  expect(personProblems(ready, '2026-10-11')).toEqual([]);
  expect(personFieldErrors(ready, '2026-10-11')).toEqual({});
});

it('puts each personProblems code on the field that shows it', () => {
  const errors = personFieldErrors({ ...emptyPerson(), fullName: 'A1' }, '2026-10-11');
  expect(Object.keys(errors).every((field) => (personFieldOrder as readonly string[]).includes(field))).toBe(true);
  expect(errors.fullName).toEqual({ key: 'Họ tên từ 2 đến 120 ký tự và không chứa chữ số.' });
  expect(errors.address).toEqual({ key: 'Địa chỉ từ 5 đến 300 ký tự.' });
  expect(errors.stayPurpose).toEqual({ key: 'Chọn lý do lưu trú của người ở.' });
  expect(personFieldErrors({ ...ready, stayPurpose: 'other' }, '2026-10-11')).toEqual({
    stayPurposeDetail: { key: 'Nhập lý do lưu trú chi tiết, tối đa 500 ký tự.' },
  });
  expect(personFieldErrors({ ...ready, dateOfBirth: '2027-01-01' }, '2026-10-11')).toEqual({
    dateOfBirth: { key: 'Chọn ngày sinh từ năm 1900 đến hôm nay.' },
  });
});

const today = '2026-10-29';
const adult: ManualPerson = {
  ...emptyPerson(),
  fullName: 'Nguyễn Văn An',
  dateOfBirth: '1990-01-02',
  gender: 'male',
  nationality: 'VN',
  documentType: 'cccd',
  documentNumber: '001090000001',
  address: '12 Lê Lợi, Huế',
  stayPurpose: 'leisure',
};

it('accepts a complete occupant', () => {
  expect(personFieldErrors(adult, today)).toEqual({});
});

it('puts a name with digits on the name field with how to fix it', () => {
  expect(personFieldErrors({ ...adult, fullName: 'An 2' }, today)).toEqual({
    fullName: { key: 'Họ tên từ 2 đến 120 ký tự và không chứa chữ số.' },
  });
});

it('names every missing value of an empty draft on its own field', () => {
  expect(Object.keys(personFieldErrors(emptyPerson(), today)).sort()).toEqual(
    ['address', 'dateOfBirth', 'documentNumber', 'fullName', 'gender', 'stayPurpose'].sort(),
  );
  expect(personFieldErrors({ ...adult, documentNumber: '12' }, today).documentNumber).toEqual({
    key: 'Số giấy tờ chưa đúng định dạng của loại giấy tờ đã chọn.',
  });
});

it('attaches an overlong phone rejected by the person schema to the phone field', () => {
  expect(personFieldErrors({ ...adult, phone: '1'.repeat(21) }, today)).toHaveProperty('phone');
});

it('uses 1900 through the supplied hotel date, inclusively', () => {
  expect(birthDateBounds(today)).toEqual({ min: '1900-01-01', max: today });
  for (const dateOfBirth of ['1900-01-01', today])
    expect(personFieldErrors({ ...adult, dateOfBirth }, today).dateOfBirth).toBeUndefined();
  for (const dateOfBirth of ['1899-12-31', '2026-10-30'])
    expect(personFieldErrors({ ...adult, dateOfBirth }, today).dateOfBirth).toBeDefined();
});
