import { describe, expect, it } from 'vitest';
import { arrivalContactMatch, bookingPhoneKey } from './arrival-contact';

describe('reception contact comparison', () => {
  const expected = { fullName: 'Nguyễn An', phone: '0905123456' };
  it('matches a declared companion with equivalent international formatting', () => {
    expect(
      arrivalContactMatch(expected, [
        { fullName: 'Trần Bình', phone: '0905111222' },
        { fullName: ' NGUYỄN   AN ', phone: '+84 905 123 456' },
      ]),
    ).toBe('match');
  });
  it('does not identify someone by name alone or a shared phone alone', () => {
    expect(arrivalContactMatch(expected, [{ ...expected, phone: '0905111222' }])).toBe('mismatch');
    expect(arrivalContactMatch(expected, [{ ...expected, fullName: 'Trần Bình' }])).toBe('mismatch');
  });
  it('labels legacy or incomplete contacts unknown instead of assuming a match', () => {
    expect(arrivalContactMatch({ fullName: 'Nguyễn An' }, [expected])).toBe('unknown');
    expect(arrivalContactMatch(expected, [{ fullName: 'Nguyễn An' }])).toBe('unknown');
    expect(arrivalContactMatch(expected, [])).toBe('unknown');
  });
  it('preserves other country codes and does not normalize letters into an identity', () => {
    expect(bookingPhoneKey('+1 (202) 555-0123')).toBe('+12025550123');
    expect(bookingPhoneKey('phone0905123456')).toBe('');
    expect(bookingPhoneKey('0084 905 123456')).toBe(expected.phone);
  });
});
