import { ApiRequestError } from '@repo/shared/api';

/** An authoritative rejection invalidates a cached view even before the access catalogue refreshes. */
export function queryReadDenied(error: unknown): boolean {
  return (
    error instanceof ApiRequestError && error.error.kind === 'http' && [401, 403, 404].includes(error.error.status)
  );
}

/** Transient refresh failures may retain a read-only view; denied or removed resources may not. */
export function readableQueryData<T>(query: { data: T | undefined; error: unknown }): T | undefined {
  return queryReadDenied(query.error) ? undefined : query.data;
}
