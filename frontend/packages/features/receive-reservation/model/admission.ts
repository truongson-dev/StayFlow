import { ApiRequestError } from '@repo/shared/api';

/**
 * Whether the admission POST may have reached the server although no answer came back: a network failure or a server
 * error. Only then is the same request retried under the same intent key, never edited or sent as a new stay.
 */
export function uncertainAdmission(error: unknown): boolean {
  return (
    error instanceof ApiRequestError &&
    (error.error.kind === 'network' || (error.error.kind === 'http' && error.error.status >= 500))
  );
}
