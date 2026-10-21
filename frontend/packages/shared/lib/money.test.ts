import { describe, expect, it } from 'vitest';
import { formatCompactMoney, formatMoney, parseMoney } from './money';

describe('money', () => {
  it('formats whole đồng in the reader locale', () => {
    expect(formatMoney(1500000, 'vi-VN').replace(/\s/g, ' ')).toBe('1.500.000 ₫');
    expect(formatMoney(-20000, 'en-US')).toContain('20,000');
    expect(formatMoney(1_250_000, 'en-US')).toBe('₫1,250,000');
    expect(formatMoney(0, 'en-US')).toBe('₫0');
  });

  it('shortens đồng for chart axes', () => {
    expect(formatCompactMoney(1_200_000, 'en-US')).toBe('₫1.2M');
    expect(formatCompactMoney(25_000_000, 'en-US')).toBe('₫25M');
    expect(formatCompactMoney(0, 'en-US')).toBe('₫0');
    expect(formatCompactMoney(1_200_000, 'vi-VN').replace(/\s/g, ' ')).toBe('1,2 Tr ₫');
  });

  it('parses typed amounts and rejects anything else', () => {
    expect(parseMoney('1.500.000')).toBe(1500000);
    expect(parseMoney(' 20 000 ')).toBe(20000);
    expect(parseMoney('-50000')).toBeNull();
    expect(parseMoney('-50,000', true)).toBe(-50000);
    expect(parseMoney('0')).toBe(0);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('12a')).toBeNull();
    expect(parseMoney('12,5k')).toBeNull();
  });
});
