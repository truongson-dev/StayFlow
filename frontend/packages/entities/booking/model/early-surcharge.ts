import { ApiRequestError, apiErrorCode } from '@repo/shared/api';
import type { EarlyCheckIn } from './booking.schema';

/**
 * An early check-in surcharge the desk applies or waives; [amount] is null without `billing.folio.read` (I9).
 * [scheduledCheckIn] is the time it runs from (the standard check-in of the arrival's business date for a day stay) and
 * [earlyMinutes] how early the guest is, when the backend states them.
 */
export interface EarlySurchargeDue {
  amount: number | null;
  scheduledCheckIn: string | null;
  earlyMinutes: number;
}

/** The desk's answer to an early check-in surcharge: apply it, waive it (`skip`), or not decided yet. */
export type EarlySurchargeChoiceValue = 'apply' | 'skip' | null;

/**
 * The surcharge of a quote that waits for the desk's decision (B34): owed and not auto-applied by `stay.surcharge`.
 * An auto-applied or zero surcharge needs no decision, nor does a room that cannot check in now (`applicable` false,
 * e.g. before its arrival date, B87).
 */
export function earlySurchargeDue(quote: EarlyCheckIn | null | undefined): EarlySurchargeDue | null {
  if (!quote || !quote.applicable || quote.autoApplyToFolio || quote.tier === 'NONE') return null;
  if (quote.amount !== null && quote.amount <= 0) return null;
  return { amount: quote.amount, scheduledCheckIn: quote.scheduledCheckIn, earlyMinutes: quote.earlyMinutes };
}

/**
 * 409 `BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED`: the check-in (or walk-in, for all its rooms together) owes an early
 * surcharge nobody decided on; resend with `applyEarlySurcharge`. Any other error is null.
 */
export function earlySurchargeAsked(error: unknown): EarlySurchargeDue | null {
  if (apiErrorCode(error) !== 'BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED') return null;
  if (!(error instanceof ApiRequestError) || error.error.kind !== 'http') return null;
  const amount = error.error.params?.amount;
  const scheduledCheckIn = error.error.params?.scheduledCheckIn;
  const earlyMinutes = error.error.params?.earlyMinutes;
  return {
    amount: typeof amount === 'number' ? amount : null,
    scheduledCheckIn: typeof scheduledCheckIn === 'string' ? scheduledCheckIn : null,
    earlyMinutes: typeof earlyMinutes === 'number' ? earlyMinutes : 0,
  };
}

/**
 * What a check-in sends for the surcharge: only a `billing.folio.read` holder may waive it (decision I9), so anyone else
 * always applies it; a folio reader sends their own choice.
 */
export function earlySurchargeDecision(canWaive: boolean, value: EarlySurchargeChoiceValue): EarlySurchargeChoiceValue {
  return canWaive ? value : 'apply';
}
