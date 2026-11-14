import { describe, expect, it } from 'vitest';
import { expiryFields, zonedExpiry } from './zoned-expiry';

describe('reservation expiry form', () => {
  it('reads the fields on the accommodation clock and emits whole-second precision', () => {
    expect(zonedExpiry('29/02/2028', '14:35', 'Asia/Ho_Chi_Minh')).toBe('2028-02-29T07:35:00.000Z');
    expect(zonedExpiry('29/02/2028', '14:35', 'Asia/Tokyo')).toBe('2028-02-29T05:35:00.000Z');
    // Midnight in the hotel is still the previous UTC day.
    expect(zonedExpiry('01/03/2028', '00:00', 'Asia/Ho_Chi_Minh')).toBe('2028-02-29T17:00:00.000Z');
  });
  it('fills the fields from an instant on the accommodation clock', () => {
    expect(expiryFields('2028-02-29T17:00:00Z', 'Asia/Ho_Chi_Minh')).toEqual({ date: '01/03/2028', time: '00:00' });
    const fields = expiryFields('2028-02-29T07:35:00Z', 'Asia/Ho_Chi_Minh');
    expect(zonedExpiry(fields.date, fields.time, 'Asia/Ho_Chi_Minh')).toBe('2028-02-29T07:35:00.000Z');
  });
  it.each([
    ['29/02/2027', '14:35'],
    ['31/04/2028', '14:35'],
    ['00/01/2028', '14:35'],
    ['01/13/2028', '14:35'],
    ['01/01/2028', '24:00'],
    ['01/01/2028', '12:60'],
    ['2028-01-01', '12:00'],
    ['01/01/2028', ''],
    ['', '12:00'],
  ])('rejects invalid or incomplete date/time %s %s', (date, time) => {
    expect(zonedExpiry(date, time, 'Asia/Ho_Chi_Minh')).toBeNull();
  });
});
