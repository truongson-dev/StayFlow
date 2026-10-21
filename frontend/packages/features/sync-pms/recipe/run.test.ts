import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '@repo/shared/api';
import type { AriaNode, BrowserObservation, BrowserRefAction } from '@repo/shared/platform';
import type {
  NavigationDecisionRequest,
  NavigationRecipe,
  NavigationRun,
  RecipeSection,
} from '@repo/entities/pms-automation';
import { fingerprint } from '../navigation/fingerprint';
import { screenLocators } from '../navigation/locator';
import { SCROLL, type NavigationBackend } from '../navigation/runner';
import {
  parseReadSpec,
  readByRecipe,
  sectionReader,
  SIGNED_OUT,
  type RecipeProgress,
  type RecipeReadSpec,
} from './run';
import { readCount } from './read';

const ORIGIN = 'https://pms.example';
const page = (route: string, ...tree: AriaNode[]): BrowserObservation => {
  const candidates = tree.flatMap((node) =>
    typeof node === 'object' && node.role === 'button' && typeof node.ref === 'string'
      ? [{ frameId: 0, ref: node.ref, role: 'button', name: node.name ?? '', ancestors: [] }]
      : [],
  );
  return {
    frames: [{ frameId: 0, url: `${ORIGIN}/app/#/${route}`, documentId: route, revision: 1, tree, candidates }],
  };
};
/** How a table page shows its next page: an enabled control, a disabled one, or none. */
type Next = 'enabled' | 'disabled' | 'absent';
const nextPage = (next: Next): AriaNode[] =>
  next === 'absent'
    ? []
    : [
        next === 'enabled'
          ? { role: 'button', name: 'Trang sau', ref: 'e2' }
          : { role: 'button', name: 'Trang sau', disabled: true },
      ];
const rooms = (from: number, names: string[], counted: boolean, next: Next) =>
  page(
    'rooms',
    { role: 'heading', name: 'Phòng' },
    {
      role: 'grid',
      children: [
        { role: 'row', children: [{ role: 'columnheader', name: 'Tên phòng' }] },
        ...names.map((name) => ({ role: 'row', children: [{ role: 'gridcell', name }] })),
      ],
    },
    ...(counted ? [{ role: 'generic', text: `${from} - ${from + names.length - 1} trên tổng số 3 phòng` }] : []),
    ...nextPage(next),
  );

/**
 * The server's side of a recipe run: every answer comes from the recipe, anything else is drift. `counted`: the table
 * shows its count; `last`: how its last page shows the next page; `scroll`: the table has no pager and shows its third
 * room once scrolled to its end.
 */
async function fixture({
  opening = 'home',
  paging = true,
  counted = true,
  last = 'enabled',
  signedOut = false,
  moved = false,
  scroll = false,
}: {
  opening?: 'home' | 'login';
  paging?: boolean;
  counted?: boolean;
  last?: Next;
  signedOut?: boolean;
  /** The PMS sends the entry address to another of its pages, not to its sign-in page. */
  moved?: boolean;
  scroll?: boolean;
} = {}) {
  const screens = {
    home: page('home', { role: 'heading', name: 'Tổng quan' }, { role: 'button', name: 'Phòng', ref: 'e1' }),
    first: rooms(1, ['P101', 'P102'], counted, scroll ? 'absent' : 'enabled'),
    second: scroll ? rooms(1, ['P101', 'P102', 'P201'], counted, 'absent') : rooms(3, ['P201'], counted, last),
    login: page('login', { role: 'heading', name: 'Đăng nhập' }),
  };
  type Screen = keyof typeof screens;
  const locator = (screen: Screen, ref: string) => {
    const candidates = screens[screen].frames[0]!.candidates;
    return screenLocators(candidates)(candidates.find((candidate) => candidate.ref === ref)!)!;
  };
  const evidence = Object.fromEntries(
    await Promise.all(Object.entries(screens).map(async ([key, value]) => [key, await fingerprint(value)])),
  ) as Record<Screen, Awaited<ReturnType<typeof fingerprint>>>;
  const menu = locator('home', 'e1');
  const next = scroll ? undefined : locator('first', 'e2');
  const node = (screen: Screen) => ({
    ...evidence[screen].screen,
    screen: evidence[screen].screen.id,
    description: screen,
  });
  const section: RecipeSection = {
    name: 'ROOMS',
    goal: 'Open the room list',
    expect: ['Tên phòng'],
    entry: evidence.home.screen.id,
    entryUrl: `${ORIGIN}/app/#/home`,
    screen: evidence.first.screen.id,
    read: JSON.stringify({
      table: { columns: { name: 'Tên phòng' } },
      ...(counted ? { total: { before: 'trên tổng số' } } : {}),
      ...(scroll ? { scroll: true } : { next: 0 }),
    }),
    actions: next ? [{ kind: 'CLICK', locator: next }] : [],
  };
  const recipe: NavigationRecipe = {
    version: 2,
    status: 'ACTIVE',
    hash: '0'.repeat(64),
    sections: [section],
    screens: [node('home'), node('first')],
    routes: [
      {
        source: evidence.home.screen.id,
        target: evidence.first.screen.id,
        action: { kind: 'CLICK', frameId: 0, ref: 'e1', locator: menu },
      },
    ],
  };
  const drift = () =>
    new ApiRequestError({
      kind: 'http',
      status: 409,
      code: 'NAVIGATION_RECIPE_DRIFT',
      message: 'drift',
      params: { reason: 'SCREEN_UNKNOWN' },
    });
  const known = new Set(recipe.screens.map((item) => item.screen));
  const approved = new Set([menu, ...(next ? [next] : [])]);
  let current: Screen = opening;
  const tickets = new Map<string, string>();
  const backend: NavigationBackend = {
    graph: async () => ({ nodes: recipe.screens, edges: recipe.routes }),
    describe: async (input) => {
      const found = recipe.screens.find((item) => item.screen === input.screen.id);
      if (!found) throw drift();
      return { ...found, charged: false };
    },
    decide: vi.fn(async (request: NavigationDecisionRequest) => {
      let answer: string;
      if (request.kind === 'GOAL') {
        if (!known.has(request.source.screen.id)) throw drift();
        answer = request.source.screen.id === section.screen ? 'YES' : 'NO';
      } else if (
        request.kind === 'FRONTIER' &&
        known.has(request.source.screen.id) &&
        request.choices.some((choice) => choice.id === section.screen)
      )
        answer = section.screen;
      else if (request.kind === 'GUARD' && approved.has(request.action?.locator ?? '')) answer = 'YES';
      else if (request.kind === 'JUDGE') answer = 'VALID';
      else throw drift();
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
        charged: false,
      };
    }),
    learn: vi.fn(async (input) => ({ source: input.source, target: input.target, action: input.action })),
    finish: async () => {},
  };
  const run: NavigationRun = {
    id: 'run',
    goal: section.goal,
    expect: section.expect,
    limits: {
      maxSteps: 15,
      maxModelCalls: 80,
      maxObservations: 80,
      maxDurationMs: 60_000,
      maxContextChars: 32_000,
      recordSteps: 3,
      maxRunSteps: 400,
    },
    recipe: recipe.version,
  };
  const navigation = { start: vi.fn(async () => run), forRun: () => backend };
  const browser = {
    observe: vi.fn(async () => screens[current]),
    settle: vi.fn(async () => {}),
    scroll: vi.fn(async () => {
      if (scroll && current === 'first') current = 'second';
    }),
    // A signed-out PMS sends the entry address to its login page instead.
    open: vi.fn(async () =>
      signedOut
        ? { kind: 'SIGN_IN' as const }
        : moved
          ? { kind: 'MOVED' as const, url: `${ORIGIN}/app/#/dashboard` }
          : { kind: 'SHOWN' as const },
    ),
    execute: vi.fn(async (action: BrowserRefAction, _observation: unknown, ticket: string) => {
      if (tickets.get(ticket) !== JSON.stringify(action)) throw new Error('UNAPPROVED');
      if (current === 'home') current = 'first';
      else if (current === 'first' && paging) current = 'second';
      else if (current === 'second') current = 'first';
    }),
  };
  const read = (progress?: (progress: RecipeProgress) => void) =>
    readByRecipe({ origin: ORIGIN, recipe, browser, navigation, signal: new AbortController().signal, progress });
  return { recipe, section, browser, navigation, backend, read };
}

describe('reading by recipe', () => {
  it('opens the entry address, follows the recipe without a model and reads every page of the table', async () => {
    const f = await fixture();
    const result = await f.read();
    expect(result).toEqual({
      ok: true,
      readings: [
        {
          section: 'ROOMS',
          records: [{ name: 'P101' }, { name: 'P102' }, { name: 'P201' }],
          proof: { kind: 'total', count: 3 },
        },
      ],
      modelCalls: 0,
      runs: [
        {
          section: 'ROOMS',
          outcome: 'REACHED',
          steps: expect.any(Number),
          modelCalls: 0,
          // 15 steps plus 3 for each of the 3 rooms listed; the model calls and observations in proportion.
          budget: { steps: 24, modelCalls: 128, observations: 128 },
          cache: { screens: expect.any(Object), actions: expect.any(Object) },
          proof: { kind: 'total', count: 3 },
        },
      ],
    });
    expect(f.browser.open).toHaveBeenCalledWith(f.section.entryUrl, expect.any(AbortSignal));
    expect(f.navigation.start).toHaveBeenCalledWith(
      ORIGIN,
      f.section.goal,
      f.section.expect,
      expect.any(AbortSignal),
      f.recipe.version,
    );
    // Menu, then the next page: both approved by the recipe. The graph learns from exploration only.
    expect(f.browser.execute).toHaveBeenCalledTimes(2);
    expect(f.backend.learn).not.toHaveBeenCalled();
  });
  it('reads a table without a shown count to its last page, where the next page is disabled or not shown', async () => {
    for (const last of ['disabled', 'absent'] as const) {
      const result = await (await fixture({ counted: false, last })).read();
      expect(result).toEqual({
        ok: true,
        readings: [
          {
            section: 'ROOMS',
            records: [{ name: 'P101' }, { name: 'P102' }, { name: 'P201' }],
            proof: { kind: 'end-of-list', pages: 2 },
          },
        ],
        modelCalls: 0,
        runs: [
          expect.objectContaining({ section: 'ROOMS', outcome: 'REACHED', proof: { kind: 'end-of-list', pages: 2 } }),
        ],
      });
    }
  });
  it('scrolls a list without a pager to its end, a step each, with no model', async () => {
    const f = await fixture({ counted: false, scroll: true });
    expect(await f.read()).toMatchObject({
      ok: true,
      readings: [
        {
          section: 'ROOMS',
          records: [{ name: 'P101' }, { name: 'P102' }, { name: 'P201' }],
          proof: { kind: 'scroll-end', loads: 1 },
        },
      ],
      modelCalls: 0,
    });
    // Once to load the third room, then twice more that load nothing: the list has stopped growing.
    expect(f.browser.scroll).toHaveBeenCalledTimes(3);
    expect(f.browser.execute).toHaveBeenCalledTimes(1);
    // With a count, scrolling stops as soon as every record is listed.
    const counted = await fixture({ scroll: true });
    expect(await counted.read()).toMatchObject({ ok: true, readings: [{ proof: { kind: 'total', count: 3 } }] });
    expect(counted.browser.scroll).toHaveBeenCalledTimes(1);
  });
  it('is no reading when the list contradicts itself', async () => {
    // Without a count, a page already read (the next page leads back) is not more of the list.
    expect(await (await fixture({ counted: false })).read()).toMatchObject({
      ok: false,
      code: 'NAVIGATION_READ_INCOMPLETE',
    });
    // With a count, a last page short of it is incomplete whatever the next page shows.
    expect(await (await fixture({ last: 'disabled' })).read()).toMatchObject({ ok: true });
    const short = await fixture({ last: 'disabled', paging: false });
    expect(await short.read()).toMatchObject({ ok: false, code: 'NAVIGATION_READ_INCOMPLETE' });
  });
  it('stops at drift: a page the recipe does not know is not explored', async () => {
    const f = await fixture({ opening: 'login' });
    const result = await f.read();
    expect(result).toMatchObject({
      ok: false,
      section: 'ROOMS',
      code: 'NAVIGATION_RECIPE_DRIFT',
      reason: 'SCREEN_UNKNOWN',
      modelCalls: 0,
      // The run report keeps the drift's rule, so the drift rate can be measured.
      runs: [expect.objectContaining({ section: 'ROOMS', code: 'NAVIGATION_RECIPE_DRIFT', reason: 'SCREEN_UNKNOWN' })],
    });
    expect(f.browser.execute).not.toHaveBeenCalled();
  });
  it('stops as drift, not signed out, when the PMS sends the entry address to another of its pages', async () => {
    const f = await fixture({ moved: true });
    expect(await f.read()).toMatchObject({
      ok: false,
      section: 'ROOMS',
      outcome: 'UNAVAILABLE',
      code: 'NAVIGATION_RECIPE_DRIFT',
      modelCalls: 0,
    });
    expect(f.browser.observe).not.toHaveBeenCalled();
  });
  it('stops signed out when the PMS sends the entry address to its sign-in page, and reports its progress', async () => {
    const out = await fixture({ signedOut: true });
    expect(await out.read()).toMatchObject({
      ok: false,
      section: 'ROOMS',
      outcome: 'UNAVAILABLE',
      code: SIGNED_OUT,
      modelCalls: 0,
    });
    expect(out.browser.observe).not.toHaveBeenCalled();

    const f = await fixture();
    const progress: RecipeProgress[] = [];
    const result = await f.read((event) => progress.push(event));
    expect(progress.length).toBeGreaterThan(1);
    expect(progress.every((event) => event.section === 'ROOMS')).toBe(true);
    // The section's reading is reported once it is read whole, and it is the reading returned.
    expect(progress.filter((event) => 'reading' in event)).toEqual([
      { section: 'ROOMS', reading: result.ok && result.readings[0] },
    ]);
    expect(progress.at(-1)).toHaveProperty('reading');
  });
  it('is no reading when a table cannot be read through to its count', async () => {
    const f = await fixture({ paging: false });
    const result = await f.read();
    expect(result).toMatchObject({ ok: false, section: 'ROOMS', code: 'NAVIGATION_READ_INCOMPLETE' });
  });
  it('refuses a recipe that is not active or a read it cannot parse', async () => {
    const f = await fixture();
    await expect(
      readByRecipe({
        origin: ORIGIN,
        recipe: { ...f.recipe, status: 'DRAFT' },
        browser: f.browser,
        navigation: f.navigation,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow('NAVIGATION_RECIPE_CHANGED');
    // A table with neither a shown count nor a next page cannot prove it was read whole.
    expect(() => parseReadSpec(JSON.stringify({ table: { columns: { name: 'Tên phòng' } } }))).toThrow(
      'NAVIGATION_RECIPE_UNREADABLE',
    );
    expect(parseReadSpec(JSON.stringify({ table: { columns: { name: 'Tên phòng' } }, next: 0 }))).toEqual({
      table: { columns: { name: 'Tên phòng' } },
      next: 0,
    });
    expect(() => parseReadSpec('{')).toThrow('NAVIGATION_RECIPE_UNREADABLE');
    // A page size proves one page alone, and a scrolled list has no next page; a count is read by words, never none.
    const table = { table: { columns: { name: 'Tên phòng' } } };
    for (const forged of [
      { ...table, size: { after: 'bản ghi' }, next: 0 },
      { ...table, size: { after: 'bản ghi' }, total: { before: 'of' } },
      { ...table, size: { after: 'bản ghi' }, scroll: true },
      { ...table, scroll: true, next: 0 },
      { ...table, total: { before: '' } },
      { ...table, total: 'trên tổng số' },
    ])
      expect(() => parseReadSpec(JSON.stringify(forged))).toThrow('NAVIGATION_RECIPE_UNREADABLE');
    // A record's detail is opened by its own action, not the next page, and names which number each field is.
    const detail = { open: 1, fields: { maxAdult: { label: 'Sức chứa tối đa', at: 1 } } };
    const counted = { table: { columns: { name: 'Tên hạng phòng' } }, total: { before: 'trên tổng số' }, next: 0 };
    expect(parseReadSpec(JSON.stringify({ ...counted, detail }))).toEqual({ ...counted, detail });
    for (const forged of [
      { ...detail, open: 0 },
      { ...detail, fields: {} },
      { ...detail, fields: { maxAdult: { label: 'Sức chứa tối đa', at: 0 } } },
    ])
      expect(() => parseReadSpec(JSON.stringify({ ...counted, detail: forged }))).toThrow(
        'NAVIGATION_RECIPE_UNREADABLE',
      );
    expect(parseReadSpec(JSON.stringify({ form: { fields: { address: 'Địa chỉ' } } }))).toEqual({
      form: { fields: { address: 'Địa chỉ' } },
    });
  });
  it('reads a number a page states by the words before or after it', () => {
    const counted = (text: string, by: Parameters<typeof readCount>[1]) =>
      readCount(page('x', { role: 'generic', text }), by, { selectors: false });
    expect(counted('1 - 15 trên tổng số 1.234 phòng', { before: 'Trên tổng số' })).toBe(1234);
    expect(counted('1 - 15 trên tổng số 37', { before: 'Trên tổng số' })).toBe(37);
    expect(counted('trên tổng số 37,5', { before: 'Trên tổng số' })).toBeNull();
    expect(counted('Tổng số phòng', { before: 'Trên tổng số' })).toBeNull();
    expect(counted('1–4 of 4', { before: 'of' })).toBe(4);
    expect(counted('4 records', { after: 'records' })).toBe(4);
    // Whole words only: "of" is not read inside "offset".
    expect(counted('offset 9', { before: 'of' })).toBeNull();
    // A value a person picks (a page-size selector) is read only when asked for.
    const picker = page('y', { role: 'combobox', children: [{ role: 'generic', text: '10 bản ghi' }] });
    expect(readCount(picker, { after: 'bản ghi' }, { selectors: false })).toBeNull();
    expect(readCount(picker, { after: 'bản ghi' }, { selectors: true })).toBe(10);
  });
});

describe("reading each record's detail", () => {
  const OPEN = {
    kind: 'CLICK' as const,
    locator: '{"role":"row","strategies":[["record","row","grid"]],"version":"target-v2"}',
  };
  const NEXT = {
    kind: 'CLICK' as const,
    locator: screenLocators([{ frameId: 0, ref: 'e2', role: 'button', name: 'Trang sau', ancestors: [] }])({
      frameId: 0,
      ref: 'e2',
      role: 'button',
      name: 'Trang sau',
      ancestors: [],
    }),
  };
  const spec = parseReadSpec(
    JSON.stringify({
      table: { columns: { name: 'Tên hạng phòng' } },
      next: 0,
      detail: {
        open: 1,
        fields: {
          standardAdult: { label: 'Sức chứa tiêu chuẩn', at: 1 },
          standardChildren: { label: 'Sức chứa tiêu chuẩn', at: 2 },
        },
      },
    }),
  );
  const capacity = {
    Standard: '2 người lớn, 1 trẻ em',
    Deluxe: '3 người lớn, 0 trẻ em',
    Suite: '4 người lớn, 2 trẻ em',
  };
  type Name = keyof typeof capacity;
  /** A page of room types, with the detail of `open` (or of every type in `alsoOpen`) shown right after its row. */
  const types = (names: Name[], next: Next, open?: Name, alsoOpen: Name[] = []) =>
    page(
      'types',
      {
        role: 'grid',
        children: [
          { role: 'row', children: [{ role: 'columnheader', name: 'Tên hạng phòng' }] },
          ...names.flatMap((name) => [
            { role: 'row', ref: `r-${name}`, name, children: [{ role: 'gridcell', name }] },
            ...(open === name || alsoOpen.includes(name)
              ? [
                  {
                    role: 'row',
                    children: [
                      { role: 'gridcell', name: '' },
                      {
                        role: 'gridcell',
                        children: [
                          { role: 'generic', text: 'Sức chứa tiêu chuẩn' },
                          { role: 'textbox', name: 'Chưa có', text: capacity[name] },
                        ],
                      },
                    ],
                  },
                ]
              : []),
          ]),
        ],
      },
      ...nextPage(next),
    );
  /** The page as a reader is handed it: its rows are candidates a person can press. */
  const handed = async (observation: BrowserObservation) => {
    const frame = observation.frames[0]!;
    const rows = JSON.stringify(frame.tree).match(/"ref":"r-\w+"/g) ?? [];
    frame.candidates.push(
      ...rows.map((match) => ({
        frameId: 0,
        ref: match.slice(7, -1),
        role: 'row',
        name: match.slice(9, -1),
        ancestors: [{ role: 'grid', name: '' }],
      })),
    );
    return { observation, evidence: await fingerprint(observation) };
  };

  it('opens each record in its table, reads its detail, closes it and only then turns the page', async () => {
    const reader = sectionReader([NEXT, OPEN], spec);
    const steps: Array<string | undefined> = [];
    const step = async (observation: BrowserObservation) => {
      const action = await reader.read(await handed(observation));
      if (action === SCROLL) throw new Error('A paged list is not scrolled');
      steps.push(action && `${action.locator === OPEN.locator ? 'toggle' : 'next'}:${action.ref}`);
      return action;
    };
    await step(types(['Standard', 'Deluxe'], 'enabled'));
    await step(types(['Standard', 'Deluxe'], 'enabled', 'Standard'));
    await step(types(['Standard', 'Deluxe'], 'enabled'));
    await step(types(['Standard', 'Deluxe'], 'enabled', 'Deluxe'));
    await step(types(['Standard', 'Deluxe'], 'enabled'));
    await step(types(['Suite'], 'disabled'));
    await step(types(['Suite'], 'disabled', 'Suite'));
    await step(types(['Suite'], 'disabled'));
    expect(steps).toEqual([
      'toggle:r-Standard',
      'toggle:r-Standard',
      'toggle:r-Deluxe',
      'toggle:r-Deluxe',
      'next:e2',
      'toggle:r-Suite',
      'toggle:r-Suite',
      undefined,
    ]);
    expect(reader.records()).toEqual([
      { name: 'Standard', standardAdult: '2', standardChildren: '1' },
      { name: 'Deluxe', standardAdult: '3', standardChildren: '0' },
      { name: 'Suite', standardAdult: '4', standardChildren: '2' },
    ]);
    expect(reader.proof()).toEqual({ kind: 'end-of-list', pages: 2 });
  });

  it('reads no detail it cannot tie to its record, and no list that changes while its records are opened', async () => {
    const opened = async (...pages: BrowserObservation[]) => {
      const reader = sectionReader([NEXT, OPEN], spec);
      for (const observation of pages) await reader.read(await handed(observation));
    };
    const names: Name[] = ['Standard', 'Deluxe'];
    // The detail does not open, opens under another record, or shows beside another one.
    await expect(opened(types(names, 'enabled'), types(names, 'enabled'))).rejects.toThrow('NAVIGATION_READ_FAILED');
    await expect(opened(types(names, 'enabled'), types(names, 'enabled', 'Deluxe'))).rejects.toThrow(
      'NAVIGATION_READ_FAILED',
    );
    await expect(opened(types(names, 'enabled'), types(names, 'enabled', 'Standard', ['Deluxe']))).rejects.toThrow(
      'NAVIGATION_READ_FAILED',
    );
    // A page that arrives with a detail already open cannot tell whose detail it shows.
    await expect(opened(types(names, 'enabled', 'Deluxe'))).rejects.toThrow('NAVIGATION_READ_FAILED');
    // The list changes under the reader, or the detail does not close.
    await expect(opened(types(names, 'enabled'), types(['Standard'], 'enabled', 'Standard'))).rejects.toThrow(
      'NAVIGATION_READ_INCOMPLETE',
    );
    await expect(
      opened(types(names, 'enabled'), types(names, 'enabled', 'Standard'), types(names, 'enabled', 'Standard')),
    ).rejects.toThrow('NAVIGATION_READ_INCOMPLETE');
  });
});

describe('proving a list read whole on every run', () => {
  const COLUMNS = { name: 'Tên phòng' };
  const listing = (names: string[], ...rest: AriaNode[]) =>
    page(
      'rooms',
      {
        role: 'grid',
        children: [
          { role: 'row', children: [{ role: 'columnheader', name: 'Tên phòng' }] },
          ...names.map((name) => ({ role: 'row', children: [{ role: 'gridcell', name }] })),
        ],
      },
      ...rest,
    );
  const pageSize = (size: number): AriaNode => ({
    role: 'generic',
    children: [
      { role: 'generic', text: 'Hiển thị' },
      { role: 'combobox', children: [{ role: 'generic', text: `${size} bản ghi` }] },
    ],
  });
  const named = (count: number) => Array.from({ length: count }, (_, at) => `P${at + 1}`);
  /** Hands each screen to one reader in turn, and returns its steps. */
  const readAll = async (spec: RecipeReadSpec, ...screens: BrowserObservation[]) => {
    const reader = sectionReader([], spec);
    const steps: unknown[] = [];
    for (const observation of screens)
      steps.push(await reader.read({ observation, evidence: await fingerprint(observation) }));
    return { steps, records: reader.records()?.length, proof: reader.proof() };
  };

  it('page size: one page with fewer records than it shows', async () => {
    const spec = parseReadSpec(JSON.stringify({ table: { columns: COLUMNS }, size: { after: 'bản ghi' } }));
    expect(await readAll(spec, listing(named(4), pageSize(10)))).toEqual({
      steps: [undefined],
      records: 4,
      proof: { kind: 'page-size', size: 10 },
    });
    // Full to its size it may hold more; a page that no longer shows its size is not read by this recipe.
    await expect(readAll(spec, listing(named(10), pageSize(10)))).rejects.toThrow('NAVIGATION_READ_INCOMPLETE');
    await expect(readAll(spec, listing(named(4)))).rejects.toThrow('NAVIGATION_READ_FAILED');
  });

  it('scroll: to the end, until two scrolls in a row load nothing more', async () => {
    const spec = parseReadSpec(JSON.stringify({ table: { columns: COLUMNS }, scroll: true }));
    expect(
      await readAll(
        spec,
        listing(named(2)),
        listing(named(4)),
        listing(named(5)),
        listing(named(5)),
        listing(named(5)),
      ),
    ).toEqual({
      steps: [SCROLL, SCROLL, SCROLL, SCROLL, undefined],
      records: 5,
      proof: { kind: 'scroll-end', loads: 2 },
    });
    // A scrolled list that drops or reorders what it listed (a virtualized list) cannot prove it read every record.
    await expect(readAll(spec, listing(['P1', 'P2']), listing(['P2', 'P3']))).rejects.toThrow(
      'NAVIGATION_READ_INCOMPLETE',
    );
    // A list that keeps growing is read within a bound.
    await expect(readAll(spec, ...Array.from({ length: 120 }, (_, at) => listing(named(at + 1))))).rejects.toThrow(
      'NAVIGATION_READ_INCOMPLETE',
    );
  });

  it('scroll to a stated count: stopping short of it is no reading', async () => {
    const spec = parseReadSpec(
      JSON.stringify({ table: { columns: COLUMNS }, total: { after: 'phòng' }, scroll: true }),
    );
    const counted = (names: string[]) => listing(names, { role: 'generic', text: '3 phòng' });
    expect(await readAll(spec, counted(named(2)), counted(named(3)))).toEqual({
      steps: [SCROLL, undefined],
      records: 3,
      proof: { kind: 'total', count: 3 },
    });
    await expect(readAll(spec, counted(named(2)), counted(named(2)), counted(named(2)))).rejects.toThrow(
      'NAVIGATION_READ_INCOMPLETE',
    );
  });
});
