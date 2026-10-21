import { newPasswordFieldError } from '@repo/entities/session';
import { apiErrorCode, apiErrorField } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';
import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { agencyAccountEditSchema, agencyProfileSchema, createAgencySchema } from './actions';

/** Agency and Agency member account fields in visual order; `password` exists only while creating. */
export const agencyFieldOrder = ['name', 'email', 'phone', 'password'] as const;
export type AgencyField = (typeof agencyFieldOrder)[number];
/** The member editor shows the password before the phone. */
export const agencyMemberFieldOrder = ['name', 'email', 'password', 'phone'] as const;

const tooLong = (issue: { code: string }) => issue.code === 'too_big';
const agencyCopy: FieldErrorCopy<AgencyField> = {
  name: (issue) => (tooLong(issue) ? { key: 'Tên tối đa 200 ký tự.' } : { key: 'Nhập tên đối tác.' }),
  email: { key: 'Nhập email hợp lệ, ví dụ ten@congty.vn.' },
  phone: { key: 'Số điện thoại tối đa 50 ký tự.' },
  password: newPasswordFieldError,
};
const memberCopy: FieldErrorCopy<AgencyField> = {
  ...agencyCopy,
  name: (issue) => (tooLong(issue) ? { key: 'Họ và tên tối đa 200 ký tự.' } : { key: 'Nhập họ và tên thành viên.' }),
  email: { key: 'Nhập email đăng nhập hợp lệ của thành viên.' },
};

type AccountDraft = { name: string; email: string; phone?: string | null; password?: string };

/** Problems of an Agency draft; `creating` adds the first administrator's password. */
export function agencyFieldErrors(input: AccountDraft, creating: boolean): FieldErrors<AgencyField> {
  const schema = creating ? createAgencySchema : agencyProfileSchema;
  return zodFieldErrors(schema.safeParse(input).error, agencyFieldOrder, agencyCopy);
}

/** Problems of an Agency member account draft; `creating` adds the initial password. */
export function agencyMemberFieldErrors(
  input: AccountDraft,
  creating: boolean,
  originalEmail?: string,
): FieldErrors<AgencyField> {
  const schema = creating ? createAgencySchema : agencyAccountEditSchema(originalEmail);
  return zodFieldErrors(schema.safeParse(input).error, agencyMemberFieldOrder, memberCopy);
}

/** The field a refused account save names: an email already used by or malformed for an Agency account, or a reported field. */
export function agencyServerField(error: unknown): AgencyField | undefined {
  const code = apiErrorCode(error);
  if (code === 'AGENCY_EMAIL_EXISTS' || code === 'AGENCY_EMAIL_INVALID') return 'email';
  const field = apiErrorField(error);
  return agencyFieldOrder.find((name) => name === field);
}

/** Locking an Agency that still serves hotels hands them to a receiving Agency. */
export const agencyTransferFieldOrder = ['recipient'] as const;
export type AgencyTransferField = (typeof agencyTransferFieldOrder)[number];
const recipientRequired: Message = { key: 'Vui lòng chọn một đối tác đang hoạt động để tiếp nhận khách hàng trước.' };

export function agencyTransferFieldErrors(clients: number, recipient: string): FieldErrors<AgencyTransferField> {
  return clients > 0 && !recipient ? { recipient: recipientRequired } : {};
}
