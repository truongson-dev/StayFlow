import { describe, expect, it } from 'vitest';
import { groupMoneyDraft, moneyGroupSeparator } from './money-draft';

describe('money draft', () => {
  it('groups typed digits with the locale separator', () => {
    expect(moneyGroupSeparator('vi-VN')).toBe('.');
    expect(moneyGroupSeparator('en-US')).toBe(',');
    expect(groupMoneyDraft('3056400', 'vi-VN')).toBe('3.056.400');
    expect(groupMoneyDraft('3.056.4001', 'vi-VN')).toBe('30.564.001');
    expect(groupMoneyDraft('3,056,400', 'en-US')).toBe('3,056,400');
    expect(groupMoneyDraft('007', 'vi-VN')).toBe('7');
    expect(groupMoneyDraft('', 'vi-VN')).toBe('');
  });

  it('keeps a leading minus only for signed amounts', () => {
    expect(groupMoneyDraft('-50000', 'vi-VN', true)).toBe('-50.000');
    expect(groupMoneyDraft('-50000', 'vi-VN')).toBe('50.000');
    expect(groupMoneyDraft('-', 'vi-VN', true)).toBe('-');
  });
});
