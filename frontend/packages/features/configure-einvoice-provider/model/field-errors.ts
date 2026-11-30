import type { Message } from '@repo/shared/i18n';
import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import {
  einvoiceProviderInputSchema,
  einvoiceProviderOtpSchema,
  type EinvoiceProviderInput,
} from './configure-einvoice-provider';

/** MISA connection fields in visual order. */
export const einvoiceProviderFieldOrder = [
  'endpoint',
  'taxCode',
  'username',
  'clientId',
  'clientSecret',
  'password',
] as const;
export type EinvoiceProviderField = (typeof einvoiceProviderFieldOrder)[number];

const credentialFields = ['clientId', 'clientSecret', 'password'] as const;
const allCredentials: Message = { key: 'Nhập đủ cả ba thông tin đăng nhập: mã ứng dụng, khóa ứng dụng và mật khẩu.' };
const tooLong = (issue: { code: string }) => issue.code === 'too_big';

export const einvoiceProviderFieldCopy: FieldErrorCopy<EinvoiceProviderField> = {
  endpoint: (issue) =>
    tooLong(issue)
      ? { key: 'Địa chỉ API tối đa 500 ký tự.' }
      : { key: 'Nhập địa chỉ API hợp lệ, bắt đầu bằng https:// hoặc http://.' },
  taxCode: (issue) => (tooLong(issue) ? { key: 'Mã số thuế tối đa 20 ký tự.' } : { key: 'Nhập mã số thuế người bán.' }),
  username: (issue) =>
    tooLong(issue) ? { key: 'Tên đăng nhập tối đa 120 ký tự.' } : { key: 'Nhập tên đăng nhập MISA.' },
  clientId: (issue) => (tooLong(issue) ? { key: 'Mã ứng dụng tối đa 200 ký tự.' } : allCredentials),
  clientSecret: { key: 'Khóa ứng dụng tối đa 500 ký tự.' },
  password: { key: 'Mật khẩu tối đa 200 ký tự.' },
};

/**
 * Problems of a MISA connection draft. The three credentials are all or none; leaving all three blank keeps the
 * stored secret, so they are required only while the hotel has none (`hasSecret`). A missing credential is reported
 * on the first blank one.
 */
export function einvoiceProviderFieldErrors(
  input: EinvoiceProviderInput,
  hasSecret: boolean,
): FieldErrors<EinvoiceProviderField> {
  const errors = zodFieldErrors(
    einvoiceProviderInputSchema.safeParse(input).error,
    einvoiceProviderFieldOrder,
    einvoiceProviderFieldCopy,
  );
  if (errors.clientId === allCredentials) delete errors.clientId;
  const blank = credentialFields.filter((field) => !input[field]?.trim());
  const first = blank[0];
  if (first && (blank.length < credentialFields.length || !hasSecret)) errors[first] ??= allCredentials;
  return errors;
}

/** Why `einvoiceProviderOtpSchema` refuses the emailed code (the value itself, so every refusal is the code's). */
export function einvoiceProviderOtpFieldErrors(code: string): FieldErrors<'code'> {
  return zodFieldErrors(
    einvoiceProviderOtpSchema.safeParse(code).error,
    ['code'],
    { code: { key: 'Nhập đủ 6 chữ số trong email xác nhận.' } },
    () => 'code',
  );
}
