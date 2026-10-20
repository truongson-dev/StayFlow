import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import type { EarlyCheckIn } from './booking.schema';
import { earlySurchargeAsked, earlySurchargeDecision, earlySurchargeDue } from './early-surcharge';

const quote: EarlyCheckIn = {
  applicable: true,
  tier: 'HOURLY',
  scheduledCheckIn: '2026-10-04T07:00:00Z',
  earlyMinutes: 120,
  amount: 200_000,
  autoApplyToFolio: false,
};

const asked = (params?: Record<string, string | number | boolean>) =>
  new ApiRequestError({
    kind: 'http',
    status: 409,
    message: 'Confirm the early check-in surcharge',
    code: 'BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED',
    ...(params ? { params } : {}),
  });

describe('early check-in surcharge', () => {
  it('waits for the desk only when owed, applicable and not auto-applied', () => {
    expect(earlySurchargeDue(quote)).toEqual({
      amount: 200_000,
      scheduledCheckIn: '2026-10-04T07:00:00Z',
      earlyMinutes: 120,
    });
    // Hidden from a desk without billing.folio.read, still owed.
    expect(earlySurchargeDue({ ...quote, amount: null })?.amount).toBeNull();
    expect(earlySurchargeDue({ ...quote, autoApplyToFolio: true })).toBeNull();
    expect(earlySurchargeDue({ ...quote, tier: 'NONE', amount: 0 })).toBeNull();
    // B87: a booking not yet at its arrival date has nothing to decide.
    expect(
      earlySurchargeDue({ ...quote, applicable: false, tier: 'NONE', scheduledCheckIn: null, amount: 0 }),
    ).toBeNull();
    expect(earlySurchargeDue(undefined)).toBeNull();
  });

  it('reads the 409 with the time it runs from and how early the guest is (B90)', () => {
    expect(
      earlySurchargeAsked(asked({ amount: 500_000, scheduledCheckIn: '2026-10-04T07:00:00Z', earlyMinutes: 240 })),
    ).toEqual({
      amount: 500_000,
      scheduledCheckIn: '2026-10-04T07:00:00Z',
      earlyMinutes: 240,
    });
    expect(earlySurchargeAsked(asked())).toEqual({ amount: null, scheduledCheckIn: null, earlyMinutes: 0 });
    expect(
      earlySurchargeAsked(new ApiRequestError({ kind: 'http', status: 409, message: 'x', code: 'OTHER' })),
    ).toBeNull();
  });

  it('applies the surcharge for a desk that may not waive it (I9)', () => {
    expect(earlySurchargeDecision(false, null)).toBe('apply');
    expect(earlySurchargeDecision(false, 'skip')).toBe('apply');
    expect(earlySurchargeDecision(true, null)).toBeNull();
    expect(earlySurchargeDecision(true, 'skip')).toBe('skip');
  });
});
