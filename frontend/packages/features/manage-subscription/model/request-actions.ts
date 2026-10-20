import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { ownerSubscriptionSchema, subscriptionKeys, subscriptionRequestSchema } from '@repo/entities/subscription';

/**
 * One step of a subscription request: the Owner withdraws, the managing Agency forwards (after collecting payment)
 * or rejects, the platform Admin activates with the agreed amount or rejects. The backend decides who may act.
 */
export const subscriptionRequestActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cancel'), requestId: z.string().min(1), expectedRevision: z.string().min(1) }),
  z.object({
    kind: z.literal('forward'),
    requestId: z.string().min(1),
    expectedRevision: z.string().min(1),
    note: z.string().trim().max(500),
  }),
  z.object({
    kind: z.literal('reject'),
    requestId: z.string().min(1),
    expectedRevision: z.string().min(1),
    reason: z.string().trim().min(1).max(500),
  }),
  z.object({
    kind: z.literal('activate'),
    requestId: z.string().min(1),
    expectedRevision: z.string().min(1),
    agreedAmount: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  }),
]);
export type SubscriptionRequestAction = z.infer<typeof subscriptionRequestActionSchema>;
type Context = { client: HttpClient; queryClient: QueryClient; sessionScope: string; getScope: () => string | null };

export function subscriptionRequestActionMutationOptions(ctx: Context) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: SubscriptionRequestAction) => {
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      const action = subscriptionRequestActionSchema.parse(input);
      const path = `/api/subscriptions/requests/${encodeURIComponent(action.requestId)}/${action.kind}`;
      const json =
        action.kind === 'activate'
          ? { expectedRevision: action.expectedRevision, agreedAmount: action.agreedAmount }
          : action.kind === 'forward'
            ? { expectedRevision: action.expectedRevision, text: action.note || null }
            : action.kind === 'reject'
              ? { expectedRevision: action.expectedRevision, text: action.reason }
              : { expectedRevision: action.expectedRevision };
      // Activation answers with the subscription it saved; every other step with the updated request.
      const result =
        action.kind === 'activate'
          ? unwrapApiResult(await ctx.client.request(path, ownerSubscriptionSchema, { method: 'POST', json }))
          : unwrapApiResult(await ctx.client.request(path, subscriptionRequestSchema, { method: 'POST', json }));
      if (ctx.getScope() !== ctx.sessionScope) throw new Error('Session changed');
      await ctx.queryClient.invalidateQueries({ queryKey: subscriptionKeys.all(ctx.sessionScope) });
      // Activation changes entitlements, so cached access for the covered hotels must refresh too.
      if (action.kind === 'activate')
        await ctx.queryClient.invalidateQueries({ predicate: (query) => query.queryKey.includes(ctx.sessionScope) });
      return result;
    },
  });
}
