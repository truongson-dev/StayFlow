import { describe, expect, it, vi } from 'vitest';
import type { AriaNode, BrowserObservation, BrowserRefAction } from '@repo/shared/platform';
import type {
  NavigationDecisionRequest,
  NavigationRecipe,
  NavigationRun,
  RecipeField,
  RecipeSection,
  RecipeSectionName,
} from '@repo/entities/pms-automation';
import { fingerprint } from '../navigation/fingerprint';
import type { NavigationBackend } from '../navigation/runner';
import { RECIPE_SECTIONS, learnRecipe } from './learn';
import { countPhrases, formLabels, tableColumns } from './read';
import { SIGNED_OUT, parseReadSpec, type RecipeProgress } from './run';

const ORIGIN = 'https://pms.example';
type Ancestor = { role: string; name: string };
const page = (route: string, ...tree: AriaNode[]): BrowserObservation => {
  // Buttons and table rows a person can press, with their nearest four ancestors.
  const candidates: BrowserObservation['frames'][number]['candidates'] = [];
  const visit = (nodes: AriaNode[], ancestors: Ancestor[]) => {
    for (const node of nodes) {
      if (typeof node !== 'object') continue;
      if (['button', 'row'].includes(node.role) && typeof node.ref === 'string' && !node.disabled)
        candidates.push({ frameId: 0, ref: node.ref, role: node.role, name: node.name ?? '', ancestors });
      visit(node.children ?? [], [...ancestors, { role: node.role, name: node.name ?? '' }].slice(-4));
    }
  };
  visit(tree, []);
  return {
    frames: [{ frameId: 0, url: `${ORIGIN}/app/#/${route}`, documentId: route, revision: 1, tree, candidates }],
  };
};
const grid = (headers: string[], rows: string[][]): AriaNode => ({
  role: 'grid',
  children: [
    { role: 'row', children: headers.map((name) => ({ role: 'columnheader', name })) },
    ...rows.map((cells) => ({ role: 'row', children: cells.map((name) => ({ role: 'gridcell', name })) })),
  ],
});
const ROOM_HEADERS = ['Tên phòng', 'Hạng phòng', 'Khu vực', 'Ghi chú'];
type RoomType = { code: string; name: string; standard: string; max: string };
const ROOM_TYPES: RoomType[] = [
  { code: 'STD', name: 'Standard', standard: '2 người lớn, 1 trẻ em', max: '3 người lớn, 2 trẻ em' },
  { code: 'DLX', name: 'Deluxe', standard: '2 người lớn, 0 trẻ em', max: '4 người lớn, 1 trẻ em' },
];
const labelled = (label: string, value: string): AriaNode => ({
  role: 'generic',
  children: [
    { role: 'generic', text: label },
    { role: 'generic', children: [{ role: 'textbox', name: 'Chưa có', text: value }] },
  ],
});
/**
 * The room types list as KiotViet shows it (live probe, 2026-11-03): a row opens its room type's detail in the table,
 * right after it, in one wide cell with its own tabs, the capacities beside their labels and a price table.
 */
const typesPage = (open?: number, adultsOnly = false, types = ROOM_TYPES) =>
  page(
    'types',
    { role: 'heading', name: 'Hạng phòng' },
    {
      role: 'grid',
      children: [
        { role: 'row', children: ['Mã hạng', 'Tên hạng phòng'].map((name) => ({ role: 'columnheader', name })) },
        ...types.flatMap((type, at) => [
          {
            role: 'row',
            ref: `r${at}`,
            name: `${type.code} ${type.name}`,
            children: [type.code, type.name].map((name) => ({ role: 'gridcell', name })),
          },
          ...(open === at
            ? [
                {
                  role: 'row',
                  children: [
                    {
                      role: 'gridcell',
                      children: [
                        { role: 'tablist', children: [{ role: 'tab', name: 'Tổng quan', selected: true }] },
                        labelled('Số lượng phòng', '4'),
                        ...[
                          ['Sức chứa tiêu chuẩn', type.standard],
                          ['Sức chứa tối đa', type.max],
                        ].map(([label, value]) => labelled(label!, adultsOnly ? value!.split(',')[0]! : value!)),
                        grid(['Loại hình lưu trú', 'Giá cơ sở'], [['Ngày đêm', '500,000']]),
                      ],
                    },
                  ],
                },
              ]
            : []),
        ]),
      ],
    },
    { role: 'generic', text: `Hiển thị 1 - ${types.length} trên tổng số ${types.length} hạng phòng` },
  );

/**
 * How a PMS shows its room list, as different PMS do; `loaded` is how many times it was scrolled to its end.
 * - `pager`: two pages with a named next page, disabled on the last, and no count;
 * - `page-size`: one page with a page-size selector ("Hiển thị" [15 bản ghi], as KiotViet), no count, no next page,
 *   below KiotViet's header icons (named by icon-font glyphs);
 * - `counted-after`: one page stating its count after the number ("3 phòng");
 * - `scroll`: no pager, no count: two rooms, and the third once scrolled to its end;
 * - `full-page`: as `page-size`, but the page is full to its size and scrolling loads nothing: nothing proves it whole;
 * - `bare`: rooms alone, no pager, no count, no page size, and scrolling loads nothing: never taken for one page;
 * - `load-more`: two rooms and a "Tải thêm" button that adds the third below them and is then no longer shown;
 * - `page-size-pager`: as `pager`, with a page-size selector full on the first page ("Hiển thị" [2 bản ghi]);
 * - `icon-pager`: two pages and KiotViet's pager (live, 2026-11-04): first, previous, the page number, next and last,
 *   the icon buttons named by an icon-font glyph only, beside the count of the list.
 */
type RoomsShape =
  | 'pager'
  | 'page-size'
  | 'counted-after'
  | 'scroll'
  | 'full-page'
  | 'bare'
  | 'load-more'
  | 'page-size-pager'
  | 'icon-pager';
/** Pages that a pager turns, not a scroll. */
type PagedShape = 'pager' | 'page-size-pager' | 'icon-pager';
const paged = (shape: RoomsShape): shape is PagedShape => ['pager', 'page-size-pager', 'icon-pager'].includes(shape);
const ROOMS: string[][] = [
  ['P101', 'Standard', 'Tầng 1', ''],
  ['P102', 'Deluxe', 'Tầng 1', ''],
  ['P201', 'Deluxe', 'Tầng 2', ''],
];
const pageSize = (size: number): AriaNode => ({
  role: 'generic',
  children: [
    { role: 'generic', text: 'Hiển thị', ref: 'z1' },
    { role: 'combobox', ref: 'z2', children: [{ role: 'generic', text: `${size} bản ghi`, ref: 'z3' }] },
  ],
});
/** KiotViet's header icons beside its menu, enabled. */
const headerIcons: AriaNode = {
  role: 'generic',
  children: [
    { role: 'link', name: 'Lễ tân', ref: 'k0' },
    ...['\ue94d', '\ue98d', '\ue9ed'].map((name, at) => ({ role: 'button', name, ref: `k${at + 1}` })),
  ],
};
/** KiotViet's pager on page `at` of two: its icon buttons are named by icon-font glyphs (private use characters). */
const iconPager = (at: 1 | 2): AriaNode => ({
  role: 'generic',
  children: [
    { role: 'button', name: '\ue919', ref: 'g1', ...(at === 1 ? { disabled: true } : {}) },
    { role: 'button', name: '\ue902', ref: 'g2', ...(at === 1 ? { disabled: true } : {}) },
    { role: 'textbox', text: String(at), ref: 'g0' },
    { role: 'button', name: '\ue903', ref: 'g3', ...(at === 2 ? { disabled: true } : {}) },
    { role: 'button', name: '\ue98a', ref: 'g4', ...(at === 2 ? { disabled: true } : {}) },
    { role: 'generic', text: `${at * 2 - 1} - ${Math.min(at * 2, 3)} trên tổng số 3 phòng`, ref: 'g5' },
  ],
});
/** A page's menu of `size` entries, above what it lists. */
const menu = (size: number): AriaNode[] =>
  Array.from({ length: size }, (_, index) => ({ role: 'heading', name: `Mục ${index}` }));
const roomsPage = (shape: Exclude<RoomsShape, PagedShape>, loaded: number, above = 0) =>
  page(
    'rooms',
    ...menu(above),
    { role: 'heading', name: 'Phòng' },
    grid(
      ROOM_HEADERS,
      (['scroll', 'load-more'].includes(shape) && loaded === 0) || shape === 'full-page' ? ROOMS.slice(0, 2) : ROOMS,
    ),
    ...(shape === 'page-size' ? [headerIcons, pageSize(15)] : shape === 'full-page' ? [pageSize(2)] : []),
    ...(shape === 'counted-after' ? [{ role: 'generic', text: `${ROOMS.length} phòng` }] : []),
    ...(shape === 'load-more' && loaded === 0 ? [{ role: 'button', name: 'Tải thêm', ref: 'l1' }] : []),
  );

/**
 * A PMS whose home leads to three screens: hotel details (a form), room types (one page, a stated count) and rooms
 * (by default two pages, no count: the next page is disabled on the last; else `rooms`). The model fakes answer by the
 * field each question names; `answers` overrides a field's answer by the description of the option to pick, or
 * NONE/UNCERTAIN; a count is picked by words of its text.
 */
async function fixture(
  answers: Partial<Record<RecipeField, string>> = {},
  options: {
    roomMap?: boolean;
    adultsOnly?: boolean;
    types?: RoomType[];
    recordSteps?: number;
    signedOut?: boolean;
    /** The address the PMS moved its start page to: asked for the old one, it lands there instead. */
    moved?: string;
    rooms?: RoomsShape;
    /** Entries of a menu the rooms page shows above its list. */
    menu?: number;
  } = {},
) {
  const shape = options.rooms ?? 'pager';
  const screens = {
    home: page(
      'home',
      { role: 'heading', name: 'Tổng quan' },
      { role: 'button', name: 'Thiết lập cơ sở', ref: 'h1' },
      { role: 'button', name: 'Hạng phòng', ref: 'h2' },
      { role: 'button', name: 'Danh sách phòng', ref: 'h3' },
      { role: 'button', name: 'Lễ tân', ref: 'h4' },
    ),
    // The reception room map as a KiotViet tab shows it (live run, 2026-11-03): each room's card names the room and
    // its type, under floor headings, and no table. It looks like the room list but cannot be read as one.
    map: page(
      'map',
      { role: 'heading', name: 'Tầng 1 (2)' },
      { role: 'heading', name: 'P101' },
      { role: 'heading', name: 'Standard' },
      { role: 'heading', name: 'P102' },
      { role: 'heading', name: 'Deluxe' },
      { role: 'button', name: 'Danh sách phòng', ref: 'm1' },
    ),
    hotel: page(
      'hotel',
      { role: 'heading', name: 'Thông tin cơ sở' },
      {
        role: 'generic',
        children: [
          { role: 'text', name: 'Địa chỉ' },
          { role: 'textbox', value: '12 Lê Lợi' },
        ],
      },
      {
        role: 'generic',
        children: [
          { role: 'text', name: 'Đơn vị tiền tệ' },
          { role: 'combobox', value: 'VND' },
        ],
      },
    ),
    types: typesPage(),
    first: paged(shape)
      ? page(
          'rooms',
          ...menu(options.menu ?? 0),
          { role: 'heading', name: 'Phòng' },
          grid(ROOM_HEADERS, ROOMS.slice(0, 2)),
          ...(shape === 'page-size-pager' ? [pageSize(2)] : []),
          shape === 'icon-pager' ? iconPager(1) : { role: 'button', name: 'Trang sau', ref: 'n1' },
        )
      : roomsPage(shape, 0, options.menu),
    second: page(
      'rooms',
      ...menu(options.menu ?? 0),
      { role: 'heading', name: 'Phòng' },
      grid(ROOM_HEADERS, ROOMS.slice(2)),
      ...(shape === 'page-size-pager' ? [pageSize(2)] : []),
      shape === 'icon-pager' ? iconPager(2) : { role: 'button', name: 'Trang sau', ref: 'n1', disabled: true },
    ),
  };
  type Screen = keyof typeof screens;
  const evidence = Object.fromEntries(
    await Promise.all(Object.entries(screens).map(async ([key, value]) => [key, await fingerprint(value)])),
  ) as Record<Screen, Awaited<ReturnType<typeof fingerprint>>>;
  const goals: Record<string, { screen: Screen; button: string }> = {
    HOTEL_INFO: { screen: 'hotel', button: 'Thiết lập cơ sở' },
    ROOM_TYPES: { screen: 'types', button: 'Hạng phòng' },
    ROOMS: { screen: 'first', button: 'Danh sách phòng' },
  };
  // What a sensible model picks for each field: the option that shows these words (a detail number: its label # nth).
  const picks: Record<RecipeField, string> = {
    HOTEL_ADDRESS: 'Địa chỉ',
    HOTEL_CURRENCY: 'Đơn vị tiền tệ',
    ROOM_TYPE_NAME: 'Tên hạng phòng',
    ROOM_TYPE_CODE: 'Mã hạng',
    ROOM_TYPE_STANDARD_ADULTS: 'Sức chứa tiêu chuẩn#1',
    ROOM_TYPE_MAX_ADULTS: 'Sức chứa tối đa#1',
    ROOM_TYPE_STANDARD_CHILDREN: 'Sức chứa tiêu chuẩn#2',
    ROOM_TYPE_MAX_CHILDREN: 'Sức chứa tối đa#2',
    ROOM_NAME: 'Tên phòng',
    ROOM_TYPE: 'Hạng phòng',
    ROOM_CODE: 'NONE',
    ROOM_FLOOR: 'Khu vực',
    ROOM_STATUS: 'NONE',
    LIST_TOTAL: 'trên tổng số [',
    NEXT_PAGE: 'Trang sau',
    PAGE_SIZE: 'bản ghi',
    ...answers,
  };
  let current: Screen = 'home';
  // How many times the rooms list was scrolled to its end.
  let loaded = 0;
  // The room type whose detail is open.
  let opened: number | undefined;
  let goal = '';
  const asked: Array<{ field?: RecipeField; choices: string[]; context: string }> = [];
  const tickets = new Map<string, string>();
  const backend: NavigationBackend = {
    graph: async () => ({ nodes: [], edges: [] }),
    describe: async (input) => ({
      screen: input.screen.id,
      route: input.screen.route,
      skeleton: input.screen.skeleton,
      description: 'screen',
      charged: true,
    }),
    decide: vi.fn(async (request: NavigationDecisionRequest) => {
      const target = goals[goal]!;
      let answer: string;
      // With `roomMap`, the model takes the room map for the room list, as it did live.
      const goalScreens = [evidence[target.screen].screen.id, ...(options.roomMap ? [evidence.map.screen.id] : [])];
      // ...and opens the room map from home first.
      const button = options.roomMap && current === 'home' && goal === 'ROOMS' ? 'Lễ tân' : target.button;
      if (request.kind === 'GOAL') answer = goalScreens.includes(request.source.screen.id) ? 'YES' : 'NO';
      // A screen without the section's button offers nothing to press.
      else if (request.kind === 'EXPLORE' || request.kind === 'RECOVER')
        answer = request.choices.find((choice) => choice.description.includes(`"${button}"`))?.id ?? 'NONE';
      else if (request.kind === 'GUARD') answer = 'YES';
      else if (request.kind === 'JUDGE') answer = 'VALID';
      else if (request.kind === 'FIELD') {
        asked.push({
          field: request.field,
          choices: request.choices.map((choice) => choice.description),
          context: request.context,
        });
        const [wanted, nth] = picks[request.field!].split('#');
        const shows = (choice: { description: string }) => {
          const option = JSON.parse(choice.description) as Record<string, unknown>;
          const counted = 'count' in option && typeof option.text === 'string' && option.text.includes(wanted!);
          return (counted || Object.values(option).includes(wanted)) && (!nth || option.nthNumber === Number(nth));
        };
        answer = ['NONE', 'UNCERTAIN'].includes(wanted!) ? wanted! : (request.choices.find(shows)?.id ?? 'NONE');
      } else throw new Error(`unexpected ${request.kind}`);
      const ticket = answer === 'YES' && request.kind === 'GUARD' ? 'T'.repeat(11) + crypto.randomUUID() : undefined;
      if (ticket) tickets.set(ticket, JSON.stringify(request.action));
      return {
        id: crypto.randomUUID(),
        requestId: request.requestId,
        source: request.source.state,
        kind: request.kind,
        answer,
        probability: 1,
        ticket,
        charged: true,
      };
    }),
    learn: vi.fn(async (input) => ({ source: input.source, target: input.target, action: input.action })),
    finish: async () => {},
  };
  const limits = {
    maxSteps: 15,
    maxModelCalls: 80,
    maxObservations: 80,
    maxDurationMs: 60_000,
    maxContextChars: 32_000,
    recordSteps: options.recordSteps ?? 3,
    maxRunSteps: 400,
  };
  const navigation = {
    start: vi.fn(async (_origin: string, text: string): Promise<NavigationRun> => {
      // Each learning run is for the section whose goal it states.
      goal = RECIPE_SECTIONS.find((plan) => plan.goal === text)!.name;
      return { id: `run-${goal}`, goal: text, expect: [], limits };
    }),
    forRun: () => backend,
  };
  const browser = {
    observe: vi.fn(async () =>
      current === 'types'
        ? typesPage(opened, options.adultsOnly, options.types)
        : current === 'first' && !paged(shape)
          ? roomsPage(shape, loaded, options.menu)
          : screens[current],
    ),
    settle: vi.fn(async () => {}),
    scroll: vi.fn(async () => {
      // A list that loads more by its button loads nothing by scrolling.
      if (current === 'first' && shape !== 'load-more') loaded++;
    }),
    // A signed-out PMS sends the home address to its login page instead.
    open: vi.fn(async (url: string) => {
      current = 'home';
      if (options.signedOut) return { kind: 'SIGN_IN' as const };
      if (options.moved && url !== options.moved) return { kind: 'MOVED' as const, url: options.moved };
      return { kind: 'SHOWN' as const };
    }),
    execute: vi.fn(async (action: BrowserRefAction, _observation: unknown, ticket: string) => {
      if (tickets.get(ticket) !== JSON.stringify(action)) throw new Error('UNAPPROVED');
      // A room type's row opens its detail, closing the one open; pressed again it closes it.
      if (current === 'types')
        opened = opened === Number(action.ref.slice(1)) ? undefined : Number(action.ref.slice(1));
      else if (current === 'home') current = action.ref === 'h4' ? 'map' : goals[goal]!.screen;
      else if (current === 'map') current = 'first';
      // "Tải thêm" adds the rest below what the page lists; a next page shows the second page.
      else if (current === 'first' && shape === 'load-more') loaded++;
      else if (current === 'first') current = 'second';
    }),
  };
  const draft = vi.fn(async (sections: RecipeSection[]): Promise<NavigationRecipe> => ({
    version: 1,
    status: 'DRAFT',
    hash: '0'.repeat(64),
    sections,
    screens: [],
    routes: [],
  }));
  const learn = (
    sections?: RecipeSectionName[],
    extra: {
      keep?: NavigationRecipe;
      progress?: (progress: RecipeProgress) => void;
      moved?: (home: string) => void;
    } = {},
  ) =>
    learnRecipe({
      origin: ORIGIN,
      home: `${ORIGIN}/app/#/home`,
      browser,
      navigation,
      draft,
      signal: new AbortController().signal,
      ...(sections ? { sections } : {}),
      ...extra,
    });
  return { learn, draft, asked, evidence, backend, browser, opened: () => opened };
}

describe('learning a reading recipe', () => {
  it('finds each field by a FIELD question, reads every section whole and drafts what it learned', async () => {
    const f = await fixture();
    const result = await f.learn();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings).toEqual([
      { section: 'HOTEL_INFO', records: [{ address: '12 Lê Lợi', currency: 'VND' }] },
      {
        section: 'ROOM_TYPES',
        records: [
          { name: 'Standard', code: 'STD', standardAdult: '2', standardChildren: '1', maxAdult: '3', maxChildren: '2' },
          { name: 'Deluxe', code: 'DLX', standardAdult: '2', standardChildren: '0', maxAdult: '4', maxChildren: '1' },
        ],
        proof: { kind: 'total', count: 2 },
      },
      {
        section: 'ROOMS',
        records: [
          { name: 'P101', type: 'Standard', floor: 'Tầng 1' },
          { name: 'P102', type: 'Deluxe', floor: 'Tầng 1' },
          { name: 'P201', type: 'Deluxe', floor: 'Tầng 2' },
        ],
        proof: { kind: 'end-of-list', pages: 2 },
      },
    ]);
    const [sections] = f.draft.mock.calls[0]!;
    expect(sections.map((section) => [section.name, section.entry, section.entryUrl, section.screen])).toEqual([
      ['HOTEL_INFO', f.evidence.home.screen.id, `${ORIGIN}/app/#/home`, f.evidence.hotel.screen.id],
      ['ROOM_TYPES', f.evidence.home.screen.id, `${ORIGIN}/app/#/home`, f.evidence.types.screen.id],
      ['ROOMS', f.evidence.home.screen.id, `${ORIGIN}/app/#/home`, f.evidence.first.screen.id],
    ]);
    expect(sections.map((section) => parseReadSpec(section.read))).toEqual([
      { form: { fields: { address: 'Địa chỉ', currency: 'Đơn vị tiền tệ' } } },
      {
        table: { columns: { name: 'Tên hạng phòng', code: 'Mã hạng' } },
        total: { before: 'trên tổng số' },
        detail: {
          open: 0,
          fields: {
            standardAdult: { label: 'Sức chứa tiêu chuẩn', at: 1 },
            standardChildren: { label: 'Sức chứa tiêu chuẩn', at: 2 },
            maxAdult: { label: 'Sức chứa tối đa', at: 1 },
            maxChildren: { label: 'Sức chứa tối đa', at: 2 },
          },
          zero: ['standardChildren', 'maxChildren'],
        },
      },
      { table: { columns: { name: 'Tên phòng', type: 'Hạng phòng', floor: 'Khu vực' } }, next: 0 },
    ]);
    // One learning run per section, each reported with how its reading was proven.
    expect(result.runs.map((run) => [run.section, run.outcome, run.proof?.kind])).toEqual([
      ['HOTEL_INFO', 'REACHED', undefined],
      ['ROOM_TYPES', 'REACHED', 'total'],
      ['ROOMS', 'REACHED', 'end-of-list'],
    ]);
    expect(result.runs.reduce((sum, run) => sum + run.modelCalls, 0)).toBe(result.modelCalls);
    // The rooms list proves its end by its next page: the section keeps that control; the counted list keeps none
    // but the click that opens a room type in its table, named by the row's structure alone.
    expect(sections.map((section) => section.actions.length)).toEqual([0, 1, 1]);
    expect(JSON.parse(sections[1]!.actions[0]!.locator).strategies).toEqual([['record', 'row', 'grid']]);
    // Each field is asked once, on the first page only; a page without controls is not asked for its next page, nor a
    // list that states no count (its rows' numbers are records' values) for its count.
    expect(f.asked.map((item) => item.field)).toEqual([
      'HOTEL_ADDRESS',
      'HOTEL_CURRENCY',
      'ROOM_TYPE_NAME',
      'ROOM_TYPE_CODE',
      'LIST_TOTAL',
      'ROOM_TYPE_STANDARD_ADULTS',
      'ROOM_TYPE_STANDARD_CHILDREN',
      'ROOM_TYPE_MAX_ADULTS',
      'ROOM_TYPE_MAX_CHILDREN',
      'ROOM_NAME',
      'ROOM_TYPE',
      'ROOM_CODE',
      'ROOM_FLOOR',
      'ROOM_STATUS',
      'NEXT_PAGE',
    ]);
    expect(f.asked[2]!.choices.map((choice) => JSON.parse(choice))).toEqual([
      { column: 'Mã hạng', values: ['STD', 'DLX'] },
      { column: 'Tên hạng phòng', values: ['Standard', 'Deluxe'] },
    ]);
    // A capacity is one number of a value beside its label in the first room type's detail; an input's placeholder
    // ("Chưa có") is not its value.
    expect(f.asked[5]!.choices.map((choice) => JSON.parse(choice))).toEqual([
      { label: 'Số lượng phòng', value: '4', number: '4', nthNumber: 1 },
      { label: 'Sức chứa tiêu chuẩn', value: '2 người lớn, 1 trẻ em', number: '2 người lớn', nthNumber: 1 },
      { label: 'Sức chứa tiêu chuẩn', value: '2 người lớn, 1 trẻ em', number: '1 trẻ em', nthNumber: 2 },
      { label: 'Sức chứa tối đa', value: '3 người lớn, 2 trẻ em', number: '3 người lớn', nthNumber: 1 },
      { label: 'Sức chứa tối đa', value: '3 người lớn, 2 trẻ em', number: '2 trẻ em', nthNumber: 2 },
    ]);
    // Opened room types stay on their list's screen, and each is closed again before the next.
    expect(f.opened()).toBeUndefined();
  });

  it('stops where a required field is unsure or missing, so a person can help, and leaves an unsure optional one unread', async () => {
    const unsure = await fixture({ ROOM_TYPE: 'UNCERTAIN' });
    expect(await unsure.learn()).toMatchObject({ ok: false, section: 'ROOMS', code: 'NAVIGATION_FIELD_UNCERTAIN' });
    // An optional field the model is unsure of is not read; the person sees what was read before confirming.
    const optional = await fixture({ ROOM_FLOOR: 'UNCERTAIN' });
    const read = await optional.learn();
    expect(read.ok && read.readings[2]!.records[0]).toEqual({ name: 'P101', type: 'Standard' });
    const missing = await fixture({ ROOM_NAME: 'NONE' });
    expect(await missing.learn()).toMatchObject({ ok: false, section: 'ROOMS', code: 'NAVIGATION_FIELD_MISSING' });
    // Two fields of one column: the optional one is not read.
    const shared = await fixture({ ROOM_FLOOR: 'Tên phòng' });
    const result = await shared.learn();
    expect(result.ok && result.readings[2]!.records[0]).toEqual({ name: 'P101', type: 'Standard' });
  });

  it('reads no children where the PMS shows only adults, and stops where it shows no adult count', async () => {
    // "2 người lớn": no children's number to learn, so the children are 0, as the person sees before confirming.
    const adults = await fixture({}, { adultsOnly: true });
    const result = await adults.learn();
    expect(result.ok && result.readings[1]!.records).toEqual([
      { name: 'Standard', code: 'STD', standardAdult: '2', standardChildren: '0', maxAdult: '3', maxChildren: '0' },
      { name: 'Deluxe', code: 'DLX', standardAdult: '2', standardChildren: '0', maxAdult: '4', maxChildren: '0' },
    ]);
    const missing = await fixture({ ROOM_TYPE_MAX_ADULTS: 'NONE' });
    expect(await missing.learn()).toMatchObject({ ok: false, section: 'ROOM_TYPES', code: 'NAVIGATION_FIELD_MISSING' });
  });

  it('reads a large catalog whole: each room type listed earns the run its steps, within the ceiling', async () => {
    const types = Array.from({ length: 40 }, (_, at) => ({
      ...ROOM_TYPES[at % 2]!,
      code: `T${at}`,
      name: `Type ${at}`,
    }));
    // Opening and closing 40 details alone is 80 steps: the fixed 15 cannot read them.
    const fixed = await fixture({}, { types, recordSteps: 0 });
    expect(await fixed.learn(['ROOM_TYPES'])).toMatchObject({
      ok: false,
      section: 'ROOM_TYPES',
      outcome: 'LIMIT',
      runs: [{ budget: { steps: 15, modelCalls: 80, observations: 80 } }],
    });
    const earned = await fixture({}, { types, recordSteps: 3 });
    const result = await earned.learn(['ROOM_TYPES']);
    expect(result.ok && result.readings[0]!.records.map((record) => record.name)).toEqual(
      types.map((type) => type.name),
    );
    expect(result.ok && result.readings[0]!.proof).toEqual({ kind: 'total', count: 40 });
    // The run reports what it could spend: 15 + 3 × 40 steps, the model calls and observations in proportion.
    const [run] = result.runs;
    expect(run!.budget).toEqual({ steps: 135, modelCalls: 720, observations: 720 });
    expect(run!.steps).toBeGreaterThan(80);
    expect(run!.steps).toBeLessThanOrEqual(135);
  });

  it('skips the hotel details when they cannot be learned, saying why, and learns the lists', async () => {
    const f = await fixture({ HOTEL_ADDRESS: 'NONE' });
    const result = await f.learn();
    expect(result).toMatchObject({
      ok: true,
      skipped: [{ section: 'HOTEL_INFO', outcome: 'EXHAUSTED', code: 'NAVIGATION_FIELD_MISSING' }],
      runs: [
        { section: 'HOTEL_INFO', outcome: 'EXHAUSTED', code: 'NAVIGATION_FIELD_MISSING' },
        { section: 'ROOM_TYPES', outcome: 'REACHED' },
        { section: 'ROOMS', outcome: 'REACHED' },
      ],
    });
    if (!result.ok) return;
    expect(result.readings.map((reading) => reading.section)).toEqual(['ROOM_TYPES', 'ROOMS']);
    expect(f.draft.mock.calls[0]![0].map((section) => section.name)).toEqual(['ROOM_TYPES', 'ROOMS']);
    // Asked for the hotel details alone, nothing is learned and nothing is drafted.
    const alone = await fixture({ HOTEL_ADDRESS: 'NONE' });
    expect(await alone.learn(['HOTEL_INFO'])).toMatchObject({
      ok: false,
      section: 'HOTEL_INFO',
      code: 'NAVIGATION_FIELD_MISSING',
    });
    expect(alone.draft).not.toHaveBeenCalled();
  });

  it('never takes a screen without the table it reads for the goal (regression: the room map read as the room list)', async () => {
    const f = await fixture({}, { roomMap: true });
    const result = await f.learn(['ROOMS']);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.readings[0]!.records.map((record) => record.name)).toEqual(['P101', 'P102', 'P201']);
    expect(result.recipe.sections[0]!.screen).toBe(f.evidence.first.screen.id);
    const decided = vi.mocked(f.backend.decide).mock.calls.map(([request]) => [request.kind, request.source.screen.id]);
    // The map is passed through on the way, but its goal check is never asked.
    expect(decided).toContainEqual(['EXPLORE', f.evidence.map.screen.id]);
    expect(decided).not.toContainEqual(['GOAL', f.evidence.map.screen.id]);
  });

  it('learns only the sections asked for, in recipe order', async () => {
    const f = await fixture();
    const result = await f.learn(['ROOMS', 'ROOM_TYPES']);
    expect(result.ok && result.readings.map((reading) => reading.section)).toEqual(['ROOM_TYPES', 'ROOMS']);
    expect(f.draft.mock.calls[0]![0].map((section) => section.name)).toEqual(['ROOM_TYPES', 'ROOMS']);
    await expect(f.learn([])).rejects.toThrow('NAVIGATION_INVALID_REQUEST');
  });

  it('learns again only what changed and drafts it with the rest of the active recipe as it was', async () => {
    const learned = await fixture();
    const first = await learned.learn();
    if (!first.ok) throw new Error('not learned');
    const active: NavigationRecipe = { ...first.recipe, status: 'ACTIVE', sections: learned.draft.mock.calls[0]![0] };
    const [hotel, types] = active.sections;

    const f = await fixture();
    const progress: RecipeProgress[] = [];
    const result = await f.learn(['ROOMS'], { keep: active, progress: (event) => progress.push(event) });
    expect(result.ok && result.readings.map((reading) => reading.section)).toEqual(['ROOMS']);
    const drafted = f.draft.mock.calls[0]![0];
    expect(drafted.map((section) => section.name)).toEqual(['HOTEL_INFO', 'ROOM_TYPES', 'ROOMS']);
    expect(drafted.slice(0, 2)).toEqual([hotel, types]);
    expect(progress.filter((event) => 'reading' in event).map((event) => event.section)).toEqual(['ROOMS']);
    expect(progress.filter((event) => 'navigation' in event).length).toBeGreaterThan(0);

    await expect(f.learn(['ROOMS'], { keep: { ...active, status: 'DRAFT' } })).rejects.toThrow(
      'NAVIGATION_RECIPE_CHANGED',
    );
  });

  it('stops signed out when the PMS sends its home to the login page, and drafts nothing', async () => {
    const f = await fixture({}, { signedOut: true });
    expect(await f.learn()).toMatchObject({
      ok: false,
      section: 'HOTEL_INFO',
      outcome: 'UNAVAILABLE',
      code: SIGNED_OUT,
      modelCalls: 0,
    });
    expect(f.draft).not.toHaveBeenCalled();
  });

  it('goes on from the page the PMS moved its start page to, and tells where', async () => {
    const start = `${ORIGIN}/app/#/dashboard`;
    const f = await fixture({}, { moved: start });
    const moved = vi.fn();
    expect(await f.learn(undefined, { moved })).toMatchObject({ ok: true });
    // The old start page is asked once; every later section opens the page it moved to.
    expect(f.browser.open.mock.calls.map(([url]) => url)).toEqual([`${ORIGIN}/app/#/home`, start, start]);
    expect(moved).toHaveBeenCalledTimes(1);
    expect(moved).toHaveBeenCalledWith(start);
  });

  it('does not learn a list it cannot prove whole', async () => {
    // No next page taken: nothing else shows the list's end, and scrolling to it loads nothing more.
    const f = await fixture({ NEXT_PAGE: 'NONE' });
    expect(await f.learn()).toMatchObject({
      ok: false,
      section: 'ROOMS',
      code: 'NAVIGATION_LIST_UNPROVEN',
      runs: [
        { section: 'HOTEL_INFO' },
        { section: 'ROOM_TYPES' },
        { section: 'ROOMS', code: 'NAVIGATION_LIST_UNPROVEN' },
      ],
    });
    expect(f.browser.scroll).toHaveBeenCalled();
  });

  it('learns how each shape of list shows its end, with no word of any PMS in code', async () => {
    const learned = async (rooms: RoomsShape, answers: Partial<Record<RecipeField, string>> = {}) => {
      const f = await fixture(answers, { rooms });
      const result = await f.learn(['ROOMS']);
      const [section] = f.draft.mock.calls[0]?.[0] ?? [];
      return {
        ok: result.ok,
        ...(result.ok ? {} : { code: result.code }),
        rooms: result.ok ? result.readings[0]!.records.map((record) => record.name) : [],
        proof: result.ok ? result.readings[0]!.proof : undefined,
        spec: section && parseReadSpec(section.read),
        asked: f.asked
          .map((item) => item.field)
          .filter((field) => field?.startsWith('LIST') || field?.endsWith('PAGE') || field === 'PAGE_SIZE'),
      };
    };
    const columns = { name: 'Tên phòng', type: 'Hạng phòng', floor: 'Khu vực' };
    const all = ['P101', 'P102', 'P201'];
    // One page with a page-size selector, fewer rooms than it shows (as KiotViet): no count, no next page. The whole
    // list shows, so no enabled control is its next page: the header's icon buttons are not offered (live, an icon was
    // taken for the room types' next page at 0.65).
    expect(await learned('page-size')).toEqual({
      ok: true,
      rooms: all,
      proof: { kind: 'page-size', size: 15 },
      spec: { table: { columns }, size: { after: 'bản ghi' } },
      asked: ['PAGE_SIZE'],
    });
    // A count stated after its number ("3 phòng"; "4 records").
    expect(await learned('counted-after', { LIST_TOTAL: '[3] phòng' })).toEqual({
      ok: true,
      rooms: all,
      proof: { kind: 'total', count: 3 },
      spec: { table: { columns }, total: { after: 'phòng' } },
      asked: ['LIST_TOTAL'],
    });
    // A pager walked to its disabled next page.
    expect(await learned('pager')).toMatchObject({ ok: true, rooms: all, proof: { kind: 'end-of-list', pages: 2 } });
    // No pager, no count: scrolled to its end until it stops growing.
    expect(await learned('scroll')).toEqual({
      ok: true,
      rooms: all,
      proof: { kind: 'scroll-end', loads: 1 },
      spec: { table: { columns }, scroll: true },
      asked: [],
    });
    // A page full to its page size that loads nothing more by scrolling: it may hold more, so it stays unproven.
    const unproven = { ok: false, code: 'NAVIGATION_LIST_UNPROVEN', rooms: [], proof: undefined, spec: undefined };
    expect(await learned('full-page')).toEqual({ ...unproven, asked: ['PAGE_SIZE'] });
    // Nothing shows the list's end: no pager is not one page.
    expect(await learned('bare')).toEqual({ ...unproven, asked: [] });
    // A button that adds the rest below what the list shows, until it is no longer shown: each room read once.
    expect(await learned('load-more', { NEXT_PAGE: 'Tải thêm' })).toEqual({
      ok: true,
      rooms: all,
      proof: { kind: 'end-of-list', pages: 2 },
      spec: { table: { columns }, next: 0 },
      asked: ['NEXT_PAGE'],
    });
    // A page-size selector full beside a pager: more may follow, so the next page is asked among enabled controls.
    expect(await learned('page-size-pager')).toEqual({
      ok: true,
      rooms: all,
      proof: { kind: 'end-of-list', pages: 2 },
      spec: { table: { columns }, next: 0 },
      asked: ['PAGE_SIZE', 'NEXT_PAGE'],
    });
  });

  it("offers an icon pager named by glyphs by its place and its siblings' words, and walks it", async () => {
    // Live (KiotViet rooms, 2026-11-04): offered as bare buttons, the model could not tell next from last (0.34).
    // Below a menu that alone fills the question's evidence, as the live page's menus and filters did.
    const f = await fixture({ NEXT_PAGE: '3/4' }, { rooms: 'icon-pager', menu: 600 });
    const result = await f.learn(['ROOMS']);
    expect(result).toMatchObject({ ok: true, readings: [{ proof: { kind: 'total', count: 3 } }] });
    if (!result.ok) return;
    expect(result.readings[0]!.records.map((record) => record.name)).toEqual(['P101', 'P102', 'P201']);
    const [asked] = f.asked.filter((item) => item.field === 'NEXT_PAGE');
    const pager = asked!.choices.map((choice) => JSON.parse(choice) as Record<string, unknown>).filter((c) => c.place);
    // Two of three rooms show: more follow, so only enabled controls are offered (not first and previous).
    expect(pager).toEqual([
      { role: 'button', place: '3/4', beside: '1 | 1 - 2 trên tổng số 3 phòng' },
      { role: 'button', place: '4/4', beside: '1 | 1 - 2 trên tổng số 3 phòng' },
    ]);
    // No glyph reaches the model.
    expect(asked!.choices.join('')).not.toMatch(/\p{Co}/u);
    // The evidence shows the pager where it is: each icon button at its place, beside the page number and count.
    for (const line of ['"ref":"g3"', '"place":"3/4"', '"place":"1/4"', 'trên tổng số 3 phòng'])
      expect(asked!.context).toContain(line);
    expect(asked!.context).toContain('Mục 0');
  });

  it("asks a list's page size with the line that shows it, below a long page", async () => {
    // Live shape (KiotViet): the selector sits below the list, after a menu that alone fills the question's evidence.
    const f = await fixture({}, { rooms: 'page-size', menu: 1500 });
    expect((await f.learn(['ROOMS'])).ok).toBe(true);
    const [asked] = f.asked.filter((item) => item.field === 'PAGE_SIZE');
    for (const ref of ['z1', 'z2', 'z3']) expect(asked!.context).toContain(`"${ref}"`);
    // The menu still takes the rest of the evidence.
    expect(asked!.context).toContain('Mục 0');
  });
});

describe('what a page offers to learn from', () => {
  it('lists table columns with samples, stated counts and form labels', () => {
    const observation = page(
      'x',
      // A row's number ("Deluxe 4" rooms) is a record's value, not the list's count.
      grid(['Tên', 'Tên', 'Hạng'], [['A', 'B', 'Deluxe 4']]),
      { role: 'generic', text: '1 - 15 trên tổng số 1.037 phòng' },
      {
        role: 'generic',
        children: [
          { role: 'text', name: 'Email' },
          { role: 'textbox', value: 'x@y.z' },
        ],
      },
    );
    // A header shown twice cannot be named by a spec.
    expect(tableColumns(observation)).toEqual([{ header: 'Hạng', samples: ['Deluxe 4'] }]);
    // Each number with the words it is read by, its own number bracketed: the model tells the last shown from the
    // count by the bracket. "1" has no words before it, and "1 -" reads back to no number.
    expect(countPhrases(observation, { selectors: false })).toEqual([
      { counted: { after: 'trên tổng số' }, text: '1 - [15] trên tổng số 1.037 phòng', count: 15, selector: false },
      { counted: { before: 'trên tổng số' }, text: '1 - 15 trên tổng số [1.037] phòng', count: 1037, selector: false },
    ]);
    // As `readForm` reads it: words followed by an input, the count text included.
    expect(formLabels(observation)).toEqual([
      { label: '1 - 15 trên tổng số 1.037 phòng', value: 'x@y.z' },
      { label: 'Email', value: 'x@y.z' },
    ]);
    expect(tableColumns(page('y', { role: 'heading', name: 'Trống' }))).toBeNull();
  });
});
