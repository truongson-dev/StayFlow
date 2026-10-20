import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { changeRoomStatusSchema, type ChangeRoomStatusInput } from './change-room-status';

/** Room status change fields in visual order. */
export const roomStatusChangeFieldOrder = ['statusId', 'reason'] as const;
export type RoomStatusChangeField = (typeof roomStatusChangeFieldOrder)[number];

const statusCopy = { key: 'Chọn trạng thái mới cho phòng.' };

/**
 * Why `changeRoomStatusSchema` refuses the change the dialog sends, by field. The status must also be one of the
 * hotel's statuses (`known`) and differ from the room's current one: the schema cannot know either.
 */
export function roomStatusChangeFieldErrors(
  input: ChangeRoomStatusInput,
  { known, currentStatusId }: { known: boolean; currentStatusId: string },
): FieldErrors<RoomStatusChangeField> {
  const errors = zodFieldErrors(changeRoomStatusSchema.safeParse(input).error, roomStatusChangeFieldOrder, {
    statusId: statusCopy,
    reason: (issue) =>
      issue.code === 'too_big' ? { key: 'Lý do tối đa 500 ký tự.' } : { key: 'Nhập lý do thay đổi trạng thái phòng.' },
  });
  if (!known || input.statusId === currentStatusId) errors.statusId ??= statusCopy;
  return errors;
}
