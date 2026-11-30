import { ApiRequestError, isApiErrorCode, type ApiError, type HttpClient } from '@repo/shared/api';
import { trialRequestPath } from '@repo/entities/trial-request';
import {
  trialRequestReceiptSchema,
  type SubmitTrialRequestInput,
  type TrialRequestReceipt,
} from '../model/submit-trial-request.schema';

/**
 * `code` is the backend error code, or `NETWORK` (server unreachable), `MALFORMED` (unexpected acknowledgement)
 * or `HTTP_<status>` (rejection without a JSON code, e.g. from a proxy).
 */
export class TrialRequestError extends Error {
  override readonly name = 'TrialRequestError';
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function trialRequestError(error: ApiError): Error {
  switch (error.kind) {
    case 'aborted':
      return new ApiRequestError(error);
    case 'network':
      return new TrialRequestError('NETWORK', 'The trial request could not reach the server');
    case 'validation':
      return new TrialRequestError('MALFORMED', 'The trial request acknowledgement is malformed');
    case 'http':
      return new TrialRequestError(error.code ?? `HTTP_${error.status}`, error.message);
  }
}

/** Public, unauthenticated registration: `client` must be a same-origin client without credentials. */
export async function submitTrialRequest(
  client: HttpClient,
  input: SubmitTrialRequestInput,
  signal?: AbortSignal,
): Promise<TrialRequestReceipt> {
  const result = await client.request(trialRequestPath(), trialRequestReceiptSchema, {
    method: 'POST',
    omitAuthorization: true,
    json: input,
    signal,
  });
  if (!result.ok) throw trialRequestError(result.error);
  return result.data;
}

export type TrialRequestFailure = 'request' | 'captcha' | 'unavailable';

/** Which message a rejected submission shows: captcha rejections get their own copy. */
export function trialRequestFailure(error: unknown): TrialRequestFailure {
  const code = error instanceof TrialRequestError && isApiErrorCode(error.code) ? error.code : undefined;
  if (code === 'SUPPORT_CAPTCHA_FAILED') return 'captcha';
  if (code === 'SUPPORT_CAPTCHA_UNAVAILABLE') return 'unavailable';
  return 'request';
}
