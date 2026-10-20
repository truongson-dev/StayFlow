import { ZodError } from 'zod';
import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';

/** The receive dialog's fields, in visual order. */
export const receiveReservationFieldOrder = ['roomId', 'checkOut', 'people', 'earlySurcharge'] as const;
export type ReceiveReservationField = (typeof receiveReservationFieldOrder)[number];

/** The dialog field that shows a refusal of `receiveReservationInputSchema` at `path`. */
function fieldAt(path: readonly PropertyKey[]): ReceiveReservationField | undefined {
  const [key] = path;
  if (key === 'people' || key === 'checkinGroupCode') return 'people';
  if (key === 'applyEarlySurcharge') return 'earlySurcharge';
  return receiveReservationFieldOrder.find((field) => field === key);
}

/**
 * Why the dialog cannot receive the guests yet. `error` is the refusal of `receiveReservationInputSchema` for the
 * request it would send; the rest is what the schema cannot see: the chosen room no longer available
 * (`roomGone`), a check-out not after now, the room type's capacity, and an early check-in surcharge the server
 * asked about but nobody chose.
 *
 * Person issues belong to `manualPeopleFieldErrors`, which validates every editable person-schema field.
 * Only the collection maximum and the declared-group rule belong beside the add-person control.
 */
export function receiveReservationFieldErrors(input: {
  error: ZodError | null | undefined;
  roomGone: boolean;
  checkOutAfterNow: boolean;
  overCapacity: boolean;
  earlyUndecided: boolean;
}): FieldErrors<ReceiveReservationField> {
  const issues = input.error?.issues.filter((issue) => issue.path[0] !== 'people') ?? [];
  const errors = zodFieldErrors(
    issues.length ? new ZodError(issues) : null,
    receiveReservationFieldOrder,
    {
      roomId: { key: 'Chọn một phòng đang sẵn sàng để tiếp tục.' },
      checkOut: { key: 'Giờ trả phòng phải sau thời điểm hiện tại.' },
      people: { key: 'Người ở đã khai báo trước phải được nhận cùng mã nhóm khai báo.' },
      earlySurcharge: { key: 'Chọn tính hoặc miễn phụ thu nhận phòng sớm.' },
    },
    fieldAt,
  );
  const maximum = input.error?.issues.find(
    (issue) => issue.path[0] === 'people' && issue.path.length === 1 && issue.code === 'too_big',
  );
  if (maximum?.code === 'too_big') errors.people = { key: 'Tối đa {0} người ở.', values: [Number(maximum.maximum)] };
  if (input.roomGone) errors.roomId ??= { key: 'Phòng đã chọn không còn sẵn sàng. Chọn phòng khác.' };
  if (!input.checkOutAfterNow) errors.checkOut ??= { key: 'Giờ trả phòng phải sau thời điểm hiện tại.' };
  if (input.overCapacity)
    errors.people ??= { key: 'Số người vượt sức chứa của hạng phòng. Vui lòng chọn phòng phù hợp.' };
  if (input.earlyUndecided) errors.earlySurcharge ??= { key: 'Chọn tính hoặc miễn phụ thu nhận phòng sớm.' };
  return errors;
}
