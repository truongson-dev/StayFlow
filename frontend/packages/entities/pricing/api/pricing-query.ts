import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import type { QuoteInput } from '../model/pricing.schema';
import { createPricingApi } from './pricing-api';

/** Scope of the Console price catalog reads (room type rates, seasons, vouchers). */
export interface PricingReadDependencies {
  client: HttpClient;
  sessionScope: string;
  accommodationId: string;
}

/** Every pricing read sits under `['pricing', scope, hotel]`; each part keeps its own sub-key. */
export const pricingKeys = {
  all: (sessionScope: string, accommodationId: string) => ['pricing', sessionScope, accommodationId] as const,
  quote: (sessionScope: string, accommodationId: string, input: QuoteInput) =>
    ['pricing', sessionScope, accommodationId, 'quote', input] as const,
};

/** Validation failures (missing rate, voucher rules) are answers, not transient errors: no retry. */
export function quoteQueryOptions(
  client: HttpClient,
  sessionScope: string,
  accommodationId: string,
  input: QuoteInput,
) {
  return queryOptions({
    queryKey: pricingKeys.quote(sessionScope, accommodationId, input),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createPricingApi(client).quote(accommodationId, input, signal)),
    retry: false,
    staleTime: 30000,
  });
}
