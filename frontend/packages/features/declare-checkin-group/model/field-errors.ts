import {
  stayPurposeDetailIssue,
  type GroupPaymentMode,
  type StayPurpose,
  documentTypeOf,
  validatePersonDraft,
  type PersonDraft,
  type PersonDraftField,
  type PersonDraftIssue,
  type PersonRole,
} from '@repo/entities/checkin-group';
import type { Message } from '@repo/shared/i18n';
import type { FieldErrors } from '@repo/shared/lib';

/** The trip answers a declaration asks before anyone is declared, in screen order. */
export const declarationTripFieldOrder = ['stay', 'purpose', 'purposeDetail', 'roomType'] as const;
export type DeclarationTripField = (typeof declarationTripFieldOrder)[number];

/**
 * Why the trip answers cannot be sent yet: the stay still being picked (`selectingStay`), not
 * chosen or outside the hotel's window (`stayValid`, see `isDeclarationStayValid`), the stay purpose and its detail,
 * and a chosen room type the hotel no longer offers (`roomTypeGone`).
 */
export function declarationTripFieldErrors(input: {
  selectingStay: boolean;
  stayChosen: boolean;
  stayValid: boolean;
  purpose: StayPurpose | '';
  purposeDetail: string;
  roomTypeGone: boolean;
}): FieldErrors<DeclarationTripField> {
  const errors: FieldErrors<DeclarationTripField> = {};
  if (input.selectingStay) errors.stay = { key: 'Vui lòng chọn ngày trả phòng.' };
  else if (!input.stayChosen) errors.stay = { key: 'Vui lòng chọn ngày nhận và trả phòng.' };
  else if (!input.stayValid)
    errors.stay = { key: 'Vui lòng chọn lại ngày nhận và trả phòng trong khoảng khách sạn cho phép.' };
  if (!input.purpose) errors.purpose = { key: 'Vui lòng chọn một mục.' };
  else if (input.purpose === 'other' && stayPurposeDetailIssue(input.purpose, input.purposeDetail))
    errors.purposeDetail = { key: 'Vui lòng nhập lý do lưu trú chi tiết.' };
  if (input.roomTypeGone)
    errors.roomType = {
      key: 'Hạng phòng bạn chọn đã hết hoặc thay đổi. Vui lòng chọn lại hoặc nhờ lễ tân tư vấn.',
    };
  return errors;
}

/** A group of two or more guests answers how it pays last, just before its QR is made. */
export const declarationPaymentFieldOrder = ['paymentMode'] as const;
export type DeclarationPaymentField = (typeof declarationPaymentFieldOrder)[number];

/** A guest alone is not a group, and a hotel on an external PMS holds no money, so neither is asked how it pays. */
export function asksDeclarationPayment(input: { hotelAsks: boolean; companions: number }): boolean {
  return input.hotelAsks && input.companions > 0;
}

/** Why the group's way of paying cannot be sent yet; `asked` is false for a guest alone or at an external PMS hotel. */
export function declarationPaymentFieldErrors(input: {
  asked: boolean;
  paymentMode: GroupPaymentMode | null;
}): FieldErrors<DeclarationPaymentField> {
  return input.asked && !input.paymentMode ? { paymentMode: { key: 'Vui lòng chọn một mục.' } } : {};
}

/** Why `validatePersonDraft` refuses one field of a declared person (`draft` words the document number rule). */
export function personDraftIssueMessage(
  field: PersonDraftField,
  issue: PersonDraftIssue,
  draft?: PersonDraft,
): Message {
  const required: Partial<Record<PersonDraftField, string>> = {
    fullName: 'Vui lòng nhập họ và tên.',
    dateOfBirth: 'Vui lòng chọn ngày sinh.',
    nationality: 'Vui lòng chọn quốc tịch.',
    documentNumber: 'Vui lòng nhập số giấy tờ.',
    address: 'Vui lòng nhập địa chỉ thường trú.',
    stayPurposeDetail: 'Vui lòng nhập lý do lưu trú chi tiết.',
  };
  if (issue === 'required') return { key: required[field] ?? 'Vui lòng nhập thông tin này.' };
  if (issue === 'too-short')
    return { key: field === 'address' ? 'Địa chỉ cần có ít nhất 5 ký tự.' : 'Thông tin quá ngắn.' };
  if (issue === 'too-long') {
    const limits: Partial<Record<PersonDraftField, string>> = {
      address: 'Địa chỉ không được quá 300 ký tự.',
      phone: 'Số điện thoại không được quá 20 ký tự.',
      relation: 'Quan hệ không được quá 60 ký tự.',
      stayPurposeDetail: 'Lý do lưu trú không được quá 500 ký tự.',
    };
    return { key: limits[field] ?? 'Thông tin quá dài.' };
  }
  if (field === 'documentNumber' && draft) {
    const type = documentTypeOf(draft);
    if (type === 'cccd' || type === 'cmnd') return { key: 'CCCD/CMND cần 9 hoặc 12 chữ số.' };
    if (type === 'personal_identifier_notice') return { key: 'Số định danh cần 12 chữ số.' };
    if (type === 'passport') return { key: 'Số hộ chiếu cần từ 6 đến 32 ký tự.' };
  }
  const invalid: Partial<Record<PersonDraftField, string>> = {
    fullName: 'Họ tên gồm 2–120 ký tự và không chứa chữ số.',
    dateOfBirth: 'Ngày sinh không được sau hôm nay và phải từ năm 1900.',
    nationality: 'Vui lòng chọn một quốc tịch hợp lệ.',
    documentNumber: 'Số giấy tờ chưa đúng định dạng của loại giấy tờ đã chọn.',
    email: 'Email chưa đúng định dạng.',
  };
  return { key: invalid[field] ?? 'Thông tin chưa hợp lệ.' };
}

/**
 * Why the declared people cannot be sent, by the form name `name(key, field)` gives each person's field, in the
 * order of `fields`. Each person is checked with `validatePersonDraft` as of `today`.
 */
export function declarationPeopleFieldErrors<Name extends string>(
  people: readonly { key: string; person: PersonDraft; role: PersonRole }[],
  fields: readonly PersonDraftField[],
  today: string,
  name: (key: string, field: PersonDraftField) => Name,
): FieldErrors<Name> {
  const errors: FieldErrors<Name> = {};
  for (const { key, person, role } of people) {
    const found = validatePersonDraft(person, role, today);
    for (const field of fields) {
      const issue = found[field];
      if (issue) errors[name(key, field)] = personDraftIssueMessage(field, issue, person);
    }
  }
  return errors;
}
