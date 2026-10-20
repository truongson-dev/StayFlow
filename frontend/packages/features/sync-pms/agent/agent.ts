import type { BrowserNavigationPort } from '@repo/shared/platform';
import type { NavigationRecipe, RecipeSection, RecipeSectionName } from '@repo/entities/pms-automation';
import type { PmsCatalogCurrency } from '@repo/entities/property';
import { zonedDate } from '@repo/shared/lib';
import type { MaskRule } from '../navigation/fingerprint';
import { importCatalog, type CatalogImportPort, type CatalogProblem } from '../catalog/import';
import { learnRecipe, RECIPE_SECTIONS } from '../recipe/learn';
import {
  readByRecipe,
  RECIPE_DRIFT,
  SIGNED_OUT,
  type RecipeNavigation,
  type RecipeProgress,
  type RecipeReading,
} from '../recipe/run';

/**
 * DiAgent: the hotel's PMS read for StayFlow. A person who onboards the PMS lets DiAgent learn a reading recipe on the
 * PMS tab and confirms what it read; from then on DiAgent reads the catalog by that recipe, without a model, once a
 * day and when asked. This module is the workflow; the app supplies the tab, the APIs and when to run.
 */

/** What the signed-in person may have DiAgent do: read by the active recipe (PMS sync), learn and confirm (onboard). */
export type PmsAgentAbilities = { sync: boolean; onboard: boolean };

/**
 * What DiAgent is doing about the hotel's PMS, or what it waits for a person for: a learned draft to confirm
 * (`LEARNED`), the PMS signed out (`SIGNED_OUT`), a part of the PMS that changed and must be learned again by someone
 * who onboards it (`CHANGED`), or a reading that failed (`FAILED`, with the run's code or the catalog's problem).
 */
export type PmsAgentActivity =
  | { kind: 'IDLE' }
  | {
      kind: 'LEARNING';
      sections: RecipeSectionName[];
      section?: RecipeSectionName;
      readings: RecipeReading[];
      /** Learning again the parts of the active recipe the PMS changed. */
      again: boolean;
    }
  | { kind: 'LEARNED'; version: number; hash: string; readings: RecipeReading[] }
  | { kind: 'SYNCING'; section?: RecipeSectionName; readings: RecipeReading[] }
  | { kind: 'SIGNED_OUT' }
  | { kind: 'CHANGED'; sections: RecipeSectionName[] }
  | { kind: 'FAILED'; code?: string; problem?: CatalogProblem };

/**
 * The last time StayFlow's catalog was brought in line with the PMS, by any device of the hotel, and the currency the PMS
 * showed then: the hotel's own record in StayFlow (`/pms-sync/status`).
 */
export type PmsAgentSync = { at: number; currency: PmsCatalogCurrency };

/** The recipe calls of the hotel's PMS origin (`recipeApi`). */
export interface RecipeStore {
  list(origin: string, signal: AbortSignal): Promise<NavigationRecipe[]>;
  draft(origin: string, sections: readonly RecipeSection[], signal: AbortSignal): Promise<NavigationRecipe>;
  confirm(origin: string, version: number, hash: string, signal: AbortSignal): Promise<NavigationRecipe>;
}

/**
 * Codes of a recipe reading that mean the PMS no longer shows what the recipe learned: a route or page the recipe does
 * not know, or a screen reached but no longer read whole. That part is learned again; any other failure (a limit, the
 * server or the network) is not the PMS's change.
 */
const CHANGED_CODES = new Set([
  RECIPE_DRIFT,
  'NAVIGATION_READ_INCOMPLETE',
  'NAVIGATION_READ_FAILED',
  'NAVIGATION_LIST_UNPROVEN',
  'NAVIGATION_FIELD_MISSING',
]);

type Run = {
  origin: string;
  browser: BrowserNavigationPort;
  navigation: RecipeNavigation;
  signal: AbortSignal;
  masks?: MaskRule[];
  /** Each change of the activity while it runs; the returned activity is the last. */
  report: (activity: PmsAgentActivity) => void;
};

/**
 * Learns the hotel's recipe on the PMS tab from `home` (every section, or only `sections`, keeping the rest of the
 * active recipe `keep`) and drafts it. Ends `LEARNED` with what it read for the person to check, `SIGNED_OUT`, `IDLE`
 * when stopped, or `FAILED` with the run's code.
 */
export async function learnPms(
  input: Run & {
    home: string;
    recipes: RecipeStore;
    sections?: readonly RecipeSectionName[];
    keep?: NavigationRecipe;
    /** The PMS moved its start page: the page learning goes on from instead of `home`. */
    moved?: (home: string) => void;
  },
): Promise<PmsAgentActivity> {
  const sections = RECIPE_SECTIONS.map((plan) => plan.name).filter(
    (name) => !input.sections || input.sections.includes(name),
  );
  let activity: Extract<PmsAgentActivity, { kind: 'LEARNING' }> = {
    kind: 'LEARNING',
    sections,
    readings: [],
    again: !!input.keep,
  };
  input.report(activity);
  const result = await learnRecipe({
    origin: input.origin,
    home: input.home,
    browser: input.browser,
    navigation: input.navigation,
    draft: (learned, signal) => input.recipes.draft(input.origin, learned, signal),
    signal: input.signal,
    masks: input.masks,
    sections,
    keep: input.keep,
    moved: input.moved,
    progress: (progress) => {
      activity = advance(activity, progress);
      input.report(activity);
    },
  });
  if (result.ok)
    return { kind: 'LEARNED', version: result.recipe.version, hash: result.recipe.hash, readings: result.readings };
  if (result.code === SIGNED_OUT) return { kind: 'SIGNED_OUT' };
  if (result.outcome === 'CANCELLED') return { kind: 'IDLE' };
  return { kind: 'FAILED', code: result.code ?? result.outcome };
}

/**
 * Reads the catalog by the active recipe and imports it into StayFlow. Ends `IDLE` with `imported` (StayFlow stamped the
 * hotel's catalog sync), `CHANGED` with the section the PMS changed, `SIGNED_OUT`, `IDLE` when stopped, or `FAILED` with
 * the run's code or the catalog's problem (nothing is imported then).
 */
export async function syncPms(
  input: Run & { recipe: NavigationRecipe; catalog: CatalogImportPort },
): Promise<{ activity: PmsAgentActivity; imported?: true }> {
  let activity: Extract<PmsAgentActivity, { kind: 'SYNCING' }> = { kind: 'SYNCING', readings: [] };
  input.report(activity);
  const result = await readByRecipe({
    origin: input.origin,
    recipe: input.recipe,
    browser: input.browser,
    navigation: input.navigation,
    signal: input.signal,
    masks: input.masks,
    progress: (progress) => {
      activity = advance(activity, progress);
      input.report(activity);
    },
  });
  if (!result.ok) {
    if (result.code === SIGNED_OUT) return { activity: { kind: 'SIGNED_OUT' } };
    if (result.outcome === 'CANCELLED') return { activity: { kind: 'IDLE' } };
    if (result.outcome === 'EXHAUSTED' || result.outcome === 'REACHED' || CHANGED_CODES.has(result.code ?? ''))
      return { activity: { kind: 'CHANGED', sections: [result.section] } };
    return { activity: { kind: 'FAILED', code: result.code ?? result.outcome } };
  }
  const imported = await importCatalog(result.readings, input.catalog, input.signal);
  if (!imported.ok) return { activity: { kind: 'FAILED', problem: imported.problem } };
  return { activity: { kind: 'IDLE' }, imported: true };
}

function advance<T extends { section?: RecipeSectionName; readings: RecipeReading[] }>(
  activity: T,
  progress: RecipeProgress,
): T {
  return 'reading' in progress
    ? { ...activity, readings: [...activity.readings, progress.reading] }
    : { ...activity, section: progress.section };
}

/** The daily reading is due while no device has brought the catalog in line on the hotel's current day. */
export function syncDue(syncedAt: number | null, now: number, timeZone: string): boolean {
  return syncedAt === null || zonedDate(syncedAt, timeZone) !== zonedDate(now, timeZone);
}

/**
 * The DiAgent mark's four states: watching the PMS (an active recipe and a PMS tab to read), learning, needing the
 * person (`help` names for what), or not connected (no active recipe or no PMS tab).
 */
export type PmsAgentStatus =
  | { kind: 'WATCHING' }
  | { kind: 'LEARNING' }
  | { kind: 'NEEDS_HELP'; help: 'CONFIRM' | 'SIGN_IN' | 'CHANGED' | 'FAILED' }
  | { kind: 'OFFLINE' };

export function agentStatus(activity: PmsAgentActivity, connected: boolean): PmsAgentStatus {
  switch (activity.kind) {
    case 'LEARNING':
      return { kind: 'LEARNING' };
    case 'LEARNED':
      return { kind: 'NEEDS_HELP', help: 'CONFIRM' };
    case 'SIGNED_OUT':
      return { kind: 'NEEDS_HELP', help: 'SIGN_IN' };
    case 'CHANGED':
      return { kind: 'NEEDS_HELP', help: 'CHANGED' };
    case 'FAILED':
      return { kind: 'NEEDS_HELP', help: 'FAILED' };
    case 'SYNCING':
      return { kind: 'WATCHING' };
    case 'IDLE':
      return connected ? { kind: 'WATCHING' } : { kind: 'OFFLINE' };
  }
}
