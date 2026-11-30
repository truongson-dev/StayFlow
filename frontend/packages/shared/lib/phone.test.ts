import { describe, expect, it } from 'vitest';
import { formatPhone, samePhone } from './phone';

describe('formatPhone', () => {
  it('groups Vietnamese mobiles, landlines and +84 numbers', () => {
    expect(formatPhone('0905123456')).toBe('0905 123 456');
    expect(formatPhone('02363555068')).toBe('0236 3555 068');
    expect(formatPhone('+84905123456')).toBe('+84 905 123 456');
    expect(formatPhone(' 0905.123.456 ')).toBe('0905 123 456');
  });

  it('keeps any other number as typed', () => {
    expect(formatPhone('+4915165489721')).toBe('+4915165489721');
    expect(formatPhone('1900 1234')).toBe('1900 1234');
    expect(formatPhone('0236 3555 068 ext 12')).toBe('0236 3555 068 ext 12');
    expect(formatPhone('')).toBe('');
  });

  it('compares numbers by their digits', () => {
    expect(samePhone('0236 3555 068', '02363555068')).toBe(true);
    expect(samePhone('0236 3555 069', '02363555068')).toBe(false);
  });
});
