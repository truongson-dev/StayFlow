import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createPropertyApi } from '@repo/entities/property';

/** The hotel's last PMS sync as StayFlow records it, the one record every device of the hotel shares. */
export async function readPmsSyncStatus(client: HttpClient, accommodationId: string, signal?: AbortSignal) {
  return unwrapApiResult(await createPropertyApi(client).pmsSyncStatus(accommodationId, signal));
}
