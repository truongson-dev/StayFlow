import { browser } from 'wxt/browser';
import { navigatePms, navigationApi, type NavigationProgress, type NavigationResult } from '@repo/features/sync-pms';
import { PmsNavigationBrowser } from '../../shared/platform';
import { keepPmsRunAlive, navigationCode, pmsRunClient, type PmsCredentials } from './pms-client';

/** One navigation run on a user-selected tab. No credentials or RAM persisted. */
export function createPmsNavigationWorker(credentials: () => PmsCredentials | null, publish: () => void) {
  let controller: AbortController | undefined;
  let pending: Promise<void> | undefined;
  let progress: NavigationProgress | undefined;
  // A run that threw has no cache counts or budget; only its outcome reaches the popup.
  let result: Omit<NavigationResult, 'cache' | 'budget'> | undefined;
  return {
    state: () => (progress ? { ...progress, outcome: result?.outcome, code: result?.code, running: !!pending } : null),
    running: () => !!pending,
    clear() {
      if (pending) throw new Error('NAVIGATION_ALREADY_RUNNING');
      progress = undefined;
      result = undefined;
    },
    async stop() {
      controller?.abort();
      await pending;
    },
    async start(input: Record<string, unknown>) {
      if (pending) throw new Error('NAVIGATION_ALREADY_RUNNING');
      if (
        typeof input.tabId !== 'number' ||
        !Number.isSafeInteger(input.tabId) ||
        typeof input.origin !== 'string' ||
        typeof input.goal !== 'string' ||
        !input.goal.trim() ||
        input.goal.length > 1000
      )
        throw new Error('NAVIGATION_INVALID_REQUEST');
      const initial = credentials();
      if (!initial) throw new Error('NAVIGATION_SESSION_ENDED');
      const tabId = input.tabId,
        origin = input.origin,
        goal = input.goal.trim();
      const url = new URL(origin);
      if (!['https:', 'http:'].includes(url.protocol) || url.origin !== origin)
        throw new Error('NAVIGATION_INVALID_ORIGIN');
      controller = new AbortController();
      const signal = controller.signal;
      progress = { phase: 'STARTING', steps: 0, modelCalls: 0 };
      result = undefined;
      const client = pmsRunClient(credentials, initial, controller);
      const release = keepPmsRunAlive(controller);
      const navigationBrowser = new PmsNavigationBrowser(tabId, origin);
      pending = (async () => {
        try {
          const tab = await browser.tabs.get(tabId);
          if (!tab.url || new URL(tab.url).origin !== origin) throw new Error('NAVIGATION_ORIGIN_CHANGED');
          signal.throwIfAborted();
          const api = navigationApi(client, initial.accommodationId);
          // A goal typed by the person is free text: no expected facts.
          const run = await api.start(origin, goal, [], signal);
          result = await navigatePms({
            run,
            backend: api.forRun(run.id),
            browser: navigationBrowser,
            signal,
            progress: (value) => {
              progress = value;
              publish();
            },
          });
        } catch (error) {
          result = {
            outcome: signal.aborted ? 'CANCELLED' : 'UNAVAILABLE',
            steps: progress?.steps ?? 0,
            modelCalls: progress?.modelCalls ?? 0,
            code: navigationCode(error),
          };
        } finally {
          release();
          await navigationBrowser.dismiss();
          progress = { ...progress!, phase: result?.outcome ?? 'UNAVAILABLE' };
          pending = undefined;
          publish();
        }
      })();
      publish();
    },
  };
}
