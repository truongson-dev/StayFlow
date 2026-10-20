import type { FieldErrors } from '@repo/shared/lib';

/** Hotel details fields that can be refused, in visual order. */
export const accommodationFieldOrder = ['name', 'code'] as const;
export type AccommodationField = (typeof accommodationFieldOrder)[number];

/** Problems of the hotel details draft: the name and the code are required. */
export function accommodationFieldErrors(input: { name: string; code: string }): FieldErrors<AccommodationField> {
  const errors: FieldErrors<AccommodationField> = {};
  if (!input.name.trim()) errors.name = { key: 'Nhập tên khách sạn.' };
  if (!input.code.trim()) errors.code = { key: 'Nhập mã khách sạn.' };
  return errors;
}

/** The full hotel details form (Extension), where the type is typed in as well: name, code and type are required. */
export const accommodationDetailsFieldOrder = ['name', 'code', 'type'] as const;
export type AccommodationDetailsField = (typeof accommodationDetailsFieldOrder)[number];

export function accommodationDetailsFieldErrors(input: {
  name: string;
  code: string;
  type: string;
}): FieldErrors<AccommodationDetailsField> {
  const errors: FieldErrors<AccommodationDetailsField> = accommodationFieldErrors(input);
  if (!input.type.trim()) errors.type = { key: 'Nhập loại hình khách sạn.' };
  return errors;
}
