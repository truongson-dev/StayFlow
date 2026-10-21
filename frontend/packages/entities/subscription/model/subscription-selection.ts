import { z } from 'zod';

export const subscriptionMonthsSchema = z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]);
/**
 * An Owner has one subscription, so the server derives the operation of a purchase and no client sends it: the same
 * plan with the same clusters is a RENEW that follows the current period, anything else is a CHANGE that replaces the
 * current plan from its activation at the full price. It is only read back on a request, for the review screens.
 */
export const subscriptionOperationSchema = z.enum(['RENEW', 'CHANGE']);
export type SubscriptionOperation = z.infer<typeof subscriptionOperationSchema>;

export const subscriptionQuoteSchema = z.object({
  token: z.string(),
  planCode: z.string(),
  optionCodes: z.array(z.string()),
  optionQuantities: z.record(z.string(), z.number().int().min(1).max(100000)).default({}),
  capacityViolations: z
    .array(
      z.object({
        // `coverage`: the purchase leaves a place of the plan empty; `used` hotels are chosen, `limit` are needed.
        resource: z.enum(['properties', 'rooms', 'staff', 'coverage']),
        used: z.number().int().nonnegative(),
        limit: z.number().int().positive(),
      }),
    )
    .default([]),
  months: z.number().int(),
  amount: z.number().int().nonnegative(),
  propertyLimit: z.number().int().positive(),
  roomLimit: z.number().int().positive(),
  staffLimit: z.number().int().positive(),
  lines: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      amount: z.number().int().nonnegative(),
      quantity: z.number().int().positive().default(1),
    }),
  ),
  /** The period the save would leave: after the current one for a renewal, from now for a change. */
  startsAt: z.string(),
  expiresAt: z.string(),
  /** The plan this purchase ends when it is activated; null for a renewal and for a first purchase. */
  replacedPlan: z.object({ code: z.string(), name: z.string() }).nullable(),
});
export type SubscriptionQuote = z.infer<typeof subscriptionQuoteSchema>;
