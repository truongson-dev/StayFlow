import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { adminSubscriptionPricesSchema, subscriptionPricesSchema } from '../model/subscription-prices';
import { subscriptionKeys } from './subscription-query';

export const adminSubscriptionPricesKey = (scope: string) => [...subscriptionKeys.all(scope), 'combo-prices'] as const;

export function adminSubscriptionPricesQueryOptions(client: HttpClient, scope: string) {
  return queryOptions({
    queryKey: adminSubscriptionPricesKey(scope),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request('/api/subscriptions/prices', z.array(adminSubscriptionPricesSchema), {
          signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        }),
      ),
  });
}

export function publicSubscriptionPricesQueryOptions(client: HttpClient) {
  return queryOptions({
    queryKey: ['subscription', 'public', 'prices'],
    retry: false,
    // Read once per page visit: prices change rarely, the visitor reloads or presses retry, and a request is
    // quoted by the server at the price current when it is sent.
    staleTime: Infinity,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request('/api/subscriptions/public/prices', z.array(subscriptionPricesSchema), {
          signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
          credentials: 'omit',
        }),
      ),
  });
}
