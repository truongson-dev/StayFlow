import { apiErrorField } from '@repo/shared/api';
import { zodFieldErrors, type FieldErrorCopy, type FieldErrors } from '@repo/shared/lib';
import { roomInputSchema, type RoomInput } from './input';

/** Room editor fields in visual order. */
export const roomFieldOrder = ['code', 'name', 'floorId', 'roomTypeId', 'roomStatusId'] as const;
export type RoomField = (typeof roomFieldOrder)[number];

export const roomFieldCopy: FieldErrorCopy<RoomField> = {
  code: { key: 'Nhập số phòng, ví dụ 101.' },
  name: { key: 'Tên phòng không được chỉ có khoảng trắng.' },
  floorId: { key: 'Chọn tầng của phòng.' },
  roomTypeId: { key: 'Chọn hạng phòng.' },
  roomStatusId: { key: 'Chọn trạng thái ban đầu của phòng.' },
};

/**
 * The room as it is sent: the name is optional (RoomRequest.name is nullable), so an empty or blank name means
 * "no name" instead of a value the backend would refuse.
 */
export function normalizeRoomInput(input: RoomInput): RoomInput {
  return { ...input, name: input.name?.trim() || null };
}

export function roomFieldErrors(input: RoomInput): FieldErrors<RoomField> {
  return zodFieldErrors(roomInputSchema.safeParse(normalizeRoomInput(input)).error, roomFieldOrder, roomFieldCopy);
}

/** The editor field a refused save names, when the backend reports one. */
export function roomServerField(error: unknown): RoomField | undefined {
  const field = apiErrorField(error);
  return roomFieldOrder.find((name) => name === field);
}
