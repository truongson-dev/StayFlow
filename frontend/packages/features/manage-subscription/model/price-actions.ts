import { mutationOptions, queryOptions, type QueryClient } from '@tanstack/react-query';
import {
  adminSubscriptionPricesSchema,
  comboAmountSchema,
  comboDiscountBpsSchema,
  comboDiscountTerms,
  comboDiscountTermSchema,
  pricedComboCodeSchema,
  subscriptionKeys,
  type AdminSubscriptionPrices,
  type ComboDiscountTerm,
} from '@repo/entities/subscription';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { parseMoney } from '@repo/shared/lib';
import { z } from 'zod';

const changeSchema = z.object({
  code: pricedComboCodeSchema,
  expectedVersionId: z.string().min(1),
  monthlyAmount: comboAmountSchema.optional(),
  discounts: z.array(z.object({ months: comboDiscountTermSchema, discountBps: comboDiscountBpsSchema })).max(3),
});
const batchSchema = z.object({ changes: z.array(changeSchema).min(1).max(3) });
type PriceChange = z.infer<typeof changeSchema>;

export type ComboPriceDraft = {
  monthly: string;
  discounts: Record<ComboDiscountTerm, string>;
};

export function comboPriceDraft(plan: AdminSubscriptionPrices, locale: string): ComboPriceDraft {
  const monthly = plan.prices.find((price) => price.months === 1)?.amount;
  const discount = (months: ComboDiscountTerm) => {
    const bps = plan.prices.find((price) => price.months === months)?.discountBps;
    return bps == null ? '' : new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(bps / 100);
  };
  return {
    monthly: monthly == null ? '' : new Intl.NumberFormat(locale).format(monthly),
    discounts: { 3: discount(3), 6: discount(6), 12: discount(12) },
  };
}

function parseDiscountBps(text: string): number | null {
  const match = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function comboPriceChange(plan: AdminSubscriptionPrices, draft: ComboPriceDraft) {
  const currentMonthly = plan.prices.find((price) => price.months === 1)?.amount ?? null;
  const monthly = parseMoney(draft.monthly);
  const monthlyChanged = currentMonthly !== monthly || (monthly == null && !!draft.monthly.trim());
  const terms = comboDiscountTerms.map((months) => {
    const term = plan.prices.find((price) => price.months === months);
    const input = draft.discounts[months];
    const value = parseDiscountBps(input);
    const changed = value !== (term?.discountBps ?? null) || (value == null && !!input.trim());
    return { months, value, changed, missing: term?.amount == null };
  });
  if (!monthlyChanged && !terms.some((term) => term.changed)) return { change: null, invalid: [] };

  const invalid: (1 | ComboDiscountTerm)[] = [];
  if (monthly == null || !comboAmountSchema.safeParse(monthly).success) invalid.push(1);

  const discounts: PriceChange['discounts'] = [];
  for (const term of terms) {
    if (!monthlyChanged && !term.changed && !term.missing) continue;
    if (term.value == null) invalid.push(term.months);
    else discounts.push({ months: term.months, discountBps: term.value });
  }
  const change: PriceChange | null = invalid.length
    ? null
    : {
        code: plan.code,
        expectedVersionId: plan.versionId,
        monthlyAmount: monthlyChanged ? (monthly ?? undefined) : undefined,
        discounts,
      };
  return { change, invalid };
}

type Context = { client: HttpClient; sessionScope: string; getScope: () => string | null };

async function sendPrices(ctx: Context, changes: PriceChange[], preview: boolean, signal?: AbortSignal) {
  if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
  const timeout = AbortSignal.timeout(15000);
  const result = unwrapApiResult(
    await ctx.client.request(
      preview ? '/api/subscriptions/prices/preview' : '/api/subscriptions/prices',
      z.array(adminSubscriptionPricesSchema),
      {
        method: preview ? 'POST' : 'PUT',
        json: batchSchema.parse({ changes }),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      },
    ),
  );
  if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
  return result;
}

export function previewComboPricesQueryOptions(ctx: Context, changes: PriceChange[]) {
  return queryOptions({
    queryKey: [...subscriptionKeys.all(ctx.sessionScope), 'combo-price-preview', changes],
    enabled: changes.length > 0,
    retry: false,
    queryFn: async ({ signal }) => {
      await new Promise<void>((resolve, reject) => {
        const abort = () => {
          clearTimeout(timer);
          reject(signal.reason);
        };
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', abort);
          resolve();
        }, 300);
        if (signal.aborted) abort();
        else signal.addEventListener('abort', abort, { once: true });
      });
      return sendPrices(ctx, changes, true, signal);
    },
  });
}

export function saveComboPricesMutationOptions(ctx: Context, queryClient: QueryClient) {
  return mutationOptions({
    retry: false,
    mutationFn: (changes: PriceChange[]) => sendPrices(ctx, changes, false),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: subscriptionKeys.all(ctx.sessionScope),
        predicate: (query) => !query.queryKey.includes('combo-price-preview'),
      });
    },
  });
}
