import { describe, expect, it } from 'vitest';
import { vi } from './vi';
import { en } from './en';
import { ko } from './ko';

describe('landing pricing catalog mapping', () => {
  it('uses the same catalog codes and terms in every language', () => {
    for (const content of [vi, en, ko]) {
      expect(content.pricing.tiers.map((tier) => tier.code)).toEqual(['STARTER', 'PRO', 'BUSINESS', 'ENTERPRISE']);
      expect(content.pricing.durations.map((duration) => duration.months)).toEqual([1, 3, 6, 12]);
      expect(content.pricing.tiers.find((tier) => tier.code === 'ENTERPRISE')?.customPrice).toBeTruthy();
    }
  });
});
