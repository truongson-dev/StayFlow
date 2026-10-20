import { describe, expect, it } from 'vitest';
import { EXTERNAL_PMS_PROFILE_ID, NATIVE_PMS_PROFILE_ID, isNativePmsMode, pmsModeOf } from './pms-mode';

describe('pmsModeOf', () => {
  it('derives the PMS mode from the selected profile id', () => {
    expect(pmsModeOf({ pmsProfileId: NATIVE_PMS_PROFILE_ID })).toBe('native');
    expect(pmsModeOf({ pmsProfileId: EXTERNAL_PMS_PROFILE_ID })).toBe('external');
  });
  it('is native only for StayFlow and waits for the accommodation', () => {
    expect(isNativePmsMode({ pmsProfileId: NATIVE_PMS_PROFILE_ID })).toBe(true);
    expect(isNativePmsMode({ pmsProfileId: EXTERNAL_PMS_PROFILE_ID })).toBe(false);
    expect(isNativePmsMode(undefined)).toBe(false);
    expect(isNativePmsMode(null)).toBe(false);
  });
});
