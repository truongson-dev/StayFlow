import { describe, expect, it } from 'vitest';
import {
  checkinHandoffFieldErrors,
  declaredSelectionGuests,
  declaredStayFieldErrors,
  groupCodeFieldErrors,
} from './field-errors';

describe('group code field errors', () => {
  it('says why a code cannot be opened', () => {
    expect(groupCodeFieldErrors({ problem: 'empty' }).code).toEqual({ key: 'Nhập mã khai báo của khách.' });
    expect(groupCodeFieldErrors({ problem: 'unreadable' }).code).toBeDefined();
    expect(groupCodeFieldErrors({ problem: 'other-accommodation' }).code).toBeDefined();
    expect(groupCodeFieldErrors({ code: 'ABC123' })).toEqual({});
  });
});

describe('declared stay field errors', () => {
  const noProblem = { overCapacity: false, representativeProblem: false };
  const valid = {
    roomChosen: true,
    guests: null,
    selection: noProblem,
    mismatchAcknowledged: true,
    earlyDecisionMissing: false,
  } as const;
  it('accepts a complete check-in or walk-in', () => {
    expect(declaredStayFieldErrors(valid)).toEqual({});
    expect(declaredStayFieldErrors({ ...valid, departure: null })).toEqual({});
  });
  it('names each missing choice on its step', () => {
    expect(
      Object.keys(
        declaredStayFieldErrors({
          roomChosen: false,
          guests: 'none',
          selection: noProblem,
          mismatchAcknowledged: false,
          earlyDecisionMissing: true,
        }),
      ),
    ).toEqual(['roomId', 'people', 'roomType', 'earlySurcharge']);
  });
  it('asks the desk whether the declarer is the booking guest, only while that is unanswered', () => {
    expect(declaredStayFieldErrors({ ...valid, sameGuestMissing: true }).sameGuest).toEqual({
      key: 'Chọn một đáp án để tiếp tục nhận phòng.',
    });
    expect(declaredStayFieldErrors({ ...valid, sameGuestMissing: false })).toEqual({});
  });
  it('asks for a departure before a room', () => {
    const errors = declaredStayFieldErrors({ ...valid, departure: 'past', roomChosen: false });
    expect(errors.checkOut).toEqual({ key: 'Giờ trả phòng phải ở tương lai.' });
    expect(errors.roomId).toBeUndefined();
    expect(declaredStayFieldErrors({ ...valid, departure: 'missing' }).checkOut).toEqual({
      key: 'Chọn giờ trả phòng.',
    });
    expect(declaredStayFieldErrors({ ...valid, roomChosen: false }).roomId).toEqual({
      key: 'Chọn một phòng đang sẵn sàng để tiếp tục.',
    });
  });
  it('words why the rooms are not ready, a full room before a birth date', () => {
    expect(declaredStayFieldErrors({ ...valid, guests: 'none' }).people).toEqual({
      key: 'Chọn ít nhất một khách vào phòng.',
    });
    expect(declaredStayFieldErrors({ ...valid, guests: 'incomplete' }).people).toEqual({
      key: 'Mỗi phòng cần có khách và người lớn đại diện để tiếp tục.',
    });
    expect(
      declaredStayFieldErrors({
        ...valid,
        guests: 'incomplete',
        selection: { overCapacity: true, representativeProblem: true },
      }).people,
    ).toEqual({ key: 'Số người vượt sức chứa tối đa của phòng.' });
    expect(
      declaredStayFieldErrors({
        ...valid,
        guests: 'incomplete',
        selection: { ...noProblem, representativeProblem: true },
      }).people,
    ).toEqual({ key: 'Ngày sinh người đại diện chưa hợp lệ.' });
    expect(
      declaredStayFieldErrors({ ...valid, selection: { overCapacity: true, representativeProblem: true } }),
    ).toEqual({});
  });
  it('reads one room selection as ready, empty or incomplete', () => {
    expect(declaredSelectionGuests({ people: [], ...noProblem })).toBe('none');
    expect(declaredSelectionGuests({ people: [{}], overCapacity: true, representativeProblem: false })).toBe(
      'incomplete',
    );
    expect(declaredSelectionGuests({ people: [{}], ...noProblem })).toBeNull();
  });
});

describe('check-in handoff field errors', () => {
  it('refuses a group with nobody left to receive', () => {
    expect(checkinHandoffFieldErrors(0).people).toBeDefined();
    expect(checkinHandoffFieldErrors(2)).toEqual({});
  });
});
