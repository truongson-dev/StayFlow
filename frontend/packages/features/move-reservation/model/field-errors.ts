import type { FieldErrors } from '@repo/shared/lib';

/** Room move fields in visual order. */
export const moveReservationFieldOrder = ['roomId', 'reason'] as const;
export type MoveReservationField = (typeof moveReservationFieldOrder)[number];

/**
 * Problems of a room move. `targetAvailable` says whether the chosen room is still one of the ready targets for the
 * rest of the stay; the reason follows `moveReservationInputSchema` (1–500 characters after trimming).
 */
export function moveReservationFieldErrors(input: {
  roomId: string;
  targetAvailable: boolean;
  reason: string;
}): FieldErrors<MoveReservationField> {
  const errors: FieldErrors<MoveReservationField> = {};
  if (!input.roomId.trim()) errors.roomId = { key: 'Chọn phòng chuyển đến.' };
  else if (!input.targetAvailable) errors.roomId = { key: 'Phòng đã chọn không còn sẵn sàng. Chọn phòng khác.' };
  const reason = input.reason.trim();
  if (!reason) errors.reason = { key: 'Nhập lý do đổi phòng.' };
  else if (reason.length > 500) errors.reason = { key: 'Lý do đổi phòng tối đa 500 ký tự.' };
  return errors;
}
