import type { Message } from '@repo/shared/i18n';
import { zodFieldErrors, textFieldCopy, type FieldErrors, type FieldErrorCopy } from '@repo/shared/lib';
import { checkInPersonSchema } from './check-in-person.schema';
import {
  manualOccupant,
  toCheckInPerson,
  personProblems,
  type ManualPerson,
  type PersonProblem,
} from '../manual-person';

/** A desk-typed guest, in the console reception form's visual order. */
export const personFieldOrder = [
  'fullName',
  'dateOfBirth',
  'gender',
  'nationality',
  'documentType',
  'documentNumber',
  'address',
  'phone',
  'stayPurpose',
  'stayPurposeDetail',
] as const;
export type PersonField = (typeof personFieldOrder)[number];

const problemField: Readonly<Record<PersonProblem, PersonField>> = {
  name: 'fullName',
  birth: 'dateOfBirth',
  gender: 'gender',
  nationality: 'nationality',
  document: 'documentNumber',
  'document-format': 'documentNumber',
  address: 'address',
  purpose: 'stayPurpose',
  'purpose-detail': 'stayPurposeDetail',
};
const problemCopy: Readonly<Record<PersonProblem, Message>> = {
  name: { key: 'Họ tên từ 2 đến 120 ký tự và không chứa chữ số.' },
  birth: { key: 'Chọn ngày sinh từ năm 1900 đến hôm nay.' },
  gender: { key: 'Chọn giới tính của người ở.' },
  nationality: { key: 'Chọn quốc tịch của người ở.' },
  document: { key: 'Nhập số giấy tờ của người từ 14 tuổi.' },
  'document-format': { key: 'Số giấy tờ chưa đúng định dạng của loại giấy tờ đã chọn.' },
  address: { key: 'Địa chỉ từ 5 đến 300 ký tự.' },
  purpose: { key: 'Chọn lý do lưu trú của người ở.' },
  'purpose-detail': { key: 'Nhập lý do lưu trú chi tiết, tối đa 500 ký tự.' },
};

const schemaCopy: FieldErrorCopy<PersonField> = {
  fullName: problemCopy.name,
  dateOfBirth: problemCopy.birth,
  gender: problemCopy.gender,
  nationality: problemCopy.nationality,
  documentType: problemCopy['document-format'],
  documentNumber: problemCopy['document-format'],
  address: problemCopy.address,
  phone: textFieldCopy({ key: 'Tối đa {0} ký tự.', values: [20] }),
  stayPurpose: problemCopy.purpose,
  stayPurposeDetail: problemCopy['purpose-detail'],
};

/** Only editable desk fields: identity/email are not collected here; ageGroup is derived from the birth date. */
const deskPersonSchema = checkInPersonSchema.options[1].omit({ email: true, ageGroup: true });

/** The same rule as `personProblems`, keyed by the field that shows each problem (first problem per field wins). */
export function personFieldErrors(person: ManualPerson, today: string): FieldErrors<PersonField> {
  const errors: FieldErrors<PersonField> = {};
  for (const problem of personProblems(person, today)) errors[problemField[problem]] ??= problemCopy[problem];
  const parsed = deskPersonSchema.safeParse(toCheckInPerson(manualOccupant('validation', person, today)));
  return { ...zodFieldErrors(parsed.error, personFieldOrder, schemaCopy), ...errors };
}
