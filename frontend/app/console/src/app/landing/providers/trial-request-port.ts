import { createHttpClient, isApiErrorCode, type ClientTelemetry } from '@repo/shared/api';
import {
  invalidTrialRequestFields,
  submitTrialRequest,
  trialRequestFailure,
  trialRequestInput,
  TrialRequestError,
} from '@repo/features/submit-trial-request';
import type { TrialRequestPort } from '@/widgets/landing-contact';

/**
 * Public call without credentials; `baseUrl` is the page's own origin, where the dev proxy and ingress forward `/api`.
 * `getLanguage` names the page language at submit time; the backend mails the visitor in it.
 * `telemetry` names this app on the request, like every other Console call.
 */
export function createTrialRequestPort(
  baseUrl: string,
  fetcher?: typeof fetch,
  getLanguage?: () => string,
  telemetry?: ClientTelemetry,
): TrialRequestPort {
  const client = createHttpClient({ baseUrl, fetcher, getLanguage, telemetry });
  return {
    invalidFields: invalidTrialRequestFields,
    async submit(draft, captchaToken, signal) {
      const input = trialRequestInput(draft, captchaToken);
      if (!input) throw new Error('The trial request draft is invalid');
      return submitTrialRequest(client, input, signal);
    },
    // One email or phone keeps one registration in progress; the website answers it without the existing code.
    failure(error) {
      const code = error instanceof TrialRequestError && isApiErrorCode(error.code) ? error.code : undefined;
      return code === 'SUPPORT_TRIAL_DUPLICATE' ? 'duplicate' : trialRequestFailure(error);
    },
  };
}
