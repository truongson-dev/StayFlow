import { declaredPersonFieldErrors, type PersonDraft, type PersonRole } from '@repo/entities/checkin-group';
import type { FieldErrors } from '@repo/shared/lib';

export const correctionFields = [
  'fullName',
  'dateOfBirth',
  'gender',
  'nationality',
  'documentType',
  'documentNumber',
  'phone',
  'address',
  'reason',
] as const;
export type CorrectionField = (typeof correctionFields)[number];

export function correctionFieldErrors(
  draft: PersonDraft,
  role: PersonRole,
  today: string,
  reason: string,
): FieldErrors<CorrectionField> {
  const all = declaredPersonFieldErrors(draft, role, today);
  const errors: FieldErrors<CorrectionField> = {};
  for (const field of ['fullName', 'dateOfBirth', 'nationality', 'documentNumber', 'phone', 'address'] as const) {
    if (all[field]) errors[field] = all[field];
  }
  if (!reason.trim()) errors.reason = { key: 'Vui lòng nhập thông tin này.' };
  else if (reason.trim().length > 200 || reason.includes('\u0000')) errors.reason = { key: 'Thông tin quá dài.' };
  return errors;
}
