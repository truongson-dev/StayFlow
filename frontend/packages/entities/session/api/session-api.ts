import type { HttpClient } from '@repo/shared/api';
import { identitySchema } from '../model/session.schema';

export function createSessionApi(client: HttpClient) {
  return {
    getIdentity: (signal?: AbortSignal) => client.request('/api/authentication/me', identitySchema, { signal }),
  };
}
