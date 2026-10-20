import type { AriaNode, BrowserNavigationPort, BrowserObservation, BrowserRefAction } from '@repo/shared/platform';
import type {
  NavigationEvidence,
  NavigationOutcome,
  NavigationRecipe,
  RecipeAction,
  RecipeField,
  RecipeSection,
  RecipeSectionName,
} from '@repo/entities/pms-automation';
import type { MaskRule } from '../navigation/fingerprint';
import { controlState, learnableAction, screenLocators, snapshotFrames } from '../navigation/locator';
import { treeControls } from '../navigation/tree';
import { navigatePms, NOT_GOAL, type PlacedChoice } from '../navigation/runner';
import {
  countPhrases,
  detailLabels,
  formLabels,
  numberPhrasesIn,
  tableColumns,
  tableRows,
  type CountedBy,
  type CountPhrase,
  type DetailSpec,
} from './read';
import {
  SIGNED_OUT,
  parseReadSpec,
  sectionReader,
  sectionRun,
  type ReaderPage,
  type RecipeNavigation,
  type RecipeProgress,
  type RecipeReadSpec,
  type RecipeReading,
  type SectionRun,
} from './run';

/**
 * One field a section reads: the FIELD question that finds it and the record key the Property import takes. A `zero`
 * detail field the PMS shows no number for is 0 (a room type shown as "2 người lớn" takes no children).
 */
type FieldPlan = { field: RecipeField; key: string; required: boolean; zero?: true };

/**
 * What each section reads. A table's `detail` fields are not in its list: each record shows them once it is opened in
 * its table (a room type's capacities, in the detail its row opens, which only shows them: nothing there is saved).
 * An optional section that cannot be learned is skipped (the hotel keeps what StayFlow has); the others must be.
 */
export const RECIPE_SECTIONS: ReadonlyArray<{
  name: RecipeSectionName;
  goal: string;
  shape: 'form' | 'table';
  optional: boolean;
  fields: readonly FieldPlan[];
  detail?: readonly FieldPlan[];
}> = [
  {
    name: 'HOTEL_INFO',
    goal: "Open the screen that shows the hotel's own details (its name and address)",
    shape: 'form',
    optional: true,
    fields: [
      { field: 'HOTEL_ADDRESS', key: 'address', required: true },
      { field: 'HOTEL_CURRENCY', key: 'currency', required: false },
    ],
  },
  {
    name: 'ROOM_TYPES',
    goal: 'Open the list of the room types (room classes) of the hotel',
    shape: 'table',
    optional: false,
    fields: [
      { field: 'ROOM_TYPE_NAME', key: 'name', required: true },
      { field: 'ROOM_TYPE_CODE', key: 'code', required: false },
    ],
    detail: [
      { field: 'ROOM_TYPE_STANDARD_ADULTS', key: 'standardAdult', required: true },
      { field: 'ROOM_TYPE_STANDARD_CHILDREN', key: 'standardChildren', required: false, zero: true },
      { field: 'ROOM_TYPE_MAX_ADULTS', key: 'maxAdult', required: true },
      { field: 'ROOM_TYPE_MAX_CHILDREN', key: 'maxChildren', required: false, zero: true },
    ],
  },
  {
    name: 'ROOMS',
    goal: "Open the list of the hotel's rooms, each with its room type",
    shape: 'table',
    optional: false,
    fields: [
      { field: 'ROOM_NAME', key: 'name', required: true },
      { field: 'ROOM_TYPE', key: 'type', required: true },
      { field: 'ROOM_CODE', key: 'code', required: false },
      { field: 'ROOM_FLOOR', key: 'floor', required: false },
      { field: 'ROOM_STATUS', key: 'status', required: false },
    ],
  },
];

/** Characters of one shown value in a choice; the runner and the server mask values before any model reads them. */
const VALUE_CHARS = 60;
const clip = (value: string) => value.slice(0, VALUE_CHARS);
/** Icon-font glyphs (private use characters) say nothing to the model. */
const withoutGlyphs = (value: string | undefined) => (value ?? '').replace(/\p{Co}/gu, '').trim();
/** Controls offered as a list's next page, in page order. */
const MAX_CONTROLS = 60;
const CONTROL_ROLES = new Set(['button', 'link', 'menuitem', 'tab']);

type Ask = (field: RecipeField, choices: PlacedChoice[]) => Promise<string>;
type Page = { observation: BrowserObservation; evidence: NavigationEvidence; ask: Ask };
type Plan = (typeof RECIPE_SECTIONS)[number];

/**
 * The option the model says shows `field`: undefined for NONE. An unsure answer stops the learning (a person helps),
 * unless the field may go unread (`unsureUnread`, an optional field): then it is not read, as for NONE. An answer that
 * is not an offered option is not an answer.
 */
async function pick(ask: Ask, field: RecipeField, choices: PlacedChoice[], unsureUnread = false) {
  if (!choices.length) return undefined;
  const answer = await ask(field, choices);
  if (answer === 'NONE' || (answer === 'UNCERTAIN' && unsureUnread)) return undefined;
  if (answer === 'UNCERTAIN') throw new Error('NAVIGATION_FIELD_UNCERTAIN');
  const index = choices.findIndex((choice) => choice.id === answer);
  if (index === -1) throw new Error('NAVIGATION_FIELD_UNCERTAIN');
  return index;
}

/**
 * Each field's label or header (`name`, what the reading spec keeps). An option `shows` what the page shows of it
 * (JSON, as every choice the model reads). A required field the page does not show maps nothing (undefined: the caller
 * says what that means); one the model is unsure of, or whose option another field already took, fails. An optional
 * field in any of these cases is not read: a wrong column would
 * import wrong values, and the person checks what was read before confirming the recipe (live, KiotViet's rooms
 * "Trạng thái" column shows "Đang kinh doanh", whether a room is sold, not its vacant/occupied/dirty status, and the
 * model was unsure, NONE 0.53).
 */
async function mapFields<T>(ask: Ask, fields: readonly FieldPlan[], options: Array<{ name: T; shows: object }>) {
  const choices = options.map((option, at) => ({ id: `o${at}`, description: JSON.stringify(option.shows) }));
  const mapped: Record<string, T> = {};
  const used = new Set<number>();
  for (const plan of fields) {
    const at = await pick(ask, plan.field, choices, !plan.required);
    if (at === undefined || used.has(at)) {
      // Two fields read from one column: the required one keeps it, an optional one is not read.
      if (!plan.required) continue;
      if (at === undefined) return undefined;
      throw new Error('NAVIGATION_FIELD_UNCERTAIN');
    }
    used.add(at);
    mapped[plan.key] = options[at]!.name;
  }
  return mapped;
}

/**
 * A number a page shows about a list, as a choice: its text with the number in brackets, and the number; the question
 * shows the node it stands in with its neighbours ("Hiển thị" before a page-size selector).
 */
const countChoice = (item: CountPhrase, id: string): PlacedChoice => ({
  id,
  description: JSON.stringify({
    text: clip(item.text),
    count: item.count,
    ...(item.selector ? { selector: true } : {}),
  }),
  ...(item.at ? { at: item.at } : {}),
});

/** How a list is known to be read whole (`RecipeReadSpec`): the ways it learned, at least one. */
type Paging = { total?: CountedBy; next?: RecipeAction; size?: CountedBy; scroll?: true };

/**
 * How a list is known to be read whole, learned from its first page (`listed` records), in this order:
 * 1. the count of records it states (`LIST_TOTAL`), among the numbers outside its rows and outside values a person
 *    picks; with no next page, a list that shows fewer records than its count is scrolled to it;
 * 2. without a count, how many records one page shows (`PAGE_SIZE`), among the numbers outside its rows, a page-size
 *    selector's value included: a first page that lists fewer records than that shows the whole list, and nothing
 *    else is asked;
 * 3. its next page (`NEXT_PAGE`, a control the descriptor names on its own), among the page's controls in the state
 *    the page proves of it: disabled when it shows the whole list (its count), enabled when more may follow (fewer
 *    than its count, or full to its page size), either when nothing says (a list on its only page shows its next
 *    page disabled). An icon button shows its place in its group ("3/4", such as a pager's first, previous, next and
 *    last) and what its siblings show (`beside`: the page number, "1 - 10 trên tổng số 16 phòng"), icon glyphs left
 *    out; the question's evidence shows an icon button's line with its neighbours and places (a named control states
 *    itself). Without a count, the next page must be a control whose state the page shows by its accessible name or
 *    its place, so its last page can show it disabled (or, named, not at all);
 * 4. else scrolling, proven only when scrolling loads more of the list while it is learned (`sectionLearner`).
 * Each number is offered with its text, the number in brackets, so two equal numbers of one text stay apart.
 */
async function learnPaging({ observation, evidence, ask }: Page, listed: number): Promise<Paging> {
  const counts = countPhrases(observation, { selectors: false });
  const total = await pick(
    ask,
    'LIST_TOTAL',
    counts.map((item, at) => countChoice(item, `t${at}`)),
  );
  const counted = total === undefined ? undefined : counts[total]!;
  let shows: ReturnType<typeof countPhrases>[number] | undefined;
  if (!counted) {
    const sizes = countPhrases(observation, { selectors: true });
    const size = await pick(
      ask,
      'PAGE_SIZE',
      sizes.map((item, at) => countChoice(item, `s${at}`)),
    );
    shows = size === undefined ? undefined : sizes[size]!;
    if (shows && listed < shows.count) return { size: shows.counted };
  }
  // What the page proves of its next page: disabled under the whole list, enabled when more may follow.
  const disabled = counted ? listed >= counted.count : shows ? false : undefined;
  const candidates = new Map(evidence.candidates.map((item) => [`${item.frameId}:${item.ref}`, item]));
  const shown = treeControls(snapshotFrames(evidence) ?? []).filter((item) => CONTROL_ROLES.has(item.role));
  // An enabled control is the candidate the server rebuilds its descriptor from; a disabled one is only in the tree.
  const controls = shown
    .flatMap((item) => {
      if (item.disabled) return [item];
      const candidate = candidates.get(`${item.frameId}:${item.ref}`);
      return candidate ? [{ ...candidate, disabled: false, beside: item.beside }] : [];
    })
    .filter((item) => disabled === undefined || item.disabled === disabled)
    .slice(0, MAX_CONTROLS);
  const control = await pick(
    ask,
    'NEXT_PAGE',
    controls.map((item, at) => {
      const near = item.ancestors
        .map((ancestor) => ancestor.name)
        .filter(Boolean)
        .at(-1);
      const name = withoutGlyphs(item.name);
      const text = withoutGlyphs(item.text);
      return {
        id: `c${at}`,
        description: JSON.stringify({
          role: item.role,
          ...(name ? { name: clip(name) } : {}),
          ...(text ? { text: clip(text) } : {}),
          ...(item.place ? { place: item.place } : {}),
          ...(item.disabled ? { disabled: true } : {}),
          ...(near ? { near: clip(near) } : {}),
          ...(item.beside.length ? { beside: clip(item.beside.join(' | ')) } : {}),
        }),
        // A control without words is seen in place, beside its group (a pager's page number and count).
        ...(item.place && item.ref ? { at: { frameId: item.frameId, ref: item.ref } } : {}),
      };
    }),
  );
  let next: RecipeAction | undefined;
  if (control !== undefined) {
    const element = controls[control]!;
    if (element.disabled) {
      // Named among every control the page shows, so the descriptor still names it alone once it is enabled.
      const locator = screenLocators([...evidence.candidates, ...shown.filter((item) => item.disabled)])(element);
      if (controlState(locator, evidence) === 'disabled') next = { kind: 'CLICK', locator };
    } else {
      const locator = screenLocators(evidence.candidates)(element);
      const action: BrowserRefAction = { kind: 'CLICK', frameId: element.frameId, ref: element.ref, locator };
      if (learnableAction(action, evidence)) next = { kind: 'CLICK', locator };
    }
  }
  if (counted) return { total: counted.counted, ...(next ? { next } : listed < counted.count ? { scroll: true } : {}) };
  if (next && ['enabled', 'disabled'].includes(controlState(next.locator, evidence) ?? '')) return { next };
  return { scroll: true };
}

/**
 * Learns how a record's detail is read, on the first detail opened: each detail field is one number of a value beside
 * a label there ("Sức chứa tiêu chuẩn: 1 người lớn, 2 trẻ em" offers its first and its second number).
 */
async function learnDetail(
  plan: readonly FieldPlan[],
  detail: Exclude<AriaNode, string>,
  { ask }: ReaderPage,
): Promise<DetailSpec['fields']> {
  if (!ask) throw new Error('NAVIGATION_FIELD_MISSING');
  // An option shows its number with the words beside it ("1 trẻ em"): which count it is, even when the values match.
  const options = detailLabels(detail).flatMap(({ label, value }) =>
    numberPhrasesIn(value).map((number, at) => ({
      name: { label, at: at + 1 },
      shows: { label: clip(label), value: clip(value), number: clip(number), nthNumber: at + 1 },
    })),
  );
  const fields = await mapFields(ask, plan, options);
  if (!fields) throw new Error('NAVIGATION_FIELD_MISSING');
  return fields;
}

/**
 * The section action that opens a record in its table: a click on its row, named as the row of its structure (a
 * record's descriptor never holds its words), so it opens every record of the list.
 */
function learnOpen({ observation, evidence }: Page, columns: Record<string, string>): RecipeAction {
  const row = tableRows(observation, { columns })?.[0];
  const candidate =
    row?.ref && evidence.candidates.find((item) => item.frameId === row.frameId && item.ref === row.ref);
  if (!candidate) throw new Error('NAVIGATION_FIELD_MISSING');
  const locator = screenLocators(evidence.candidates)(candidate);
  const action: BrowserRefAction = { kind: 'CLICK', frameId: candidate.frameId, ref: candidate.ref, locator };
  if (!learnableAction(action, evidence)) throw new Error('NAVIGATION_FIELD_MISSING');
  return { kind: 'CLICK', locator };
}

/**
 * Learns how to read a section's screen with FIELD questions: the read spec and the section's actions, or undefined
 * when the screen does not show a field the section must read (it is not the section's screen). A table with detail
 * fields gets its open action here and its detail fields once the first detail is open (the spec's `detail.fields` is
 * empty until then).
 */
async function learnReading(
  plan: Plan,
  page: Page,
): Promise<{ spec: RecipeReadSpec; actions: RecipeAction[] } | undefined> {
  if (plan.shape === 'form') {
    const labels = formLabels(page.observation);
    const fields = await mapFields(
      page.ask,
      plan.fields,
      labels.map((item) => ({ name: item.label, shows: { label: clip(item.label), value: clip(item.value) } })),
    );
    return fields && { spec: parseReadSpec(JSON.stringify({ form: { fields } })), actions: [] };
  }
  const columns = tableColumns(page.observation);
  if (!columns?.length) throw new Error('NAVIGATION_FIELD_MISSING');
  const mapped = await mapFields(
    page.ask,
    plan.fields,
    columns.map((column) => ({
      name: column.header,
      shows: { column: clip(column.header), values: column.samples.map(clip) },
    })),
  );
  if (!mapped) return undefined;
  const { next, ...paging } = await learnPaging(page, tableRows(page.observation, { columns: mapped })?.length ?? 0);
  const detail = plan.detail;
  const open = detail ? learnOpen(page, mapped) : undefined;
  const actions = [...(next ? [next] : []), ...(open ? [open] : [])];
  const spec = { table: { columns: mapped }, ...paging, ...(next ? { next: 0 } : {}) };
  // The detail's fields are learned on the first detail the reading opens.
  if (open && detail) {
    const zero = detail.filter((field) => field.zero).map((field) => field.key);
    return {
      spec: { ...spec, detail: { open: actions.indexOf(open), fields: {}, ...(zero.length ? { zero } : {}) } },
      actions,
    };
  }
  return { spec: parseReadSpec(JSON.stringify(spec)), actions };
}

/**
 * A reader for a learning run: on the goal screen it learns the reading once, then reads the whole section with it,
 * as a recipe run would, so what it learned is proven on every page before anyone confirms it.
 */
function sectionLearner(plan: Plan) {
  let learning: { spec: RecipeReadSpec; actions: RecipeAction[]; reader: ReturnType<typeof sectionReader> } | undefined;
  const read = async (page: Page) => {
    if (!learning) {
      const learned = await learnReading(plan, page);
      // The goal check took a page that does not show what the section reads (live, the room types list for the rooms
      // goal, without a room name): it is not the section's screen, and the run explores on.
      if (!learned) return NOT_GOAL;
      const { spec, actions } = learned;
      const detail = plan.detail;
      learning = {
        spec,
        actions,
        reader: sectionReader(actions, spec, detail && ((node, at) => learnDetail(detail, node, at))),
      };
    }
    const step = await learning.reader.read(page);
    const proof = learning.reader.proof();
    // A list that never loaded more as it was scrolled shows neither that it loads more nor where it ends.
    if (proof?.kind === 'scroll-end' && proof.loads === 0) throw new Error('NAVIGATION_LIST_UNPROVEN');
    return step;
  };
  const result = () => {
    const records = learning?.reader.records();
    if (!learning || !records) return undefined;
    const { spec, reader } = learning;
    const fields = reader.detail();
    const read = 'table' in spec && spec.detail && fields ? { ...spec, detail: { ...spec.detail, fields } } : spec;
    return { spec: parseReadSpec(JSON.stringify(read)), actions: learning.actions, records, proof: reader.proof() };
  };
  // What the section reads must be on its screen: a table with headed columns, or labelled fields.
  const shows = (observation: BrowserObservation) =>
    plan.shape === 'form' ? formLabels(observation).length > 0 : Boolean(tableColumns(observation)?.length);
  return { read, result, shows, listed: () => learning?.reader.listed() ?? 0 };
}

/** Where a section's learning stopped. */
export type LearnStop = { section: RecipeSectionName; outcome: NavigationOutcome; code?: string; reason?: string };

/**
 * A learned draft with what each section read while learning it (the person checks these counts) and the optional
 * sections it skipped with why, or where it stopped. Either way `runs` reports every learning run made, in order.
 */
export type LearnResult =
  | {
      ok: true;
      recipe: NavigationRecipe;
      readings: RecipeReading[];
      skipped: LearnStop[];
      modelCalls: number;
      runs: SectionRun[];
    }
  | ({ ok: false; modelCalls: number; runs: SectionRun[] } & LearnStop);

/**
 * Learns the hotel's reading recipe from its PMS tab: each section starts from the page the tab showed when learning
 * began (`home`, reopened before each section), explores to the section's screen with the model, learns how to read
 * it and reads it whole. The learned sections are saved as a draft that a person confirms; nothing is active yet.
 * `sections` learns only those (in `RECIPE_SECTIONS` order), such as the ones a recipe run drifted on; all by default.
 * The draft replaces the whole recipe, so the sections of the active recipe (`keep`) that are not learned again are
 * kept in it as they are. A home page the PMS sends to its login page stops it with `SIGNED_OUT`; one it sends to
 * another of its pages is its start page moved: learning goes on from the page it landed on (`moved` tells the caller,
 * which keeps it as the home where learning starts again).
 */
export async function learnRecipe(input: {
  origin: string;
  home: string;
  browser: BrowserNavigationPort;
  navigation: RecipeNavigation;
  draft: (sections: RecipeSection[], signal: AbortSignal) => Promise<NavigationRecipe>;
  signal: AbortSignal;
  masks?: MaskRule[];
  sections?: readonly RecipeSectionName[];
  keep?: NavigationRecipe;
  progress?: (progress: RecipeProgress) => void;
  moved?: (home: string) => void;
}): Promise<LearnResult> {
  const { origin, browser, navigation, signal } = input;
  let home = input.home;
  if (new URL(home).origin !== origin) throw new Error('NAVIGATION_ORIGIN_CHANGED');
  if (input.keep && input.keep.status !== 'ACTIVE') throw new Error('NAVIGATION_RECIPE_CHANGED');
  const plans = RECIPE_SECTIONS.filter((plan) => !input.sections || input.sections.includes(plan.name));
  if (!plans.length) throw new Error('NAVIGATION_INVALID_REQUEST');
  const sections: RecipeSection[] = [];
  const readings: RecipeReading[] = [];
  const runs: SectionRun[] = [];
  const skipped: LearnStop[] = [];
  let modelCalls = 0;
  for (const plan of plans) {
    const landing = await browser.open(home, signal);
    if (landing.kind === 'SIGN_IN')
      return { ok: false, section: plan.name, outcome: 'UNAVAILABLE', code: SIGNED_OUT, modelCalls, runs };
    if (landing.kind === 'MOVED') {
      home = landing.url;
      input.moved?.(home);
    }
    const run = await navigation.start(origin, plan.goal, [], signal);
    const learner = sectionLearner(plan);
    const result = await navigatePms({
      run,
      browser,
      backend: navigation.forRun(run.id),
      signal,
      masks: input.masks,
      shows: learner.shows,
      read: learner.read,
      listed: learner.listed,
      progress: (progress) => input.progress?.({ section: plan.name, navigation: progress }),
    });
    modelCalls += result.modelCalls;
    const learned = learner.result();
    runs.push(sectionRun(plan.name, result, learned?.proof));
    if (result.outcome !== 'REACHED' || !learned || !result.entry || !result.screen) {
      const stop: LearnStop = {
        section: plan.name,
        outcome: result.outcome,
        ...(result.code ? { code: result.code } : {}),
        ...(result.reason ? { reason: result.reason } : {}),
      };
      // A cancelled learning stops whatever the section; an optional one that fails otherwise is skipped.
      if (!plan.optional || result.outcome === 'CANCELLED') return { ok: false, ...stop, modelCalls, runs };
      skipped.push(stop);
      continue;
    }
    sections.push({
      name: plan.name,
      goal: plan.goal,
      expect: [],
      entry: result.entry.screen,
      entryUrl: result.entry.url,
      screen: result.screen,
      read: JSON.stringify(learned.spec),
      actions: learned.actions,
    });
    const reading: RecipeReading = {
      section: plan.name,
      records: learned.records,
      ...(learned.proof ? { proof: learned.proof } : {}),
    };
    readings.push(reading);
    input.progress?.({ section: plan.name, reading });
  }
  // Nothing learned (only optional sections asked, all skipped) drafts nothing.
  const last = skipped.at(-1);
  if (!sections.length && last) return { ok: false, ...last, modelCalls, runs };
  const kept = (input.keep?.sections ?? []).filter((section) => !plans.some((plan) => plan.name === section.name));
  const order = (section: RecipeSection) => RECIPE_SECTIONS.findIndex((plan) => plan.name === section.name);
  const drafted = [...sections, ...kept].sort((a, b) => order(a) - order(b));
  return { ok: true, recipe: await input.draft(drafted, signal), readings, skipped, modelCalls, runs };
}
