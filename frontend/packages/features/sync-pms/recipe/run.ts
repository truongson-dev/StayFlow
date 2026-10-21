import { z } from 'zod';
import type { AriaNode, BrowserNavigationPort, BrowserObservation, BrowserRefAction } from '@repo/shared/platform';
import type {
  NavigationEvidence,
  NavigationOutcome,
  NavigationRecipe,
  NavigationRun,
  RecipeAction,
  RecipeField,
  RecipeSectionName,
} from '@repo/entities/pms-automation';
import type { MaskRule } from '../navigation/fingerprint';
import { controlState, resolveCachedAction } from '../navigation/locator';
import {
  navigatePms,
  SCROLL,
  type PlacedChoice,
  type NavigationBackend,
  type NavigationBudget,
  type NavigationCache,
  type NavigationProgress,
  type NavigationResult,
  type ReaderStep,
} from '../navigation/runner';
import { readCount, readDetail, readForm, tableRows, type DetailSpec, type TableRow } from './read';

const label = z.string().trim().min(1).max(200);
const key = z.string().regex(/^[a-zA-Z]{1,40}$/);
const nonEmpty = (value: object) => Object.keys(value).length > 0;
const fields = z.record(key, label).refine(nonEmpty);
const action = z.number().int().min(0).max(3);
const counted = z.union([z.object({ before: label }).strict(), z.object({ after: label }).strict()]);
/**
 * How a section's screen is read (`RecipeSection.read`, JSON). A table names the header of each field's column and how
 * its list is known to be read whole, learned per PMS (none of it is a PMS's words in code):
 * - `total`: the words beside the count of records the page states ("trên tổng số" 37, 4 "records");
 * - `next`: which of the section's actions opens the next page, to its last page, where it is disabled or not shown;
 * - `size`: the words beside how many records one page shows ("Hiển thị" 10 "bản ghi", "N per page"), for a list on
 *   one page with fewer records than that and no next page; it goes with nothing else;
 * - `scroll`: a list that loads more as it is scrolled to its end, until it stops growing (or reaches its `total`);
 *   never with a next page.
 * Fields the list does not show are read from each record's detail (`detail`): the section action that opens a record
 * in its table (another than the next page), and each field's label there with which number of its value it is. A
 * form names the label of each field.
 */
const readSpec = z.union([
  z
    .object({
      table: z.object({ columns: fields }).strict(),
      total: counted.optional(),
      size: counted.optional(),
      next: action.optional(),
      scroll: z.literal(true).optional(),
      detail: z
        .object({
          open: action,
          fields: z.record(key, z.object({ label, at: z.number().int().min(1).max(9) }).strict()).refine(nonEmpty),
          zero: z.array(key).max(9).optional(),
        })
        .strict()
        .optional(),
    })
    .strict()
    .refine((spec) => [spec.total, spec.size, spec.next, spec.scroll].some((way) => way !== undefined))
    .refine((spec) => spec.size === undefined || [spec.total, spec.next, spec.scroll].every((way) => way === undefined))
    .refine((spec) => spec.scroll === undefined || spec.next === undefined)
    .refine((spec) => spec.detail === undefined || spec.detail.open !== spec.next),
  z.object({ form: z.object({ fields }).strict() }).strict(),
]);
export type RecipeReadSpec = z.infer<typeof readSpec>;

export type RecipeRecord = Record<string, string | undefined>;
/**
 * Why a table's reading holds all its records, one check per way the spec knows its list's end, made again on every
 * reading (a failed check leaves the reading incomplete, and the part is learned again):
 * - `total`: as many records as the page's shown count;
 * - `end-of-list`: the last page, where the next page is disabled or, named, not shown, after `pages` pages;
 * - `page-size`: one page with fewer records than the `size` the page shows it holds, and no next page;
 * - `scroll-end`: scrolled to its end until it stopped growing; `loads` scrolls brought more records.
 */
export type RecipeProof =
  | { kind: 'total'; count: number }
  | { kind: 'end-of-list'; pages: number }
  | { kind: 'page-size'; size: number }
  | { kind: 'scroll-end'; loads: number };
/** What one section read: every record of its table (all pages, with its proof), or its form as one record. */
export type RecipeReading = { section: RecipeSectionName; records: RecipeRecord[]; proof?: RecipeProof };
/**
 * The run report of one section's run: how it ended (with the server's reason when it was refused, such as the rule a
 * recipe run's drift broke), its steps, model calls and graph reuse, and how its reading was proven whole.
 */
export type SectionRun = {
  section: RecipeSectionName;
  outcome: NavigationOutcome;
  code?: string;
  reason?: string;
  steps: number;
  modelCalls: number;
  /** What the run could spend: its fixed allowance plus what the records it listed earned. */
  budget: NavigationBudget;
  cache: NavigationCache;
  proof?: RecipeProof;
};
/** Report of one section's run as a `SectionRun`. */
export function sectionRun(section: RecipeSectionName, result: NavigationResult, proof?: RecipeProof): SectionRun {
  return {
    section,
    outcome: result.outcome,
    ...(result.code ? { code: result.code } : {}),
    ...(result.reason ? { reason: result.reason } : {}),
    steps: result.steps,
    modelCalls: result.modelCalls,
    budget: result.budget,
    cache: result.cache,
    ...(proof ? { proof } : {}),
  };
}
/**
 * A failed reading names its section, the run's outcome and code, and the server's reason (a drift's rule). Either
 * way `runs` reports every section run made, in order.
 */
export type RecipeResult =
  | { ok: true; readings: RecipeReading[]; modelCalls: number; runs: SectionRun[] }
  | {
      ok: false;
      section: RecipeSectionName;
      outcome: NavigationOutcome;
      code?: string;
      reason?: string;
      modelCalls: number;
      runs: SectionRun[];
    };

/**
 * What a reading or a learning is doing, for the person who watches it: the section it is on with its run's progress,
 * then that section's whole reading once it is read.
 */
export type RecipeProgress =
  | { section: RecipeSectionName; navigation: NavigationProgress }
  | { section: RecipeSectionName; reading: RecipeReading };

/**
 * The code of a reading or learning that stopped because the PMS did not show a section's entry address and sent the
 * tab to another page instead: its login page, once the PMS session has ended. Nothing is read or learned past it.
 */
export const SIGNED_OUT = 'NAVIGATION_SIGNED_OUT';

/**
 * The code of a reading that left its recipe: the server's answer to a recipe run that reached a page the recipe does
 * not know, and the reading's own when the PMS sends a section's entry address to another of its pages.
 */
export const RECIPE_DRIFT = 'NAVIGATION_RECIPE_DRIFT';

/** The run API of the hotel's PMS origin (`navigationApi`). */
export interface RecipeNavigation {
  start(
    origin: string,
    goal: string,
    expect: readonly string[],
    signal: AbortSignal,
    recipe?: number,
  ): Promise<NavigationRun>;
  forRun(id: string): NavigationBackend;
}

export function parseReadSpec(read: string): RecipeReadSpec {
  let json: unknown;
  try {
    json = JSON.parse(read);
  } catch {
    throw new Error('NAVIGATION_RECIPE_UNREADABLE');
  }
  const parsed = readSpec.safeParse(json);
  if (!parsed.success) throw new Error('NAVIGATION_RECIPE_UNREADABLE');
  return parsed.data;
}

/** A page a reader reads, as the runner hands it; `ask` asks a FIELD question (a learning run asks the model). */
export type ReaderPage = {
  observation: BrowserObservation;
  evidence: NavigationEvidence;
  ask?: (field: RecipeField, choices: PlacedChoice[]) => Promise<string>;
};
/** Learns, on the first record detail a learning run opens, each detail field's label and number there. */
export type DetailLearner = (detail: Exclude<AriaNode, string>, page: ReaderPage) => Promise<DetailSpec['fields']>;

/** Scrolls a list's screen at most this often in one reading. */
const MAX_SCROLLS = 100;
/** A scrolled list has reached its end once this many scrolls in a row brought no record. */
const STILL_SCROLLS = 2;

/**
 * A reader of one section's screen for `navigatePms`; `actions` are the section's (`next` names one). A table is read
 * whole by the one way its spec knows its end (`RecipeProof`), checked again on every reading:
 * - with a shown count, until its records number it (paging or scrolling on while they do not);
 * - with a next page, page by page until it is disabled or, when it is named, not shown (an icon button's place not
 *   shown proves nothing). A next page that keeps every record the page listed, in order, and adds more below them
 *   loaded more of the same list ("Tải thêm"): only the records it added are new;
 * - with a page size, one page that shows fewer records than it;
 * - scrolling, until `STILL_SCROLLS` scrolls in a row bring no record (each scroll waits for the page to settle). The
 *   records read so far must stay the first ones of the list: a list that drops or reorders them as it scrolls (one
 *   that only shows the rows in view) is not read.
 * A page already read, a count that changes, more records than the count, fewer with nothing more to load, a page size
 * the page no longer shows, a page full to its size, or a next page shown but not found leave the reading incomplete,
 * and an incomplete reading is not a reading.
 *
 * With a `detail`, each record listed is opened in its table (its row, by the section's open action), its detail
 * fields are read from the detail shown right after its row, and it is closed again by the same action, before the
 * next record and the next page or scroll; the list itself must not change meanwhile. Without the detail's fields (a
 * learning run), `learnDetail` learns them on the first detail opened.
 */
export function sectionReader(actions: readonly RecipeAction[], spec: RecipeReadSpec, learnDetail?: DetailLearner) {
  const records: RecipeRecord[] = [];
  let total: number | undefined;
  // The rows of every page read: a page read again (a next page that leads back) is not more of the list.
  const seen = new Set<string>();
  let pages = 0;
  let proof: RecipeProof | undefined;
  let done = false;
  // Scrolling: whether the screen now shown follows a scroll, the scrolls made, those that brought records, and the
  // scrolls in a row that brought none.
  let scrolled = false;
  let scrolls = 0;
  let loads = 0;
  let still = 0;
  // Whether the screen now shown follows the next page.
  let paged = false;
  let rowsListed: string[] = [];
  const detail = 'table' in spec ? spec.detail : undefined;
  let detailFields = detail && Object.keys(detail.fields).length ? detail.fields : undefined;
  // The page being read: what it lists, where its records start in `records`, those whose detail is still to read,
  // and the one whose detail the reader has just opened or closed.
  let listed = '';
  let first = 0;
  let unread: number[] = [];
  let opened: number | undefined;
  let closed = false;
  // Opens or closes a record's detail: the open action, on that record's own row.
  const toggle = (row: TableRow, evidence: NavigationEvidence): BrowserRefAction => {
    const open = detail && actions[detail.open];
    if (
      !open ||
      !row.ref ||
      !evidence.candidates.some((candidate) => candidate.frameId === row.frameId && candidate.ref === row.ref)
    )
      throw new Error('NAVIGATION_READ_FAILED');
    return { kind: open.kind, frameId: row.frameId, ref: row.ref, locator: open.locator };
  };
  const read = async (page: ReaderPage): Promise<ReaderStep> => {
    const { observation, evidence } = page;
    if ('form' in spec) {
      records.push(readForm(observation, spec.form));
      done = true;
      return undefined;
    }
    const rows = tableRows(observation, spec.table);
    const count = spec.total === undefined ? undefined : readCount(observation, spec.total, { selectors: false });
    if (!rows || count === null) throw new Error('NAVIGATION_READ_FAILED');
    const shown = JSON.stringify(rows.map((row) => row.record));
    if (opened !== undefined || closed) {
      // The same page, with a record's detail the reader opened or closed: what it lists has not changed.
      if (shown !== listed || count !== total) throw new Error('NAVIGATION_READ_INCOMPLETE');
      if (opened !== undefined) {
        const at = opened;
        const row = rows[at]!;
        // Only the opened record shows a detail, so the detail is that record's.
        if (!row.detail || rows.some((other, index) => index !== at && other.detail))
          throw new Error('NAVIGATION_READ_FAILED');
        detailFields ??= learnDetail ? await learnDetail(row.detail, page) : undefined;
        if (!detailFields) throw new Error('NAVIGATION_READ_FAILED');
        Object.assign(records[first + at]!, readDetail(row.detail, { fields: detailFields, zero: detail?.zero }));
        const close = toggle(row, evidence);
        opened = undefined;
        closed = true;
        return close;
      }
      if (rows.some((row) => row.detail)) throw new Error('NAVIGATION_READ_INCOMPLETE');
      closed = false;
    } else {
      if (count !== total && pages > 0) throw new Error('NAVIGATION_READ_INCOMPLETE');
      const keys = rows.map((row) => JSON.stringify(row.record));
      const keeps = keys.length >= rowsListed.length && rowsListed.every((key, at) => keys[at] === key);
      // A scrolled list keeps what it listed and adds below it, as does a next page that loads more of the same list;
      // any other page must be one not read yet.
      if (scrolled && !keeps) throw new Error('NAVIGATION_READ_INCOMPLETE');
      const more = paged && keeps && keys.length > rowsListed.length;
      if (!scrolled && !more && seen.has(shown)) throw new Error('NAVIGATION_READ_INCOMPLETE');
      const known = scrolled || more ? rowsListed.length : 0;
      if (scrolled) {
        if (keys.length > known) loads++;
        still = keys.length > known ? 0 : still + 1;
      } else {
        pages++;
        // Records of a page that loaded more keep their place: its rows start where they did.
        if (!more) first = records.length;
      }
      scrolled = false;
      paged = false;
      total = count;
      seen.add(shown);
      listed = shown;
      rowsListed = keys;
      records.push(...rows.slice(known).map((row) => ({ ...row.record })));
      if (total !== undefined && records.length > total) throw new Error('NAVIGATION_READ_INCOMPLETE');
      if (detail) {
        // A detail already open, not by the reader, cannot be told apart from the one it opens.
        if (rows.some((row) => row.detail)) throw new Error('NAVIGATION_READ_FAILED');
        unread = rows.map((_, at) => at).slice(known);
      }
    }
    const next = unread[0];
    if (next !== undefined) {
      const open = toggle(rows[next]!, evidence);
      unread.shift();
      opened = next;
      return open;
    }
    if (total !== undefined && records.length === total) {
      proof = { kind: 'total', count: total };
      done = true;
      return undefined;
    }
    const nextPage = spec.next === undefined ? undefined : actions[spec.next];
    const action =
      nextPage &&
      resolveCachedAction({ kind: nextPage.kind, frameId: 0, ref: 'e0', locator: nextPage.locator }, evidence);
    if (action) {
      paged = true;
      return action;
    }
    if (spec.scroll) {
      if (still < STILL_SCROLLS) {
        if (scrolls >= MAX_SCROLLS) throw new Error('NAVIGATION_READ_INCOMPLETE');
        scrolls++;
        scrolled = true;
        return SCROLL;
      }
      // Stopped growing short of its stated count: the list did not load the rest.
      if (total !== undefined) throw new Error('NAVIGATION_READ_INCOMPLETE');
      proof = { kind: 'scroll-end', loads };
      done = true;
      return undefined;
    }
    if (spec.size) {
      // One page, fewer records than a page holds: nothing is on another page.
      const size = readCount(observation, spec.size, { selectors: true });
      if (size === null) throw new Error('NAVIGATION_READ_FAILED');
      if (pages !== 1 || records.length >= size) throw new Error('NAVIGATION_READ_INCOMPLETE');
      proof = { kind: 'page-size', size };
      done = true;
      return undefined;
    }
    // Without a shown count the list ends where its next page is disabled or, named, not shown; anything else is
    // unproven.
    if (
      total === undefined &&
      nextPage &&
      ['disabled', 'absent'].includes(controlState(nextPage.locator, evidence) ?? '')
    ) {
      proof = { kind: 'end-of-list', pages };
      done = true;
      return undefined;
    }
    throw new Error('NAVIGATION_READ_INCOMPLETE');
  };
  return {
    read,
    /** How many records it has listed so far (the run's budget grows with them). */
    listed: () => records.length,
    records: () => (done ? records : undefined),
    proof: () => (done ? proof : undefined),
    /** The detail fields the reading read by, learned or given. */
    detail: () => detailFields,
  };
}

/**
 * Reads the hotel's catalog by its active recipe, section by section: opens the section's entry address in the
 * PMS tab, follows the recipe's route with a recipe run (the server answers every decision from the recipe, with no
 * model) and reads the section's screen completely. The first section that does not reach and read its screen stops
 * the reading; a recipe run that leaves the recipe ends with `RECIPE_DRIFT`, as does an entry address the PMS sends to
 * another of its pages before any run; an entry address that lands on the PMS's sign-in page ends it with `SIGNED_OUT`.
 */
export async function readByRecipe(input: {
  origin: string;
  recipe: NavigationRecipe;
  browser: BrowserNavigationPort;
  navigation: RecipeNavigation;
  signal: AbortSignal;
  masks?: MaskRule[];
  progress?: (progress: RecipeProgress) => void;
}): Promise<RecipeResult> {
  const { origin, recipe, browser, navigation, signal } = input;
  if (recipe.status !== 'ACTIVE') throw new Error('NAVIGATION_RECIPE_CHANGED');
  const readings: RecipeReading[] = [];
  const runs: SectionRun[] = [];
  let modelCalls = 0;
  for (const section of recipe.sections) {
    if (new URL(section.entryUrl).origin !== origin) throw new Error('NAVIGATION_ORIGIN_CHANGED');
    const reader = sectionReader(section.actions, parseReadSpec(section.read));
    const landing = await browser.open(section.entryUrl, signal);
    if (landing.kind !== 'SHOWN')
      return {
        ok: false,
        section: section.name,
        outcome: 'UNAVAILABLE',
        code: landing.kind === 'SIGN_IN' ? SIGNED_OUT : RECIPE_DRIFT,
        modelCalls,
        runs,
      };
    const run = await navigation.start(origin, section.goal, section.expect, signal, recipe.version);
    if (run.recipe !== recipe.version) throw new Error('NAVIGATION_RECIPE_CHANGED');
    const result = await navigatePms({
      run,
      browser,
      backend: navigation.forRun(run.id),
      signal,
      masks: input.masks,
      read: reader.read,
      listed: reader.listed,
      progress: (navigation) => input.progress?.({ section: section.name, navigation }),
    });
    modelCalls += result.modelCalls;
    const records = reader.records();
    const proof = reader.proof();
    runs.push(sectionRun(section.name, result, proof));
    if (result.outcome !== 'REACHED' || !records)
      return {
        ok: false,
        section: section.name,
        outcome: result.outcome,
        code: result.code,
        ...(result.reason ? { reason: result.reason } : {}),
        modelCalls,
        runs,
      };
    const reading: RecipeReading = { section: section.name, records, ...(proof ? { proof } : {}) };
    readings.push(reading);
    input.progress?.({ section: section.name, reading });
  }
  return { ok: true, readings, modelCalls, runs };
}
