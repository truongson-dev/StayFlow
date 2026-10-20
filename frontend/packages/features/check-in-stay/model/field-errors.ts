import type { Message } from '@repo/shared/i18n';
import type { FieldErrors } from '@repo/shared/lib';

/** The declaration code typed or scanned at the desk. */
export const groupCodeFieldOrder = ['code'] as const;
export type GroupCodeField = (typeof groupCodeFieldOrder)[number];

const groupCodeCopy: Readonly<Record<'empty' | 'other-accommodation' | 'unreadable', Message>> = {
  empty: { key: 'Nhập mã khai báo của khách.' },
  unreadable: { key: 'Mã khai báo gồm 6 chữ cái hoặc chữ số. Kiểm tra lại mã trên bản khai.' },
  'other-accommodation': { key: 'Mã QR này thuộc khách sạn khác. Nhờ khách khai báo lại tại khách sạn này.' },
};

/** Problems of a group code read with `parseCheckinGroupCode`. */
export function groupCodeFieldErrors(
  parsed: { code: string } | { problem: 'empty' | 'other-accommodation' | 'unreadable' },
): FieldErrors<GroupCodeField> {
  return 'problem' in parsed ? { code: groupCodeCopy[parsed.problem] } : {};
}

/**
 * Receiving declared guests into a room, by wizard step: the departure (walk-in only) and the room, the guests, then
 * the confirmations of the final step. The declared check-in and the walk-in reception share these rules.
 */
export const declaredStayFieldOrder = [
  'checkOut',
  'roomId',
  'people',
  'roomType',
  'earlySurcharge',
  'sameGuest',
] as const;
export type DeclaredStayField = (typeof declaredStayFieldOrder)[number];

/**
 * Problems of receiving declared guests. `departure` is the problem of a typed departure (a walk-in sets one, a
 * declared booking already has it); a room is asked once the departure is right. `guests` says why the room drafts
 * are not ready: no guest chosen, or any other incomplete room (over capacity, no adult representative or one born on
 * an invalid date); the active room's `declaredSelection` (`selection`) words a room over capacity or the birth date.
 * `mismatchAcknowledged` is false while the desk has not confirmed a room type other than the declared one;
 * `earlyDecisionMissing` while an early check-in surcharge waits for apply/waive; `sameGuestMissing` while the desk has
 * not said whether the declarer is the booking's guest (`sameGuestQuestion`).
 */
export function declaredStayFieldErrors(input: {
  departure?: 'missing' | 'past' | null;
  roomChosen: boolean;
  guests: 'none' | 'incomplete' | null;
  selection: { overCapacity: boolean; representativeProblem: boolean };
  mismatchAcknowledged: boolean;
  earlyDecisionMissing: boolean;
  sameGuestMissing?: boolean;
}): FieldErrors<DeclaredStayField> {
  const errors: FieldErrors<DeclaredStayField> = {};
  if (input.departure === 'past') errors.checkOut = { key: 'Giờ trả phòng phải ở tương lai.' };
  else if (input.departure) errors.checkOut = { key: 'Chọn giờ trả phòng.' };
  else if (!input.roomChosen) errors.roomId = { key: 'Chọn một phòng đang sẵn sàng để tiếp tục.' };
  if (input.guests)
    errors.people = input.selection.overCapacity
      ? { key: 'Số người vượt sức chứa tối đa của phòng.' }
      : input.selection.representativeProblem
        ? { key: 'Ngày sinh người đại diện chưa hợp lệ.' }
        : input.guests === 'none'
          ? { key: 'Chọn ít nhất một khách vào phòng.' }
          : { key: 'Mỗi phòng cần có khách và người lớn đại diện để tiếp tục.' };
  if (!input.mismatchAcknowledged)
    errors.roomType = { key: 'Xác nhận chọn hạng phòng khác yêu cầu trước khi nhận phòng.' };
  if (input.earlyDecisionMissing) errors.earlySurcharge = { key: 'Chọn tính hoặc miễn phụ thu nhận phòng sớm.' };
  if (input.sameGuestMissing) errors.sameGuest = { key: 'Chọn một đáp án để tiếp tục nhận phòng.' };
  return errors;
}

/** Why one room's `declaredSelection` is not ready, as `declaredStayFieldErrors` reads `guests`. */
export function declaredSelectionGuests(selection: {
  people: readonly unknown[];
  overCapacity: boolean;
  representativeProblem: boolean;
}): 'none' | 'incomplete' | null {
  if (!selection.people.length) return 'none';
  return selection.overCapacity || selection.representativeProblem ? 'incomplete' : null;
}

/** Accepting a QR check-in handoff: the declared guests still waiting for a room. */
export const checkinHandoffFieldOrder = ['people'] as const;
export type CheckinHandoffField = (typeof checkinHandoffFieldOrder)[number];

export function checkinHandoffFieldErrors(waiting: number): FieldErrors<CheckinHandoffField> {
  return waiting > 0 ? {} : { people: { key: 'Không còn khách nào chờ nhận phòng. Kiểm tra lại mã QR với khách.' } };
}
