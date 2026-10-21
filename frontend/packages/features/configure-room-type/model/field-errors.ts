import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { parseRoomTypeDraft, type RoomTypeDraft } from './draft';
import { roomTypeInputSchema } from './input';

/** Room type editor fields that can be refused, in visual order. */
export const roomTypeFieldOrder = [
  'code',
  'name',
  'standardAdult',
  'standardChildren',
  'maxAdult',
  'maxChildren',
] as const;
export type RoomTypeField = (typeof roomTypeFieldOrder)[number];

const wholeCount = { key: 'Nhập số khách là số nguyên từ 0 trở lên, ví dụ 2.' };

const roomTypeFieldCopy = (draft: ReturnType<typeof parseRoomTypeDraft>): FieldErrorCopy<RoomTypeField> => ({
  code: { key: 'Nhập mã hạng phòng, ví dụ DLX.' },
  name: { key: 'Nhập tên hạng phòng, ví dụ Deluxe hướng biển.' },
  standardAdult: wholeCount,
  standardChildren: wholeCount,
  // Text that is not a count reaches the schema as null (`invalid_type`); otherwise the maximum is under its standard.
  maxAdult: (issue) =>
    issue.code === 'invalid_type'
      ? wholeCount
      : {
          key: 'Sức chứa tối đa không được nhỏ hơn sức chứa tiêu chuẩn. Tăng lên ít nhất {0}.',
          values: [draft.standardAdult],
        },
  maxChildren: (issue) =>
    issue.code === 'invalid_type'
      ? wholeCount
      : {
          key: 'Sức chứa tối đa không được nhỏ hơn sức chứa tiêu chuẩn. Tăng lên ít nhất {0}.',
          values: [draft.standardChildren],
        },
});

/**
 * Problems of a room type draft; `takenCodes` are the codes of the hotel's other items, discontinued ones included.
 * Every capacity is required and must be a whole count; each maximum must also cover its standard capacity.
 */
export function roomTypeFieldErrors(draft: RoomTypeDraft, takenCodes: readonly string[]): FieldErrors<RoomTypeField> {
  const parsed = parseRoomTypeDraft(draft);
  const errors = zodFieldErrors(
    roomTypeInputSchema.safeParse(parsed).error,
    roomTypeFieldOrder,
    roomTypeFieldCopy(parsed),
  );
  if (!errors.code && takenCodes.includes(draft.code.trim()))
    errors.code = { key: 'Mã này đã được dùng, kể cả ở hạng phòng đã ngừng sử dụng. Hãy chọn mã khác.' };
  return errors;
}
