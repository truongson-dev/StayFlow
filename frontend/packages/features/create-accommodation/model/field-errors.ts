import type { Message } from '@repo/shared/i18n';
import type { FieldErrors } from '@repo/shared/lib';
import { createAccommodationInputSchema, type CreateAccommodationInput } from './create-accommodation.schema';

/** The onboarding wizard's fields, in visual order: the hotel step, then its owner. */
export const clientFieldOrder = [
  'name',
  'code',
  'type',
  'ownerId',
  'ownerName',
  'ownerEmail',
  'ownerPhone',
  'ownerPassword',
] as const;
export type ClientField = (typeof clientFieldOrder)[number];

/** Each schema path the wizard can type, with the field that shows it and its copy. */
const paths: Readonly<Record<string, { field: ClientField; message: Message }>> = {
  'accommodation.name': { field: 'name', message: { key: 'Nhập tên khách sạn.' } },
  'accommodation.code': { field: 'code', message: { key: 'Nhập mã khách sạn.' } },
  'accommodation.type': { field: 'type', message: { key: 'Chọn mô hình khách sạn.' } },
  ownerId: { field: 'ownerId', message: { key: 'Chọn chủ khách sạn hiện có.' } },
  'customer.name': { field: 'ownerName', message: { key: 'Nhập họ tên chủ khách sạn, tối đa 200 ký tự.' } },
  'customer.email': { field: 'ownerEmail', message: { key: 'Nhập email đăng nhập đúng định dạng.' } },
  'customer.phone': { field: 'ownerPhone', message: { key: 'Số điện thoại tối đa 50 ký tự.' } },
  'customer.password': { field: 'ownerPassword', message: { key: 'Mật khẩu từ 6 đến 128 ký tự, có chữ và số.' } },
};

/**
 * Why `createAccommodationInputSchema` refuses the wizard's request, by field. An existing owner is required once
 * "Chọn tài khoản có sẵn" is picked (the request then carries `ownerId`, which must not be blank).
 */
export function clientFieldErrors(input: CreateAccommodationInput): FieldErrors<ClientField> {
  const errors: FieldErrors<ClientField> = {};
  const result = createAccommodationInputSchema.safeParse(input);
  if (result.success) return errors;
  for (const issue of result.error.issues) {
    const entry = paths[issue.path.join('.')];
    if (entry && !errors[entry.field]) errors[entry.field] = entry.message;
  }
  return errors;
}
