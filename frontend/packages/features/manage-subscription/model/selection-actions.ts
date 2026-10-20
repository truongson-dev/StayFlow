import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  subscriptionKeys,
  subscriptionQuoteSchema,
  ownerSubscriptionSchema,
  subscriptionMonthsSchema,
  subscriptionRequestSchema,
} from '@repo/entities/subscription';

export const subscriptionSelectionSchema = z
  .object({
    subscriptionId: z.string().nullable(),
    expectedRevision: z.string().nullable(),
    planCode: z.string().min(1),
    optionCodes: z.array(z.string().min(1)).max(100),
    optionQuantities: z.record(z.string(), z.number().int().min(1).max(100000)).optional(),
    accommodationIds: z.array(z.string().min(1)).min(1).max(100),
    /** Every purchase buys months; the server decides whether it renews or replaces the current plan. */
    months: subscriptionMonthsSchema,
  })
  .refine((x) => (x.subscriptionId === null) === (x.expectedRevision === null))
  .refine(
    (x) =>
      Object.keys(x.optionQuantities ?? {}).every((code) => x.optionCodes.includes(code)) &&
      new Set(x.optionCodes).size === x.optionCodes.length &&
      new Set(x.accommodationIds).size === x.accommodationIds.length,
  );
export type SubscriptionSelection = z.infer<typeof subscriptionSelectionSchema>;
type Context = { client: HttpClient; queryClient: QueryClient; sessionScope: string; getScope: () => string | null };
async function readQuote(ctx: Context, input: SubscriptionSelection, signal?: AbortSignal) {
  if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
  const result = unwrapApiResult(
    await ctx.client.request('/api/subscriptions/quote', subscriptionQuoteSchema, {
      method: 'POST',
      json: subscriptionSelectionSchema.parse(input),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
    }),
  );
  if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
  return result;
}
export function subscriptionQuoteMutationOptions(ctx: Context) {
  return mutationOptions({ retry: false, mutationFn: (input: SubscriptionSelection) => readQuote(ctx, input) });
}
export function selectSubscriptionMutationOptions(ctx: Context) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: SubscriptionSelection & { expectedQuote: string }) => {
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      const result = unwrapApiResult(
        await ctx.client.request('/api/subscriptions/selection', ownerSubscriptionSchema, {
          method: 'PUT',
          signal: AbortSignal.timeout(15000),
          json: {
            ...subscriptionSelectionSchema.parse(input),
            expectedQuote: z.string().min(1).parse(input.expectedQuote),
          },
        }),
      );
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      // Entitlement changes must invalidate cached access as well as the subscription itself.
      const quotes = subscriptionKeys.quotes(ctx.sessionScope);
      // Applying advances the subscription revision. The configurator will quote the new revision; the old intent
      // must not be refetched during access refresh, because the server correctly refuses that stale revision.
      await ctx.queryClient.invalidateQueries({
        predicate: (query) =>
          query.queryKey.includes(ctx.sessionScope) && !quotes.every((part, index) => query.queryKey[index] === part),
      });
      return result;
    },
  });
}
/** The Owner's "Chốt gói": sends the quoted configuration to the managing Agency; nothing changes until Admin activates. */
export function submitSubscriptionRequestMutationOptions(ctx: Context) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: SubscriptionSelection & { expectedQuote: string }) => {
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      const result = unwrapApiResult(
        await ctx.client.request('/api/subscriptions/requests', subscriptionRequestSchema, {
          method: 'POST',
          signal: AbortSignal.timeout(15000),
          json: {
            ...subscriptionSelectionSchema.parse(input),
            expectedQuote: z.string().min(1).parse(input.expectedQuote),
          },
        }),
      );
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      await ctx.queryClient.invalidateQueries({ queryKey: subscriptionKeys.all(ctx.sessionScope) });
      return result;
    },
  });
}

/** Query identity owns each preview; cancellation and a deadline bound debounce and transport without stale writes. */
export function subscriptionQuoteQueryOptions(ctx: Context, input: SubscriptionSelection, catalogVersion = '') {
  return {
    queryKey: [...subscriptionKeys.quotes(ctx.sessionScope), input, catalogVersion],
    retry: false as const,
    staleTime: 0,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      await new Promise<void>((resolve, reject) => {
        const cancel = () => {
          clearTimeout(timer);
          reject(signal.reason);
        };
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', cancel);
          resolve();
        }, 300);
        if (signal.aborted) cancel();
        else signal.addEventListener('abort', cancel, { once: true });
      });
      return readQuote(ctx, input, signal);
    },
  };
}

/** An explicit purchase press obtains a fresh quote and reports authoritative capacity errors before sending. */
export function subscriptionPurchaseQuoteMutationOptions(ctx: Context) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: SubscriptionSelection) => {
      const result = await readQuote(ctx, input);
      const issue = result.capacityViolations[0];
      if (issue) throw subscriptionCapacityError(issue);
      return result;
    },
  });
}

/** What the server refuses the same violation with: an empty place of the plan has its own code, the rest are over capacity. */
export function subscriptionCapacityError(issue: { resource: string; used: number; limit: number }) {
  const coverage = issue.resource === 'coverage';
  return new ApiRequestError({
    kind: 'http',
    status: 409,
    code: coverage ? 'SUBSCRIPTION_COVERAGE_INCOMPLETE' : 'SUBSCRIPTION_CAPACITY_EXCEEDED',
    message: coverage ? 'Coverage incomplete' : 'Capacity exceeded',
    params: issue,
  });
}
