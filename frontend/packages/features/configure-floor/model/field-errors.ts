import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { floorInputSchema, type FloorInput } from './input';

/** Floor editor fields in visual order; the display order is a stepper that cannot leave its range. */
export const floorFieldOrder = ['code', 'name'] as const;
export type FloorField = (typeof floorFieldOrder)[number];

export const floorFieldCopy: FieldErrorCopy<FloorField> = {
  code: { key: 'Nhập mã tầng, ví dụ T3.' },
  name: { key: 'Nhập tên tầng, ví dụ Tầng 3.' },
};

/** Problems of a floor draft; `takenCodes` are the codes of the hotel's other items, discontinued ones included. */
export function floorFieldErrors(input: FloorInput, takenCodes: readonly string[]): FieldErrors<FloorField> {
  const errors = zodFieldErrors(floorInputSchema.safeParse(input).error, floorFieldOrder, floorFieldCopy);
  if (!errors.code && takenCodes.includes(input.code.trim()))
    errors.code = { key: 'Mã này đã được dùng, kể cả ở tầng đã ngừng sử dụng. Hãy chọn mã khác.' };
  return errors;
}
