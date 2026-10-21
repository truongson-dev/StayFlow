import { z } from 'zod';
import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  subscriptionPlanSchema,
  entitlementDefinitionSchema,
  ownerSubscriptionSchema,
  subscriptionConfigurationSchema,
  paymentQrEnvelopeSchema,
  paymentQrScopeSchema,
  paymentQrPath,
  type PaymentQrTarget,
} from '../model/subscription.schema';
import {
  subscriptionRequestSchema,
  subscriptionRequestPageSchema,
  type SubscriptionRequestStatus,
} from '../model/subscription-request';
export const subscriptionKeys = {
  all: (scope: string) => ['subscription', scope] as const,
  quotes: (scope: string) => ['subscription', scope, 'quote'] as const,
  qr: (scope: string, target: PaymentQrTarget) => ['subscription', scope, 'qr', paymentQrPath(target)] as const,
};
export function subscriptionCatalogQueryOptions(client: HttpClient, scope: string, accommodationId?: string) {
  return queryOptions({
    queryKey: [...subscriptionKeys.all(scope), 'catalog', accommodationId ?? 'all'],
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request('/api/subscriptions/plans', z.array(subscriptionPlanSchema), {
          signal,
          query: accommodationId ? { accommodationId } : undefined,
        }),
      ),
  });
}
export function paymentQrQueryOptions(client: HttpClient, scope: string, target: PaymentQrTarget) {
  return queryOptions({
    queryKey: subscriptionKeys.qr(scope, target),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await client.request(paymentQrPath(target), paymentQrEnvelopeSchema, { signal })),
    refetchInterval: 30000,
  });
}
export function paymentQrScopesQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: [...subscriptionKeys.all(scope), 'qr-scopes'],
    queryFn: async ({ signal }) => {
      const all: z.infer<typeof paymentQrScopeSchema>[] = [];
      for (let page = 0; ; page++) {
        const items = unwrapApiResult(
          await client.request('/api/subscriptions/payment-qr-scopes', z.array(paymentQrScopeSchema), {
            query: { page, size: 100 },
            signal,
          }),
        );
        all.push(...items);
        if (items.length < 100) return all;
      }
    },
  });
}
export function entitlementCatalogQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: [...subscriptionKeys.all(scope), 'entitlements'],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request('/api/subscriptions/entitlements', z.array(entitlementDefinitionSchema), { signal }),
      ),
  });
}
export function ownerSubscriptionsQueryOptions(client: HttpClient, scope: string, accommodationId?: string) {
  return queryOptions({
    queryKey: [...subscriptionKeys.all(scope), 'assignments', accommodationId ?? 'all'],
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request('/api/subscriptions/assignments', z.array(ownerSubscriptionSchema), {
          signal,
          query: accommodationId ? { accommodationId } : undefined,
        }),
      ),
  });
}
/** Reads the notification target directly, even when it is beyond the first list page. */
export function subscriptionRequestQueryOptions(client: HttpClient, scope: string, requestId: string) {
  return queryOptions({
    queryKey: [...subscriptionKeys.all(scope), 'request', requestId],
    enabled: requestId.length > 0,
    retry: false,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(
          `/api/subscriptions/requests/${encodeURIComponent(requestId)}`,
          subscriptionRequestSchema,
          { signal },
        ),
      ),
  });
}

/** Newest first; the backend scopes the list to the Owner, the Agency (its assigned hotels) or every request for Admin. */
export function subscriptionRequestsQueryOptions(
  client: HttpClient,
  scope: string,
  status?: SubscriptionRequestStatus,
) {
  return infiniteQueryOptions({
    queryKey: [...subscriptionKeys.all(scope), 'requests', status ?? 'all'],
    initialPageParam: 0,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    queryFn: async ({ pageParam, signal }) =>
      unwrapApiResult(
        await client.request('/api/subscriptions/requests', subscriptionRequestPageSchema, {
          signal,
          query: { page: pageParam, size: 50, ...(status ? { status } : {}) },
        }),
      ),
    getNextPageParam: (page) => (page.hasNext ? page.page + 1 : undefined),
  });
}

export function subscriptionConfigurationQueryOptions(client: HttpClient, scope: string, accommodationIds: string[]) {
  return queryOptions({
    queryKey: [...subscriptionKeys.all(scope), 'configuration', [...accommodationIds].sort()],
    retry: false,
    // A purchase draft starts from a fresh usage read each time the configurator opens.
    gcTime: 0,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request('/api/subscriptions/assignments', subscriptionConfigurationSchema, {
          query: { usageAccommodationIds: [...accommodationIds].sort().join(',') },
          signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        }),
      ),
  });
}
