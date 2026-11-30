import { describe, expect, it } from 'vitest';
import {
  bookingRoomStatusSchema,
  bookingSourceSchema,
  bookingStatusSchema,
  ratePlanSchema,
} from '../model/booking.schema';
import {
  bookingCodeLabel,
  bookingRoomCodes,
  bookingRoomStatusLabels,
  bookingSourceLabels,
  bookingStatusLabels,
  minutesLabel,
  ratePlanLabels,
  bookingContactGuest,
  bookingSummaryGuest,
  tapeGuestLabel,
  tapeShortCode,
  tapeShortName,
} from './booking-copy';

const keysOf = (labels: object) => Object.keys(labels).sort();
const distinct = (labels: object) => {
  const keys = Object.values(labels).map((label: { key: string }) => label.key);
  return new Set(keys).size === keys.length;
};

describe('booking copy', () => {
  it('names every rate plan and says minutes as hours and minutes (R5-24)', () => {
    expect(keysOf(ratePlanLabels)).toEqual([...ratePlanSchema.options].sort());
    expect(distinct(ratePlanLabels)).toBe(true);
    expect(minutesLabel(402)).toEqual({ key: '{0} giờ {1} phút', values: [6, 42] });
    expect(minutesLabel(120)).toEqual({ key: '{0} giờ', values: [2] });
    expect(minutesLabel(45)).toEqual({ key: '{0} phút', values: [45] });
  });

  it('labels every booking status, booking room status and source the server can send', () => {
    expect(keysOf(bookingStatusLabels)).toEqual([...bookingStatusSchema.options].sort());
    expect(keysOf(bookingRoomStatusLabels)).toEqual([...bookingRoomStatusSchema.options].sort());
    expect(keysOf(bookingSourceLabels)).toEqual([...bookingSourceSchema.options].sort());
  });

  it('keeps each label distinct within its set', () => {
    expect(distinct(bookingStatusLabels)).toBe(true);
    expect(distinct(bookingRoomStatusLabels)).toBe(true);
    expect(distinct(bookingSourceLabels)).toBe(true);
  });

  it('names a room due to arrive and a direct booking one way in every app', () => {
    expect(bookingRoomStatusLabels.PENDING).toEqual({ key: 'Chờ nhận phòng' });
    expect(bookingSourceLabels.DIRECT).toEqual({ key: 'Đặt trực tiếp' });
  });

  it('labels a tape bar by its guest, marks the booker standing in and never relabels a missing name (C01)', () => {
    expect(tapeGuestLabel({ guestName: 'Lan', guestNameSource: 'OCCUPANT' })).toEqual({
      name: 'Lan',
      role: { key: 'Khách ở phòng' },
    });
    expect(tapeGuestLabel({ guestName: 'Agent', guestNameSource: 'BOOKER' })).toEqual({
      name: 'Agent',
      role: { key: 'Người đặt' },
    });
    expect(tapeGuestLabel({ guestName: null, guestNameSource: 'ANONYMISED' })).toEqual({
      name: null,
      missing: { key: 'Đã xóa' },
    });
    expect(tapeGuestLabel({ guestName: null, guestNameSource: 'NONE' })).toEqual({
      name: null,
      missing: { key: 'Chưa có tên khách' },
    });
    // A server before C01 sent only the booker's name.
    expect(tapeGuestLabel({ guestName: 'Agent' })).toEqual({ name: 'Agent', role: { key: 'Người đặt' } });
    expect(tapeGuestLabel({ guestName: null })).toEqual({ name: null, missing: { key: 'Chưa có tên khách' } });
  });

  it('names the guest of a booking row, or says the profile was deleted', () => {
    const row = { bookerName: 'An', stayingGuestName: null, bookerErased: false, stayingGuestErased: false };
    expect(bookingSummaryGuest(row)).toEqual({ name: 'An' });
    expect(bookingSummaryGuest({ ...row, stayingGuestName: 'Bình' })).toEqual({ name: 'Bình' });
    expect(bookingSummaryGuest({ ...row, bookerName: null, bookerErased: true })).toEqual({ name: null, erased: true });
    expect(bookingSummaryGuest({ bookerName: null })).toEqual({ name: null, erased: false });
    expect(bookingContactGuest({ fullName: 'An', erased: false })).toEqual({ name: 'An' });
    expect(bookingContactGuest({ fullName: null, erased: true })).toEqual({ name: null, erased: true });
    expect(bookingContactGuest({ fullName: null, erased: false })).toEqual({ name: null, erased: false });
  });

  it('leaves a code from a newer server unlabelled instead of reading the prototype', () => {
    expect(bookingCodeLabel(bookingStatusLabels, 'NO_SHOW')).toEqual({ key: 'Không đến' });
    expect(bookingCodeLabel(bookingStatusLabels, 'WAITLISTED')).toBeUndefined();
    expect(bookingCodeLabel(bookingSourceLabels, 'constructor')).toBeUndefined();
  });

  it('shortens a name and a booking code for a one-night tape bar (R7-11)', () => {
    expect(tapeShortName('Đỗ Thanh Hà')).toBe('Đ.T. Hà');
    expect(tapeShortName('  Lukas   Fischer ')).toBe('L. Fischer');
    expect(tapeShortName('nguyễn văn an bình')).toBe('N.V.A. bình');
    expect(tapeShortName('Madonna')).toBe('Madonna');
    expect(tapeShortName('Công ty TNHH Du lịch Biển Xanh')).toBe('Công ty TNHH Du lịch Biển Xanh');
    expect(tapeShortCode('BK26-0074')).toBe('#0074');
    expect(tapeShortCode('LEGACY')).toBe('LEGACY');
    expect(tapeShortCode('BK26-')).toBe('BK26-');
  });
});

it('uses active room numbers and keeps historical identity only for ended bookings', () => {
  expect(
    bookingRoomCodes([
      { roomCode: '101', status: 'CHECKED_OUT' },
      { roomCode: '202', status: 'IN_HOUSE' },
      { roomCode: '203', status: 'CANCELLED' },
    ]),
  ).toEqual(['202']);
  expect(bookingRoomCodes([{ roomCode: null, status: 'PENDING' }])).toEqual([]);
  expect(
    bookingRoomCodes([
      { roomCode: '101', status: 'CHECKED_OUT' },
      { roomCode: '203', status: 'CANCELLED' },
    ]),
  ).toEqual(['101']);
});
