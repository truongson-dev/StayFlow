import { describe, expect, it } from 'vitest';
import { createHttpClient } from '../../../packages/shared/api/index';
import type { BrowserNavigationPort } from '../../../packages/shared/platform/index';
import { navigationApi, navigatePms, type NavigationBackend } from '../../../packages/features/sync-pms/index';
import { KIOTVIET_ORIGIN, harvestNames, kiotVietShop, signIn } from './kiotviet.mjs';
import type { Pseudonym } from './mask.mjs';
import { decisionModelInputs, describeModelInput, piiExposure } from './metrics';
import { launchPmsBrowser } from './playwright-port.mjs';

/**
 * LIVE Jev run against the KiotViet TEST shop through a real StayFlow backend
 * (PMS automation enabled, model key configured). Not part of CI. Each goal
 * runs twice from the same start screen: run 2 measures reuse of what run 1
 * taught the server graph. Jev clicks what its own Guard approves, so this runs
 * only against the test shop. See README.md for the required environment.
 *
 * Each run reports its graph reuse (`cache`: screens met and learned actions
 * replayed, hits/lookups) and the PII in what it sent toward a model: the shop's
 * secrets and person names (read from the shop, never printed) and PII-shaped
 * values, counted by the scanner the fixtures use.
 */
const api = process.env.PMS_JEV_API_URL;
const token = process.env.PMS_JEV_ACCESS_TOKEN;
const accommodation = process.env.PMS_JEV_ACCOMMODATION_ID;
const ready = Boolean(api && token && accommodation && process.env.KIOTVIET_SHOP);

// `expect` is what each goal screen shows (column headers as the PMS names them), so the goal check weighs facts
// rather than a title alone. A goal names only what the masked page can show: room status there is colour alone.
const goals = [
  {
    start: 'dashboard',
    goal: 'Open the reception room map ("Sơ đồ" view) with the room cards',
    expect: [
      'Room cards grouped by floor ("Tầng")',
      'Each card names its room code and shows a guest stay or, when vacant, the room type and prices',
    ],
  },
  {
    start: 'dashboard',
    goal: 'Open the list of rooms ("Phòng" tab of "Hạng phòng & Phòng")',
    expect: ['Tên phòng', 'Tên hạng phòng', 'Khu vực', 'Trạng thái'],
  },
  {
    start: 'dashboard',
    goal: 'Open the booking list ("Đặt phòng")',
    expect: ['Mã đặt phòng', 'Thời gian đặt', 'Kênh bán', 'Thời gian nhận', 'Thời gian trả'],
  },
];

describe.runIf(ready)('Jev live on the KiotViet test shop', () => {
  it('reaches every goal and reuses the learned graph on the second run', { timeout: 3_600_000 }, async () => {
    const shop = kiotVietShop();
    const client = createHttpClient({ baseUrl: api!, getHeaders: () => ({ Authorization: `Bearer ${token}` }) });
    const backend = navigationApi(client, accommodation!);
    const browser = await launchPmsBrowser();
    const results = [];
    // Per attempt (run 1 learns, run 2 reuses): goals reached, cache hits/lookups and PII hits by kind.
    const totals = [1, 2].map(() => ({
      reached: 0,
      goals: 0,
      screens: { hits: 0, lookups: 0 },
      actions: { hits: 0, lookups: 0 },
      pii: {} as Record<string, number>,
    }));
    try {
      await signIn(browser.page, shop);
      const pii: Pseudonym[] = [
        ...[shop.shop, shop.user, shop.password].map((value) => ({ value, kind: 'secret' as const })),
        ...(await harvestNames(browser.page, shop)).map((value) => ({ value, kind: 'name' as const })),
      ];
      const port: BrowserNavigationPort = {
        observe: () => browser.observe(KIOTVIET_ORIGIN),
        settle: async () => {
          await browser.settle(KIOTVIET_ORIGIN);
        },
        execute: (action, observation) => browser.execute(action, observation),
        open: (url) => browser.open(KIOTVIET_ORIGIN, url),
        scroll: () => browser.scroll(KIOTVIET_ORIGIN),
      };
      for (const { start, goal, expect: facts } of goals)
        for (const attempt of [1, 2]) {
          await browser.page.goto(shop.management(start), { waitUntil: 'domcontentloaded' });
          const signal = AbortSignal.timeout(900_000);
          const started = Date.now();
          const run = await backend.start(KIOTVIET_ORIGIN, goal, facts, signal);
          const real = backend.forRun(run.id);
          const sent: string[] = [goal, ...facts];
          const observed: NavigationBackend = {
            ...real,
            describe: (evidence, previous, s) => {
              sent.push(describeModelInput(evidence));
              return real.describe(evidence, previous, s);
            },
            decide: (request, s) => {
              sent.push(...decisionModelInputs(request));
              return real.decide(request, s);
            },
          };
          const result = await navigatePms({ run, browser: port, backend: observed, signal });
          const { screens, actions } = result.cache;
          const leaks = piiExposure(sent, pii);
          const total = totals[attempt - 1]!;
          total.goals++;
          if (result.outcome === 'REACHED') total.reached++;
          total.screens.hits += screens.hits;
          total.screens.lookups += screens.hits + screens.misses;
          total.actions.hits += actions.hits;
          total.actions.lookups += actions.hits + actions.misses;
          for (const [kind, hits] of Object.entries({ ...leaks.found, ...leaks.unregistered }))
            total.pii[kind] = (total.pii[kind] ?? 0) + (hits ?? 0);
          results.push({
            goal: goal.slice(0, 40),
            attempt,
            outcome: result.outcome,
            code: result.code,
            steps: result.steps,
            modelCalls: result.modelCalls,
            screenCache: `${screens.hits}/${screens.hits + screens.misses}`,
            actionCache: `${actions.hits}/${actions.hits + actions.misses}`,
            pii: JSON.stringify({ ...leaks.found, ...leaks.unregistered }),
            seconds: Math.round((Date.now() - started) / 1000),
          });
        }
    } finally {
      await browser.close();
    }
    console.table(results);
    for (const [index, total] of totals.entries())
      console.log(
        `run ${index + 1}: REACHED ${total.reached}/${total.goals}, screen cache ${total.screens.hits}/` +
          `${total.screens.lookups}, action cache ${total.actions.hits}/${total.actions.lookups}, ` +
          `PII toward models ${JSON.stringify(total.pii)}`,
      );
    expect(results.map((item) => item.outcome)).toEqual(results.map(() => 'REACHED'));
    for (let index = 0; index < results.length; index += 2)
      expect(results[index + 1]!.modelCalls).toBeLessThan(results[index]!.modelCalls);
  });
});
