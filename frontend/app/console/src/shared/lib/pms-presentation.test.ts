import { expect, it } from 'vitest';
import { bookingRoomStatusTone } from './pms-presentation';

it('tones a room by its own status, so a room waiting for check-in never reads like one in house', () => {
  expect(bookingRoomStatusTone('IN_HOUSE')).toBe('success');
  expect(bookingRoomStatusTone('PENDING')).toBe('info');
  expect(bookingRoomStatusTone('CHECKED_OUT')).toBe('neutral');
  expect(bookingRoomStatusTone('SOMETHING_NEW')).toBe('neutral');
});
