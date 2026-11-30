import { z } from 'zod';
import { subscriptionPriceSchema } from './subscription.schema';

export const pricedComboCodes = ['STARTER', 'PRO', 'BUSINESS'] as const;
export const pricedComboCodeSchema = z.enum(pricedComboCodes);
export type PricedComboCode = z.infer<typeof pricedComboCodeSchema>;
export const comboDiscountTerms = [3, 6, 12] as const;
export type ComboDiscountTerm = (typeof comboDiscountTerms)[number];
export const comboDiscountTermSchema = z.literal(comboDiscountTerms);
const comboPriceTermSchema = z.literal([1, ...comboDiscountTerms] as const);
export const comboAmountSchema = z.number().int().min(0).max(100000000000);
export const comboDiscountBpsSchema = z.number().int().min(0).max(9999);
export const adminSubscriptionPricesSchema = z.object({
  code: pricedComboCodeSchema,
  versionId: z.string().min(1),
  prices: z.array(
    z.object({
      months: comboPriceTermSchema,
      amount: comboAmountSchema.nullable(),
      discountBps: comboDiscountBpsSchema.nullable(),
      estimated: z.boolean(),
    }),
  ),
});
export type AdminSubscriptionPrices = z.infer<typeof adminSubscriptionPricesSchema>;

export const subscriptionPricesSchema = z.object({
  code: pricedComboCodeSchema,
  prices: z
    .array(
      subscriptionPriceSchema.extend({
        months: comboPriceTermSchema,
        amount: comboAmountSchema,
      }),
    )
    .max(4)
    .refine((prices) => new Set(prices.map((price) => price.months)).size === prices.length),
});
export type SubscriptionPrices = z.infer<typeof subscriptionPricesSchema>;

/** Presentation only: the charged term total always comes from the API, never a client discount formula. */
export function subscriptionTermPrice(prices: SubscriptionPrices['prices'], months: number) {
  const term = prices.find((price) => price.months === months);
  if (!term) return null;
  const monthly = prices.find((price) => price.months === 1);
  const original = monthly ? monthly.amount * months : null;
  return {
    total: term.amount,
    original,
    // The per-month line is a hint, shown to the nearest 1,000 VND like every other price.
    equivalentMonthly: Math.round(term.amount / months / 1000) * 1000,
    savingsPercent: original && term.amount < original ? Math.round((1 - term.amount / original) * 100) : 0,
  };
}

export function subscriptionMaxSavings(catalog: readonly SubscriptionPrices[]): number {
  return Math.max(
    0,
    ...catalog.flatMap((plan) =>
      plan.prices.map((price) => subscriptionTermPrice(plan.prices, price.months)?.savingsPercent ?? 0),
    ),
  );
}
