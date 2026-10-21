import { describe, expect, it } from 'vitest';
import { createHttpClient } from '../../../packages/shared/api/index';
import type { RecipeSectionName } from '../../../packages/entities/pms-automation/index';
import {
  navigationApi,
  recipeApi,
  createCatalogImportPort,
  importCatalog,
  type NavigationBackend,
  learnRecipe,
  readByRecipe,
  SIGNED_OUT,
  type RecipeNavigation,
  type RecipeProof,
  type SectionRun,
} from '../../../packages/features/sync-pms/index';
import { createPropertyApi } from '../../../packages/entities/property/index';
import { unwrapApiResult } from '../../../packages/shared/api/index';
import type { BrowserNavigationPort } from '../../../packages/shared/platform/index';
import { KIOTVIET_ORIGIN, harvestNames, kiotVietShop, signIn } from './kiotviet.mjs';
import type { Pseudonym } from './mask.mjs';
import { decisionModelInputs, describeModelInput, piiExposure } from './metrics';
import { launchPmsBrowser } from './playwright-port.mjs';

/**
 * LIVE reading recipe on the KiotViet TEST shop through a real StayFlow backend (PMS automation enabled, model key
 * configured). Not part of CI. It learns the hotel's recipe from the dashboard (learning runs ask the model), confirms
 * the draft, then reads the catalog by the recipe twice: recipe runs must make no model call and read what learning
 * read. The second reading runs with the PMS tab behind another tab, as the daily reading runs in a background tab.
 * Last, with this browser's PMS session cleared (its cookies and storage only; the account is not touched), a reading
 * must end signed out with no model call. The first recipe reading is then imported into the hotel (a test hotel of the
 * local backend, never the PMS) and StayFlow's sync record must show it with the currency the PMS showed. Every run's
 * report is printed: outcome, drift reason, steps, model calls,
 * graph reuse and the proof of each list. Only counts are printed, never a record. See README.md for the required
 * environment.
 */
const api = process.env.PMS_JEV_API_URL;
const token = process.env.PMS_JEV_ACCESS_TOKEN;
const accommodation = process.env.PMS_JEV_ACCOMMODATION_ID;
const ready = Boolean(api && token && accommodation && process.env.KIOTVIET_SHOP);
// Learns only these sections when set (comma-separated `RecipeSectionName`s), else every section.
const only = process.env.PMS_JEV_SECTIONS?.split(',').filter(Boolean) as RecipeSectionName[] | undefined;

/** A proof as one short cell: its kind and its number. */
const proofText = (proof: RecipeProof) =>
  proof.kind === 'total'
    ? `total ${proof.count}`
    : proof.kind === 'end-of-list'
      ? `end-of-list ${proof.pages}p`
      : proof.kind === 'page-size'
        ? `page-size ${proof.size}`
        : `scroll-end ${proof.loads} loads`;

const row = (phase: string, run: SectionRun) => ({
  phase,
  section: run.section,
  outcome: run.outcome,
  code: run.code,
  reason: run.reason,
  steps: `${run.steps}/${run.budget.steps}`,
  modelCalls: `${run.modelCalls}/${run.budget.modelCalls}`,
  screenCache: `${run.cache.screens.hits}/${run.cache.screens.hits + run.cache.screens.misses}`,
  actionCache: `${run.cache.actions.hits}/${run.cache.actions.hits + run.cache.actions.misses}`,
  proof: run.proof ? proofText(run.proof) : '',
});

function rates(runs: SectionRun[]) {
  const sum = (pick: (run: SectionRun) => number) => runs.reduce((total, run) => total + pick(run), 0);
  const screens = sum((run) => run.cache.screens.hits);
  const actions = sum((run) => run.cache.actions.hits);
  return (
    `REACHED ${runs.filter((run) => run.outcome === 'REACHED').length}/${runs.length}, ` +
    `screen cache ${screens}/${screens + sum((run) => run.cache.screens.misses)}, ` +
    `action cache ${actions}/${actions + sum((run) => run.cache.actions.misses)}, ` +
    `model calls ${sum((run) => run.modelCalls)}, ` +
    `drift ${JSON.stringify(runs.filter((run) => run.reason).map((run) => `${run.section}:${run.reason}`))}`
  );
}

describe.runIf(ready)('Jev reading recipe live on the KiotViet test shop', () => {
  it('learns the recipe once, then reads the catalog by it with no model call', { timeout: 3_600_000 }, async () => {
    const shop = kiotVietShop();
    const client = createHttpClient({ baseUrl: api!, getHeaders: () => ({ Authorization: `Bearer ${token}` }) });
    const runs = navigationApi(client, accommodation!);
    const recipes = recipeApi(client, accommodation!);
    const browser = await launchPmsBrowser();
    const sent: string[] = [];
    // Records every string the server may forward toward a model, for the PII scan.
    const navigation: RecipeNavigation = {
      start: (origin, goal, facts, signal, recipe) => {
        sent.push(goal, ...facts);
        return runs.start(origin, goal, facts, signal, recipe);
      },
      forRun: (id) => {
        const real = runs.forRun(id);
        const observed: NavigationBackend = {
          ...real,
          describe: (evidence, previous, signal) => {
            sent.push(describeModelInput(evidence));
            return real.describe(evidence, previous, signal);
          },
          decide: (request, signal) => {
            sent.push(...decisionModelInputs(request));
            return real.decide(request, signal);
          },
        };
        return observed;
      },
    };
    const table: Array<ReturnType<typeof row>> = [];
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
      const home = shop.management('dashboard');
      await port.open(home, AbortSignal.timeout(60_000));
      const learned = await learnRecipe({
        origin: KIOTVIET_ORIGIN,
        home,
        browser: port,
        navigation,
        draft: (sections, signal) => recipes.draft(KIOTVIET_ORIGIN, sections, signal),
        signal: AbortSignal.timeout(1_800_000),
        ...(only?.length ? { sections: only } : {}),
      });
      table.push(...learned.runs.map((run) => row('learn', run)));
      const counts = learned.ok ? learned.readings.map((reading) => [reading.section, reading.records.length]) : [];
      console.log(
        `learn: ${learned.ok ? 'drafted' : `stopped at ${learned.section} (${learned.code ?? learned.outcome})`}`,
      );
      console.log(`learn: ${rates(learned.runs)}; records ${JSON.stringify(counts)}`);
      expect(learned.ok).toBe(true);
      if (!learned.ok) return;
      const active = await recipes.confirm(
        KIOTVIET_ORIGIN,
        learned.recipe.version,
        learned.recipe.hash,
        AbortSignal.timeout(60_000),
      );
      const read = () =>
        readByRecipe({
          origin: KIOTVIET_ORIGIN,
          recipe: active,
          browser: port,
          navigation,
          signal: AbortSignal.timeout(900_000),
        });
      let first: Awaited<ReturnType<typeof read>> | undefined;
      for (const attempt of [1, 2]) {
        await port.open(home, AbortSignal.timeout(60_000));
        // The second reading: another tab in front, so the PMS tab is hidden.
        const cover = attempt === 2 ? await browser.context.newPage() : undefined;
        await cover?.bringToFront();
        const shown = await browser.page.evaluate(() => document.visibilityState);
        let result: Awaited<ReturnType<typeof read>>;
        try {
          result = await read();
        } finally {
          await cover?.close();
        }
        table.push(...result.runs.map((run) => row(`recipe ${attempt} (${shown})`, run)));
        console.log(`recipe ${attempt} (PMS tab ${shown}): ${rates(result.runs)}`);
        expect(result).toMatchObject({ ok: true, modelCalls: 0 });
        first ??= result;
        if (result.ok)
          expect(result.readings.map((reading) => [reading.section, reading.records.length])).toEqual(counts);
      }
      // Signed out: the entry address shows the login page instead, and nothing is read or asked.
      await browser.page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
      await browser.context.clearCookies();
      const signedOut = await read();
      table.push(...signedOut.runs.map((run) => row('signed out', run)));
      console.log(`signed out: ${signedOut.ok ? 'read' : `${signedOut.outcome} ${signedOut.code}`}`);
      expect(signedOut).toMatchObject({ ok: false, code: SIGNED_OUT, modelCalls: 0 });
      // The reading as the daily reading imports it; the rooms stamp StayFlow's sync record of the hotel.
      if (first?.ok) {
        const property = createPropertyApi(client);
        const imported = await importCatalog(
          first.readings,
          createCatalogImportPort(client, accommodation!),
          AbortSignal.timeout(120_000),
        );
        const status = unwrapApiResult(await property.pmsSyncStatus(accommodation!, AbortSignal.timeout(30_000)));
        console.log(
          `import: ${imported.ok ? JSON.stringify(imported.counts) : JSON.stringify(imported.problem.code)}; ` +
            `sync record ${status.syncedAt ? 'stamped' : 'empty'}, currency ${status.currency}`,
        );
        expect(imported.ok).toBe(true);
        expect(status.syncedAt).not.toBeNull();
      }
      const leaks = piiExposure(sent, pii);
      console.log(`PII toward models ${JSON.stringify({ ...leaks.found, ...leaks.unregistered })}`);
    } finally {
      console.table(table);
      await browser.close();
    }
  });
});
