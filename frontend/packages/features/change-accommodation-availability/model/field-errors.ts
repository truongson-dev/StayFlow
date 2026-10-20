import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { availabilityCodeSchema } from './code';

/** The suspension confirmation step's only field. */
export const availabilityCodeFieldOrder = ['code'] as const;
export type AvailabilityCodeField = (typeof availabilityCodeFieldOrder)[number];

/** Why `availabilityCodeSchema` refuses the typed code (the value itself, so every refusal is the code's). */
export function availabilityCodeFieldErrors(code: string): FieldErrors<AvailabilityCodeField> {
  return zodFieldErrors(
    availabilityCodeSchema.safeParse(code).error,
    availabilityCodeFieldOrder,
    { code: { key: 'Nhập đủ 6 chữ số trong email xác nhận.' } },
    () => 'code',
  );
}
