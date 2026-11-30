import {
  documentTypeOf,
  validatePersonDraft,
  type PersonDraft,
  type PersonDraftField,
  type PersonDraftIssue,
  type PersonRole,
} from '../model/person-draft';
import type { FieldErrors } from '@repo/shared/lib';

/** The declared person fields the desk can correct, in the dialog's visual order. */
export const declaredPersonFieldOrder = [
  'stayPurposeDetail',
  'fullName',
  'nationality',
  'documentNumber',
  'phone',
  'email',
  'address',
  'relation',
  'dateOfBirth',
] as const satisfies readonly PersonDraftField[];
export type DeclaredPersonField = (typeof declaredPersonFieldOrder)[number];

const required: Partial<Record<PersonDraftField, string>> = {
  fullName: 'Vui lòng nhập họ và tên.',
  dateOfBirth: 'Vui lòng chọn ngày sinh.',
  nationality: 'Vui lòng chọn quốc tịch.',
  documentNumber: 'Vui lòng nhập số giấy tờ.',
  address: 'Vui lòng nhập địa chỉ thường trú.',
  stayPurposeDetail: 'Vui lòng nhập lý do lưu trú chi tiết.',
};
const tooLong: Partial<Record<PersonDraftField, string>> = {
  address: 'Địa chỉ không được quá 300 ký tự.',
  phone: 'Số điện thoại không được quá 20 ký tự.',
  relation: 'Quan hệ không được quá 60 ký tự.',
  stayPurposeDetail: 'Lý do lưu trú không được quá 500 ký tự.',
};
const invalid: Partial<Record<PersonDraftField, string>> = {
  fullName: 'Họ tên gồm 2–120 ký tự và không chứa chữ số.',
  dateOfBirth: 'Ngày sinh không được sau hôm nay và phải từ năm 1900.',
  nationality: 'Vui lòng chọn một quốc tịch hợp lệ.',
  documentNumber: 'Số giấy tờ chưa đúng định dạng của loại giấy tờ đã chọn.',
  email: 'Email chưa đúng định dạng.',
};

function issueCopy(field: PersonDraftField, issue: PersonDraftIssue, draft: PersonDraft): string {
  if (issue === 'required') return required[field] ?? 'Vui lòng nhập thông tin này.';
  if (issue === 'too-short') return field === 'address' ? 'Địa chỉ cần có ít nhất 5 ký tự.' : 'Thông tin quá ngắn.';
  if (issue === 'too-long') return tooLong[field] ?? 'Thông tin quá dài.';
  if (field === 'documentNumber') {
    const type = documentTypeOf(draft);
    if (type === 'cccd' || type === 'cmnd') return 'CCCD/CMND cần 9 hoặc 12 chữ số.';
    if (type === 'personal_identifier_notice') return 'Số định danh cần 12 chữ số.';
    if (type === 'passport') return 'Số hộ chiếu cần từ 6 đến 32 ký tự.';
  }
  return invalid[field] ?? 'Thông tin chưa hợp lệ.';
}

/** Problems of a declared person corrected at the desk, by the declaration's own rules (`validatePersonDraft`). */
export function declaredPersonFieldErrors(
  draft: PersonDraft,
  role: PersonRole,
  today: string,
): FieldErrors<DeclaredPersonField> {
  const issues = validatePersonDraft(draft, role, today);
  const errors: FieldErrors<DeclaredPersonField> = {};
  for (const field of declaredPersonFieldOrder) {
    const issue = issues[field];
    if (issue) errors[field] = { key: issueCopy(field, issue, draft) };
  }
  return errors;
}
