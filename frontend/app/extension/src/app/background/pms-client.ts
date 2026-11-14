import { browser } from 'wxt/browser';
import { createHttpClient } from '@repo/shared/api';
import { appConfig } from '../config';
import { extensionTelemetry } from '../providers/client-telemetry';

export type PmsCredentials = { scope: string; token: string; accommodationId: string };

/**
 * The API client of one PMS run or lookup, bound to the session it started with: a changed session ends it, and a
 * refused bearer aborts it. Bearers stay in memory.
 */
export function pmsRunClient(
  credentials: () => PmsCredentials | null,
  initial: PmsCredentials,
  controller: AbortController,
) {
  return createHttpClient({
    baseUrl: appConfig.apiBaseUrl,
    telemetry: extensionTelemetry(appConfig.apiBaseUrl),
    getHeaders: () => {
      const current = credentials();
      if (!current || current.scope !== initial.scope || current.accommodationId !== initial.accommodationId)
        throw new Error('NAVIGATION_SESSION_ENDED');
      return { Authorization: `Bearer ${current.token}` };
    },
    fetcher: async (url, init) => {
      const response = await fetch(url, init);
      if (response.status === 401 || response.status === 403) controller.abort();
      return response;
    },
  });
}

/**
 * Chrome API activity keeps the worker of a running PMS run alive; the returned function ends it. A browser or worker
 * restart deliberately loses the run's RAM and needs an explicit new run.
 */
export function keepPmsRunAlive(controller: AbortController): () => void {
  const timer = setInterval(() => {
    void browser.runtime.getPlatformInfo().catch(() => controller.abort());
  }, 20_000);
  return () => clearInterval(timer);
}

/** A navigation error code a run threw (`NAVIGATION_…`), for the person who sees why it stopped. */
export function navigationCode(error: unknown): string | undefined {
  return error instanceof Error && /^NAVIGATION_[A-Z_]+$/.test(error.message) ? error.message : undefined;
}
