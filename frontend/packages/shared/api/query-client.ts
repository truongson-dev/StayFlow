import { QueryClient } from '@tanstack/react-query';
import { ApiRequestError } from './http-client';

/** One retry for transient read failures, never for invalid input, auth or cancellation. */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1 || !(error instanceof ApiRequestError)) return false;
  return (
    error.error.kind === 'network' ||
    (error.error.kind === 'http' && error.error.status >= 500 && error.error.status <= 599)
  );
}

/** Each mounted application owns its own client and cache. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, gcTime: 300_000, retry: shouldRetryQuery },
      mutations: { retry: false },
    },
  });
}
