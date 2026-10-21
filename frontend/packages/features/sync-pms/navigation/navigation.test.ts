import { describe, expect, it, vi } from 'vitest';
import type { AriaNode, BrowserCandidate, BrowserObservation, BrowserRefAction } from '@repo/shared/platform';
import type {
  NavigationDecisionRequest,
  NavigationEvidence,
  NavigationGraph,
  NavigationOutcome,
  NavigationRun,
} from '@repo/entities/pms-automation';
import { fingerprint } from './fingerprint';
import { NavigationMemory } from './memory';
import { navigatePms, navigationPromptChars, NOT_GOAL, runBudget, weighsGoal, type NavigationBackend } from './runner';
import { screenChange, screenEvidence } from './evidence';
import { controlState, learnableAction, resolveCachedAction, screenLocators } from './locator';
import { locateScreen, screenRoute, screenText } from './screen';
import { maskModelInput, maskModelJson, maskModelText, modelPrivacy } from './privacy';

function observation(name: string, ref = 'e1'): BrowserObservation {
  return {
    frames: [
      {
        frameId: 0,
        url: 'https://pms.example/app/#/screen',
        documentId: 'doc',
        revision: 1,
        tree: [
          { role: 'heading', name },
          { role: 'button', name: 'Open next screen', ref },
        ],
        candidates: [{ frameId: 0, ref, role: 'button', name: 'Open next screen', ancestors: [], selector: ['#next'] }],
      },
    ],
  };
}
/** The descriptor learned for the first candidate of a one-frame observation. */
const learned = (value: BrowserObservation, index = 0) =>
  screenLocators(value.frames[0]!.candidates)(value.frames[0]!.candidates[index]!);
const node = (screen: string, description = screen) => ({ screen, route: '/app/#/screen', skeleton: [], description });
const action: BrowserRefAction = { kind: 'CLICK', frameId: 0, ref: 'e1', locator: learned(observation('A')) };
const run: NavigationRun = {
  id: 'run',
  goal: 'E',
  expect: [],
  limits: {
    maxSteps: 15,
    maxModelCalls: 80,
    maxObservations: 80,
    maxDurationMs: 60_000,
    maxContextChars: 32_000,
    recordSteps: 0,
    maxRunSteps: 15,
  },
};
async function fixture(graph: NavigationGraph = { nodes: [], edges: [] }, cacheable = true) {
  const screens = { A: observation('A'), B: observation('B'), E: observation('E'), WRONG: observation('Error dialog') };
  // Two indistinguishable controls: no strategy names exactly one, so nothing is learnable.
  if (!cacheable)
    for (const screen of Object.values(screens)) {
      const frame = screen.frames[0]!;
      frame.candidates = [
        { ...frame.candidates[0]!, selector: null },
        { ...frame.candidates[0]!, ref: 'e2', selector: null },
      ];
      frame.tree.push({ role: 'button', name: 'Open next screen', ref: 'e2' });
    }
  const evidence = Object.fromEntries(
    await Promise.all(Object.entries(screens).map(async ([key, value]) => [key, await fingerprint(value)])),
  );
  let current = 'A';
  const requests: NavigationDecisionRequest[] = [];
  const events: string[] = [];
  // Server approvals: GUARD YES issues a ticket for that action; JUDGE and execution need it.
  const tickets = new Map<string, string>();
  const controller = new AbortController();
  const backend: NavigationBackend = {
    graph: vi.fn(async () => graph),
    describe: vi.fn(async (input) => ({
      screen: input.screen.id,
      route: input.screen.route,
      skeleton: input.screen.skeleton,
      description: Object.keys(evidence).find((key) => evidence[key]!.state === input.state) ?? 'Observed screen',
      charged: true,
    })),
    decide: vi.fn(async (request: NavigationDecisionRequest) => {
      events.push(request.kind);
      requests.push(request);
      let answer = 'UNCERTAIN';
      if (request.kind === 'GOAL') answer = request.source.state === evidence.E!.state ? 'YES' : 'NO';
      if (request.kind === 'GUARD') answer = 'YES';
      if (request.kind === 'JUDGE') {
        if (tickets.get(request.ticket ?? '') !== JSON.stringify(request.action)) throw new Error('UNAPPROVED');
        answer = 'VALID';
      }
      if (request.kind === 'EXPLORE' || request.kind === 'RECOVER') answer = request.choices[0]?.id ?? 'NONE';
      if (request.kind === 'FRONTIER')
        answer = request.choices.find((choice) => choice.id !== request.source.screen.id)?.id ?? 'NONE';
      const ticket = request.kind === 'GUARD' && answer === 'YES' ? 'T'.repeat(11) + crypto.randomUUID() : undefined;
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
    learn: vi.fn(async (input) => {
      events.push('LEARN');
      return { source: input.source, target: input.target, action: input.action };
    }),
    finish: vi.fn(async (outcome: NavigationOutcome) => {
      events.push(outcome);
    }),
  };
  const browser = {
    observe: vi.fn(async () => screens[current as keyof typeof screens]),
    execute: vi.fn(async (_action: BrowserRefAction, _observation: unknown, ticket: string) => {
      if (tickets.get(ticket) !== JSON.stringify(_action)) throw new Error('UNAPPROVED');
      events.push('CLICK');
      expect(_action.kind).toBe('CLICK');
      current = current === 'A' ? 'B' : 'E';
    }),
    settle: vi.fn(async () => {}),
    open: vi.fn(async () => ({ kind: 'SHOWN' as const })),
    scroll: vi.fn(async () => {}),
  };
  return {
    screens,
    evidence,
    backend,
    browser,
    requests,
    events,
    controller,
    setScreen: (value: string) => {
      current = value;
    },
    execute: () => navigatePms({ run, backend, browser, signal: controller.signal }),
  };
}

describe('PMS fingerprint and context', () => {
  it('prioritizes newly revealed controls in post-action evidence before unchanged headings', async () => {
    const before = observation('Customers');
    before.frames[0]!.tree.push(
      ...Array.from({ length: 100 }, (_, index) => ({ role: 'heading', name: `Unchanged metric ${index}` })),
    );
    const after = structuredClone(before);
    after.frames[0]!.tree.push(
      { role: 'tab', name: 'Booking history', ref: 'e900' },
      { role: 'tab', name: 'Guest overview', ref: 'e901', selected: true },
    );
    const view = screenEvidence(await fingerprint(after), 1000, undefined, undefined, await fingerprint(before));
    expect(view.rows.some(({ row }) => row.ref === 'e900')).toBe(true);
    expect(view.rows.some(({ row }) => row.ref === 'e901')).toBe(true);
    expect(view.omitted).toBeGreaterThan(0);
  });

  it('keeps refs in the snapshot but excludes handles from semantic state', async () => {
    const first = observation('Guests guest@example.test 123', 'e8');
    const same = structuredClone(first);
    same.frames[0]!.revision = 20;
    same.frames[0]!.documentId = 'another';
    const rules = [{ pattern: '\\b123\\b', replacement: '[number]' }];
    const a = await fingerprint(first, rules),
      b = await fingerprint(same, rules);
    expect(a.state).toBe(b.state);
    expect(a.canonical).not.toContain('guest@example.test');
    expect(a.canonical).not.toContain('e8');
    expect(a.snapshot).toContain('e8');
    expect((await fingerprint(observation('Guests guest@example.test 123', 'e9'), rules)).state).toBe(a.state);
    first.frames[0]!.tree = [{ role: 'button', name: 'Open next screen', ref: 'e8', disabled: true }];
    expect((await fingerprint(first)).state).not.toBe(a.state);
  });
  it('uses only directed edges and rejects a failed cached action for this run', () => {
    const memory = new NavigationMemory({ nodes: [], edges: [{ source: 'A', target: 'B', action }] }, 10);
    expect(memory.paths('B').has('A')).toBe(false);
    expect(memory.paths('A').get('B')).toHaveLength(1);
    memory.record({ source: 'A', action, outcome: 'FAILED' });
    expect(memory.paths('A').has('B')).toBe(false);
  });
  it('prioritizes the action neighborhood over unrelated dashboard headings', async () => {
    const raw = observation('Dashboard');
    raw.frames[0]!.tree = [
      { role: 'link', name: 'Overview', ref: 'e1' },
      { role: 'generic', text: 'Customers', ref: 'e2', cursor: 'pointer' },
      { role: 'link', name: 'Cashbook', ref: 'e3' },
      ...Array.from({ length: 100 }, (_, index) => ({ role: 'heading', name: `Metric ${index}` })),
    ];
    const focused = screenEvidence(await fingerprint(raw), 1000, { frameId: 0, ref: 'e2' });
    expect(focused.rows.some(({ row }) => row.ref === 'e2')).toBe(true);
    expect(focused.rows.some(({ row }) => row.name === 'Cashbook')).toBe(true);
    expect(focused.omitted).toBeGreaterThan(0);
  });
  it("keeps a FIELD option's own line and its neighbours within half the budget, whatever the page shows first", async () => {
    // Live shape (KiotViet): the page-size selector sits below the table, after a menu and headings that fill the
    // budget; without its line the model cannot tell "10 bản ghi" is a page size.
    const raw = observation('Rooms');
    raw.frames[0]!.tree = [
      ...Array.from({ length: 60 }, (_, index) => ({ role: 'heading', name: `Menu ${index}` })),
      { role: 'generic', text: 'Hiển thị', ref: 'p1' },
      { role: 'combobox', ref: 'p2', children: ['10 bản ghi'] },
      { role: 'button', name: 'Select', ref: 'p3' },
      ...Array.from({ length: 10 }, (_, index) => ({ role: 'heading', name: `Footer ${index}` })),
    ];
    const evidence = await fingerprint(raw);
    const lines = (view: ReturnType<typeof screenEvidence>) => view.rows.map(({ row }) => row.ref ?? row.name);
    expect(lines(screenEvidence(evidence, 1000))).not.toContain('p2');
    const anchored = screenEvidence(evidence, 1000, undefined, undefined, undefined, [{ frameId: 0, ref: 'p2' }]);
    expect(lines(anchored)).toEqual(expect.arrayContaining(['Menu 59', 'p1', 'p2', 'p3']));
    expect(lines(anchored)).toContain('Menu 0');
    const size = (rows: typeof anchored.rows) => rows.reduce((sum, item) => sum + JSON.stringify(item).length, 0);
    const line = anchored.rows.find(({ row }) => row.ref === 'p2')!.index;
    const near = anchored.rows.filter(({ index }) => Math.abs(index - line) <= 3);
    expect(size(near)).toBeLessThanOrEqual(500);
    // An option the page shows no line for adds nothing.
    expect(screenEvidence(evidence, 1000, undefined, undefined, undefined, [{ frameId: 0, ref: 'zz' }])).toEqual(
      screenEvidence(evidence, 1000),
    );
  });
  it("keeps every FIELD option's own line before any option's neighbours", async () => {
    // Live shape (KiotViet): icon buttons in the header come first, each among long menu lines; the pager's icon
    // buttons below the table must still show where they are.
    const raw = observation('Rooms');
    raw.frames[0]!.tree = [
      ...Array.from({ length: 6 }, (_, index) => [
        { role: 'heading', name: `Header menu ${index} ${'x'.repeat(60)}` },
        { role: 'button', name: '', ref: `h${index}` },
        { role: 'heading', name: `Header note ${index} ${'x'.repeat(60)}` },
      ]).flat(),
      ...Array.from({ length: 40 }, (_, index) => ({ role: 'heading', name: `Row ${index}` })),
      { role: 'button', name: '', ref: 'n1' },
      { role: 'generic', text: '1 - 10 trên tổng số 16 phòng', ref: 'n2' },
    ];
    const anchors = [...Array.from({ length: 6 }, (_, index) => `h${index}`), 'n1'].map((ref) => ({ frameId: 0, ref }));
    const view = screenEvidence(await fingerprint(raw), 1600, undefined, undefined, undefined, anchors);
    expect(view.rows.map(({ row }) => row.ref)).toEqual(expect.arrayContaining(anchors.map(({ ref }) => ref)));
  });
  it('expands relevant history within budget and reports omitted screen evidence', async () => {
    const memory = new NavigationMemory({ nodes: [node('A')], edges: [] }, 5);
    memory.visit('A');
    const small = memory.context({ screen: 'A' }, 1000);
    memory.expand();
    expect(memory.context({ screen: 'A' }, 1000).length).toBeGreaterThan(small.length);
    expect(() => memory.context({ text: 'x'.repeat(1001) }, 1000)).toThrow('CONTEXT_LIMIT');
    const evidence = await fingerprint(observation('Main screen'));
    expect(screenEvidence(evidence, 1).omitted).toBe(2);
    expect(screenEvidence(evidence, 2000).omitted).toBe(0);
  });
  it('names attempts by action in model context, never by the descriptor and its record text', () => {
    const memory = new NavigationMemory({ nodes: [node('A')], edges: [] }, 5);
    const locator = JSON.stringify({
      version: 'target-v2',
      role: 'generic',
      strategies: [['text', 'generic', 'Khách ABCD']],
    });
    memory.visit('A');
    memory.record({ source: 'A', action: { kind: 'CLICK', frameId: 0, ref: 'e4', locator }, outcome: 'DENIED' });
    memory.expand();
    memory.expand();
    const context = memory.context({ screen: 'A' }, 4000);
    expect(JSON.parse(context)).toMatchObject({
      failedAttempts: [{ action: 'CLICK:0:e4', outcome: 'DENIED' }],
      branch: [{ action: 'CLICK:0:e4' }],
    });
    expect(context).not.toContain('Khách ABCD');
    expect(memory.blocked('A', { kind: 'CLICK', frameId: 0, ref: 'e9', locator })).toBe(true);
  });
  it('names only the latest failed attempts of the screen and counts the older ones', () => {
    const memory = new NavigationMemory({ nodes: [node('A')], edges: [] }, 500);
    for (let index = 1; index <= 200; index++)
      memory.record({ source: 'A', action: { kind: 'CLICK', frameId: 0, ref: `e${index}` }, outcome: 'DENIED' });
    memory.record({ source: 'B', action: { kind: 'CLICK', frameId: 0, ref: 'e1' }, outcome: 'FAIL' });
    const context = JSON.parse(memory.context({ screen: 'A' }, 2000, false));
    expect(context.failedAttempts).toHaveLength(8);
    expect(context.failedAttempts[0]).toEqual({ action: 'CLICK:0:e193', outcome: 'DENIED' });
    expect(context.failedAttempts[7]).toEqual({ action: 'CLICK:0:e200', outcome: 'DENIED' });
    expect(context.earlierFailures).toBe(192);
  });
  it('gives the expected facts only to decisions aimed at the goal', () => {
    const kinds = ['EXPLORE', 'FRONTIER', 'GUARD', 'JUDGE', 'GOAL', 'RECOVER'] as const;
    // Same set as NavigationModelTest 'only decisions aimed at the goal read its expected facts'.
    expect(kinds.filter(weighsGoal)).toEqual(['EXPLORE', 'FRONTIER', 'GOAL']);
  });
  it('counts a prompt by the rule the server shares', () => {
    const element = {
      frameId: 0,
      ref: 'e1',
      role: 'button',
      name: 'Xem',
      text: 'Chi tiết',
      url: '/rooms',
      ancestors: [{ role: 'row', name: 'Phòng 101' }],
    };
    // Same vector as NavigationModelTest 'prompt size counts each part once by the rule the Extension shares'.
    expect(
      navigationPromptChars({
        context: '{"screen":"x"}',
        goal: 'Mở danh sách phòng',
        expect: [],
        choices: [{ id: 'CLICK:0:e1', description: '{"role":"button"}' }],
        element,
      }),
    ).toBe(3124);
    // Each expected fact is counted once, beside the goal.
    expect(
      navigationPromptChars({
        context: '{"screen":"x"}',
        goal: 'Mở danh sách phòng',
        expect: ['Mã phòng', 'Trạng thái'],
        choices: [{ id: 'CLICK:0:e1', description: '{"role":"button"}' }],
        element,
      }),
    ).toBe(3124 + 8 + 10);
  });
  it('keeps selector paths and attributes as candidate data outside the page state', async () => {
    const raw = observation('Customers');
    const selector = [`[data-testid="${'x'.repeat(1500)}"]`];
    raw.frames[0]!.candidates[0]!.selector = selector;
    raw.frames[0]!.candidates[0]!.attributes = { title: 'Mail guest@example.test' };
    const evidence = await fingerprint(raw);
    const model = screenEvidence(evidence, 600, { frameId: 0, ref: 'e1' });
    expect(model.rows.some(({ row }) => row.name === 'Open next screen')).toBe(true);
    expect(JSON.stringify(model)).not.toContain('data-testid');
    expect(evidence.canonical).not.toContain('data-testid');
    expect(evidence.state).toBe((await fingerprint(observation('Customers'))).state);
    expect(evidence.candidates[0]!.selector).toEqual(selector);
    expect(evidence.candidates[0]!.attributes).toEqual({ title: 'Mail [email]' });
  });
  it('keeps column headers and row cells in focused table evidence', async () => {
    const raw = observation('Customers');
    raw.frames[0]!.tree = [
      ...Array.from({ length: 50 }, (_, index) => ({ role: 'heading', name: `Metric ${index}` })),
      { role: 'columnheader', name: 'Customer name' },
      ...Array.from({ length: 20 }, () => ({ role: 'generic' })),
      {
        role: 'row',
        name: 'Sample customer',
        ref: 'e7',
        children: Array.from({ length: 8 }, (_, index) => ({ role: 'cell', name: `Value ${index}` })),
      },
    ];
    const focused = screenEvidence(await fingerprint(raw), 2200, { frameId: 0, ref: 'e7' });
    expect(focused.rows.some(({ row }) => row.role === 'columnheader' && row.name === 'Customer name')).toBe(true);
    expect(focused.rows.some(({ row }) => row.role === 'cell' && row.name === 'Value 7')).toBe(true);
  });
  it('spends the evidence budget on content, not on the layout wrappers around it', async () => {
    // Live shape (reception map, 2026-11-03): dozens of unlabelled wrappers precede the room grid, and an English
    // goal matches no Vietnamese text, so document order alone once filled the budget with wrappers.
    const nest = (depth: number, inner: AriaNode[]): AriaNode[] =>
      depth ? [{ role: 'generic', ref: `w${depth}`, children: nest(depth - 1, inner) }] : inner;
    const raw = observation('Map');
    raw.frames[0]!.tree = [
      ...Array.from({ length: 40 }, (_, index) => ({ role: 'generic', ref: `g${index}`, cursor: 'pointer' })),
      ...Array.from({ length: 20 }, (_, index) => ({ role: 'generic', ref: `t${index}`, text: '', ariaHidden: true })),
      '      ',
      ...nest(12, [
        { role: 'heading', name: 'Tầng 2' },
        ...Array.from({ length: 12 }, (_, index) => ({
          role: 'generic',
          ref: `r${index}`,
          children: [`P.${201 + index}`, index % 2 ? 'Có khách' : 'Phòng trống'],
        })),
      ]),
    ];
    const view = screenEvidence(await fingerprint(raw), 1500, undefined, 'Open the reception room map');
    expect(view.rows.every(({ row }) => String(row.text ?? row.name ?? '').trim())).toBe(true);
    expect(view.rows.filter(({ row }) => String(row.text).startsWith('P.'))).toHaveLength(12);
    expect(view.rows.some(({ row }) => row.text === 'P.202 | Có khách')).toBe(true);
    expect(view.omitted).toBe(0);
    const cell = view.rows.find(({ row }) => row.text === 'P.201 | Phòng trống')!.row;
    expect(cell.path).toEqual([]);
    const focused = screenEvidence(await fingerprint(raw), 1500, { frameId: 0, ref: 'r3' });
    expect(focused.rows.some(({ row }) => row.ref === 'r3')).toBe(true);
    expect(focused.rows.some(({ row }) => row.text === 'P.204')).toBe(true);
  });
  it('shows each repeated record whole in one row, once, and keeps page sections expanded', async () => {
    // Live shape (reception map): a card holds its status, room code, room type and prices in nested wrappers,
    // and a click overlay beside it repeats the same words; within a budget only whole cards tell a map apart.
    const card = (index: number): AriaNode => ({
      role: 'generic',
      cursor: 'pointer',
      ref: `c${index}`,
      children: [
        // An icon-font glyph (private use character) says nothing.
        { role: 'generic', ref: `s${index}`, children: ['\uf890', index % 2 ? 'Sạch' : 'Chưa dọn'] },
        { role: 'heading', level: 1, name: `STD20${index}`, ref: `h${index}` },
        { role: 'generic', name: '1 người lớn, 0 trẻ em', ref: `p${index}`, children: ['1', '•', '0'] },
      ],
    });
    const raw = observation('Map');
    raw.frames[0]!.tree = [
      {
        role: 'generic',
        ref: 'grid',
        children: [
          ...[1, 2, 3].map(card),
          ...[1, 2, 3].map((index) => ({
            role: 'generic',
            cursor: 'pointer',
            ref: `o${index}`,
            text: `${index % 2 ? 'Sạch' : 'Chưa dọn'} STD20${index} 1 • 0`,
          })),
        ],
      },
      // Named records whose content only re-says the name keep their own row.
      ...[1, 2, 3].map((index) => ({
        role: 'button',
        name: `Tab ${index}`,
        ref: `b${index}`,
        children: [{ role: 'generic', ref: `bt${index}`, text: `Tab ${index}` }],
      })),
      ...[1, 2, 3].map((index) => ({
        role: 'region',
        name: `Section ${index}`,
        ref: `x${index}`,
        children: [{ role: 'paragraph', ref: `y${index}`, text: 'Long text '.repeat(40) }],
      })),
    ];
    const view = screenEvidence(await fingerprint(raw), 100_000);
    const texts = view.rows.map(({ row }) => row.text).filter(Boolean);
    expect(texts.filter((text) => String(text).includes('STD20'))).toEqual([
      'Sạch | STD201 | 1 người lớn, 0 trẻ em',
      'Chưa dọn | STD202 | 1 người lớn, 0 trẻ em',
      'Sạch | STD203 | 1 người lớn, 0 trẻ em',
    ]);
    expect(view.rows.some(({ row }) => ['h1', 'o1', 'bt1'].includes(String(row.ref)))).toBe(false);
    expect(view.rows.find(({ row }) => row.ref === 'b1')?.row).toEqual({
      frameId: 0,
      path: [],
      role: 'button',
      name: 'Tab 1',
      ref: 'b1',
    });
    // The acted card stays expanded, and its overlay is no longer covered by a shown record.
    const acted = screenEvidence(await fingerprint(raw), 100_000, { frameId: 0, ref: 'h2' });
    expect(acted.rows.some(({ row }) => row.ref === 'h2')).toBe(true);
    expect(acted.rows.some(({ row }) => row.ref === 'o2')).toBe(true);
    // Longer than one record: the sections stay expanded row by row.
    expect(view.rows.filter(({ row }) => row.role === 'region').map(({ row }) => row.text)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(view.rows.filter(({ row }) => row.role === 'paragraph')).toHaveLength(3);
  });
  it('shows what an input inside a record holds, not its placeholder name', async () => {
    // Live shape (KiotViet room type detail): each label sits beside a read-only textbox named by its placeholder.
    const line = (index: number, label: string, value: string): AriaNode => ({
      role: 'generic',
      ref: `l${index}`,
      children: [
        { role: 'generic', text: label },
        { role: 'generic', children: [{ role: 'textbox', name: 'Chưa có', text: value, ref: `i${index}` }] },
      ],
    });
    const raw = observation('Detail');
    raw.frames[0]!.tree = [
      {
        role: 'tabpanel',
        name: 'Tổng quan',
        children: [
          line(1, 'Số lượng phòng', '4'),
          line(2, 'Sức chứa tiêu chuẩn', '1 người lớn, 1 trẻ em'),
          line(3, 'Sức chứa tối đa', ''),
        ],
      },
    ];
    const texts = screenEvidence(await fingerprint(raw), 100_000)
      .rows.map(({ row }) => row.text)
      .filter(Boolean);
    // An empty input says its placeholder: the page shows nothing there.
    expect(texts).toEqual([
      'Số lượng phòng | 4',
      'Sức chứa tiêu chuẩn | 1 người lớn, 1 trẻ em',
      'Sức chứa tối đa | Chưa có',
    ]);
  });
  it('ranks whole records with the headings, before the menus that precede them', async () => {
    // Live shape (room list): the shop's menus and filters come first in reading order and filled a first look,
    // leaving out every row of the list the goal names.
    const raw = observation('Rooms');
    raw.frames[0]!.tree = [
      ...Array.from({ length: 30 }, (_, index) => ({ role: 'link', name: `Menu ${index}`, ref: `m${index}` })),
      { role: 'heading', level: 1, name: 'Hạng phòng & Phòng', ref: 'h' },
      {
        role: 'rowgroup',
        ref: 'body',
        // A table row names all its cells; a card-like row only holds them. Both are records.
        children: [1, 2, 3, 4].map((index) => ({
          role: 'row',
          ...(index % 2 ? { name: `STD20${index} Standard` } : {}),
          ref: `r${index}`,
          children: [
            { role: 'gridcell', name: `STD20${index}`, ref: `n${index}` },
            { role: 'gridcell', name: 'Standard', ref: `t${index}` },
          ],
        })),
      },
    ];
    const view = screenEvidence(await fingerprint(raw), 600);
    expect(view.rows.filter(({ row }) => row.role === 'row').map(({ row }) => [row.ref, row.name ?? row.text])).toEqual(
      [
        ['r1', 'STD201 Standard'],
        ['r2', 'STD202 | Standard'],
        ['r3', 'STD203 Standard'],
        ['r4', 'STD204 | Standard'],
      ],
    );
    expect(view.rows.some(({ row }) => row.ref === 'h')).toBe(true);
    expect(view.omitted).toBeGreaterThan(0);
  });
  it('states what an action changed from the two masked views', async () => {
    const before = observation('Tổng quan');
    const after = observation('Hạng phòng & Phòng');
    after.frames[0]!.url = 'https://pms.example/shop/p/room-classes-rooms';
    after.frames[0]!.tree.push({ role: 'columnheader', name: 'Tên hạng phòng', ref: 'e3' });
    const change = screenChange(await fingerprint(before), await fingerprint(after), 1000);
    expect(change.route).toBe('/app/#/screen -> /shop/p/room-classes-rooms');
    expect(change.structure).toEqual([
      '+columnheader:tên hạng phòng',
      '+heading0:hạng phòng phòng',
      '-heading0:tổng quan',
    ]);
    const same = screenChange(await fingerprint(before), await fingerprint(before), 1000);
    expect(same).toEqual({ route: 'unchanged', structure: 'unchanged' });
  });
  it('names the controls an action revealed by where they sit, records left out', async () => {
    const before = observation('Tổng quan');
    before.frames[0]!.tree.push({
      role: 'navigation',
      name: 'Menu',
      children: [{ role: 'link', name: '\ue0d6 Phòng', ref: 'n1' }],
    });
    const after = structuredClone(before);
    after.frames[0]!.tree.push(
      {
        role: 'list',
        name: 'Hạng phòng & Phòng',
        children: [
          { role: 'listitem', name: 'Hạng phòng', cursor: 'pointer', ref: 't1' },
          { role: 'listitem', name: 'Phòng', cursor: 'pointer', ref: 't2' },
        ],
      },
      {
        role: 'table',
        children: [
          {
            role: 'row',
            name: 'STD201 Standard',
            cursor: 'pointer',
            children: [{ role: 'cell', children: [{ role: 'link', name: 'STD201', ref: 'r1' }] }],
          },
        ],
      },
    );
    const change = screenChange(await fingerprint(before), await fingerprint(after), 1000);
    // The sub-tab "Phòng" is new although the menu shows a "Phòng" link: it sits elsewhere.
    expect(change.controls).toEqual(['+hạng phòng', '+phòng']);
    const tight = screenChange(await fingerprint(before), await fingerprint(after), 12);
    expect(tight.controls).toEqual(['+phòng']);
    expect(tight.omitted).toBe(1);
  });
  it('keeps goal-related controls and selected state before unrelated dashboard metrics', async () => {
    const raw = observation('Dashboard');
    raw.frames[0]!.tree = [
      ...Array.from({ length: 80 }, (_, index) => ({ role: 'heading', name: `Metric ${index}` })),
      { role: 'tab', name: 'Lịch sử đặt phòng', ref: 'e99', selected: true },
      { role: 'link', name: 'Voucher', ref: 'e100' },
    ];
    const focused = screenEvidence(await fingerprint(raw), 600, undefined, 'Mở tab Lịch sử đặt phòng');
    expect(focused.rows.some(({ row }) => row.ref === 'e99' && row.selected === true)).toBe(true);
    expect(focused.omitted).toBeGreaterThan(0);
  });
});

describe('navigation loop', () => {
  it('earns a run steps per record listed, the model calls and observations in proportion, up to its ceiling', () => {
    const limits = {
      ...run.limits,
      maxSteps: 80,
      maxModelCalls: 300,
      maxObservations: 300,
      recordSteps: 3,
      maxRunSteps: 400,
    };
    expect(runBudget(limits, 0)).toEqual({ steps: 80, modelCalls: 300, observations: 300 });
    expect(runBudget(limits, 40)).toEqual({ steps: 200, modelCalls: 750, observations: 750 });
    // At the ceiling the model calls are the server's maxRunModelCalls (1500), however many records are listed.
    expect(runBudget(limits, 5000)).toEqual({ steps: 400, modelCalls: 1500, observations: 1500 });
    expect(runBudget({ ...limits, recordSteps: 0 }, 5000)).toEqual({ steps: 80, modelCalls: 300, observations: 300 });
  });
  it('waits for the initial screen before asking models or executing actions', async () => {
    const f = await fixture();
    f.browser.settle.mockImplementation(async () => f.setScreen('E'));
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.requests[0]!.source.state).toBe(f.evidence.E!.state);
    expect(f.browser.execute).not.toHaveBeenCalled();
  });
  it('explores an empty graph and learns only after guard, click, observation and judge', async () => {
    const f = await fixture();
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.browser.execute).toHaveBeenCalledTimes(2);
    expect(f.backend.learn).toHaveBeenCalledTimes(2);
    expect(f.events.filter((event) => ['GUARD', 'CLICK', 'JUDGE', 'LEARN'].includes(event))).toEqual([
      'GUARD',
      'CLICK',
      'JUDGE',
      'LEARN',
      'GUARD',
      'CLICK',
      'JUDGE',
      'LEARN',
    ]);
    const context = JSON.parse(f.requests.find((item) => item.kind === 'JUDGE')!.context);
    expect(context.before.state).toBe(f.evidence.A!.state);
    expect(context.after.state).toBe(f.evidence.B!.state);
    expect(context.after.rows.some((item: { row: { name: string } }) => item.row.name === 'B')).toBe(true);
    // The Judge reads the change, not the source screen's description, and the goal check what the page shows;
    // choosing where to go keeps it.
    expect(context.description).toBeUndefined();
    const goals = f.requests.filter((item) => item.kind === 'GOAL');
    expect(goals.length).toBeGreaterThan(0);
    for (const goal of goals) expect(JSON.parse(goal.context).description).toBeUndefined();
    expect(JSON.parse(f.requests.find((item) => item.kind === 'EXPLORE')!.context).description).toBe('A');
    // The learned edge carries both end screens: the server stores them as nodes only then.
    expect(vi.mocked(f.backend.learn).mock.calls[0]![0]).toMatchObject({
      sourceScreen: f.evidence.A!.screen,
      targetScreen: f.evidence.B!.screen,
    });
  });
  it('shows every EXPLORE option where the page has it, with the lines beside it', async () => {
    // Live shape (KiotViet): a screen's own tabs ("Room classes | Rooms") sit below long menus, and a sidebar item
    // carries the same words; only the tab's neighbours tell the two apart.
    const f = await fixture();
    f.screens.A.frames[0]!.tree = [
      ...Array.from({ length: 200 }, (_, index) => ({ role: 'heading', name: `Menu ${index} ${'x'.repeat(60)}` })),
      { role: 'generic', text: 'Room classes', ref: 'e7' },
      { role: 'button', name: 'Open next screen', ref: 'e1' },
    ];
    expect((await f.execute()).outcome).toBe('REACHED');
    const context = JSON.parse(f.requests.find((item) => item.kind === 'EXPLORE')!.context);
    expect(context.before.omitted).toBeGreaterThan(0);
    expect(context.before.rows.map(({ row }: { row: { ref?: string } }) => row.ref)).toEqual(
      expect.arrayContaining(['e7', 'e1']),
    );
  });
  it('never executes or judges an approval the server did not ticket', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => ({ ...(await original(request, signal)), ticket: undefined });
    const result = await f.execute();
    expect(result).toMatchObject({ outcome: 'UNAVAILABLE', code: 'NAVIGATION_UNAPPROVED_ACTION' });
    expect(f.browser.execute).not.toHaveBeenCalled();
    expect(f.requests.some((request) => request.kind === 'JUDGE')).toBe(false);
  });
  it('executes the known A to B prefix, then explores toward unknown E', async () => {
    const a = await fingerprint(observation('A')),
      b = await fingerprint(observation('B'));
    const f = await fixture({
      nodes: [node(a.screen.id, 'A'), node(b.screen.id, 'B')],
      edges: [{ source: a.screen.id, target: b.screen.id, action }],
    });
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.requests.filter((item) => item.kind === 'EXPLORE').map((item) => item.source.state)).toEqual([b.state]);
    expect(f.requests.filter((item) => item.kind === 'GUARD')).toHaveLength(2);
  });
  it('counts graph reuse: known screens met and learned actions replayed, hits and misses', async () => {
    const fresh = await fixture();
    // An empty graph knows none of A, B, E and replays nothing.
    expect((await fresh.execute()).cache).toEqual({ screens: { hits: 0, misses: 3 }, actions: { hits: 0, misses: 0 } });
    const a = await fingerprint(observation('A')),
      b = await fingerprint(observation('B'));
    const known = await fixture({
      nodes: [node(a.screen.id, 'A'), node(b.screen.id, 'B')],
      edges: [{ source: a.screen.id, target: b.screen.id, action }],
    });
    // A and B are known, E is new; the learned A to B action resolves once.
    expect((await known.execute()).cache).toEqual({
      screens: { hits: 2, misses: 1 },
      actions: { hits: 1, misses: 0 },
    });
    const drifted = await fixture({
      nodes: [node(a.screen.id, 'A'), node(b.screen.id, 'B')],
      edges: [{ source: a.screen.id, target: b.screen.id, action: { ...action, locator: 'drifted' } }],
    });
    // A learned action that no longer names one control is a miss; the run explores instead.
    const result = await drifted.execute();
    expect(result.outcome).toBe('REACHED');
    expect(result.cache).toEqual({ screens: { hits: 2, misses: 1 }, actions: { hits: 0, misses: 1 } });
  });
  it('explores the current screen when the frontier choice stays unsure with all its evidence', async () => {
    const a = await fingerprint(observation('A')),
      b = await fingerprint(observation('B'));
    const f = await fixture({
      nodes: [node(a.screen.id, 'A'), node(b.screen.id, 'B')],
      edges: [{ source: a.screen.id, target: b.screen.id, action }],
    });
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      return request.kind === 'FRONTIER' ? { ...answer, answer: 'UNCERTAIN' } : answer;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    // Asked once per evidence level (0..3) on A, never again there; A is then explored like an unknown screen.
    expect(f.requests.filter((item) => item.kind === 'FRONTIER').map((item) => item.source.state)).toEqual(
      Array(4).fill(a.state),
    );
    expect(f.requests.filter((item) => item.kind === 'EXPLORE').map((item) => item.source.state)).toEqual([
      a.state,
      b.state,
    ]);
  });
  it('offers newly revealed controls before unchanged parents and includes the arrival action', async () => {
    const f = await fixture();
    const child = { frameId: 0, ref: 'e2', role: 'link', name: 'Child screen', ancestors: [] };
    f.screens.B.frames[0]!.candidates.push(child);
    f.screens.B.frames[0]!.tree.push({ role: 'link', name: child.name, ref: child.ref });
    expect((await f.execute()).outcome).toBe('REACHED');
    const requests = f.requests.filter((r) => r.kind === 'EXPLORE');
    expect(requests[1]!.choices.map((c) => c.id)).toEqual(['CLICK:0:e2', 'HOVER:0:e2']);
    expect(JSON.parse(requests[1]!.context).arrival).toMatchObject({ action: 'CLICK:0:e1', outcome: 'VALID' });
    // The Judge of the next action on B classifies that action's outcome; how the run reached B is not in it.
    const judged = f.requests.filter((r) => r.kind === 'JUDGE' && r.source.state === requests[1]!.source.state);
    expect(judged.length).toBeGreaterThan(0);
    for (const judge of judged) expect(JSON.parse(judge.context).arrival).toBeUndefined();
  });
  it('retains unchanged controls after new controls are unsuitable and guards ranked proposals', async () => {
    const f = await fixture();
    const child = { frameId: 0, ref: 'e2', role: 'button', name: 'Save changes', ancestors: [] };
    f.screens.B.frames[0]!.candidates.push(child);
    f.screens.B.frames[0]!.tree.push({ role: 'button', name: child.name, ref: child.ref });
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const result = await original(request, signal);
      if (request.kind === 'EXPLORE') return { ...result, probability: 0.3 };
      if (request.kind === 'GUARD' && request.action?.ref === 'e2') return { ...result, answer: 'NO' };
      return result;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.requests.some((r) => r.kind === 'GUARD' && r.action?.ref === 'e2')).toBe(true);
    expect(f.browser.execute.mock.calls.every(([action]) => action.ref === 'e1')).toBe(true);
  });
  it('guards and judges cached hover actions and keeps click rejection separate', async () => {
    const a = await fingerprint(observation('A')),
      b = await fingerprint(observation('B'));
    const hover: BrowserRefAction = { ...action, kind: 'HOVER' };
    const f = await fixture({ nodes: [], edges: [{ source: a.screen.id, target: b.screen.id, action: hover }] });
    f.browser.execute.mockImplementation(async (next) => {
      f.events.push(next.kind);
      f.setScreen(next.kind === 'HOVER' ? 'B' : 'E');
    });
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.browser.execute.mock.calls.map(([next]) => next.kind)).toEqual(['HOVER', 'CLICK']);
    expect(f.requests.find((next) => next.kind === 'GUARD')?.action?.kind).toBe('HOVER');
    expect(f.requests.find((next) => next.kind === 'JUDGE')?.action?.kind).toBe('HOVER');
    const memory = new NavigationMemory({ nodes: [], edges: [] }, 10);
    memory.record({ source: a.state, action, outcome: 'FAILED' });
    expect(memory.blocked(a.state, hover)).toBe(false);
  });
  it('scans unseen candidate pages after local context expansion remains uncertain', async () => {
    const f = await fixture();
    const alternatives = Array.from({ length: 120 }, (_, index) => ({
      frameId: 0,
      ref: `e${index + 2}`,
      role: 'button',
      name: `Unrelated ${index}`,
      ancestors: [],
    }));
    f.screens.A.frames[0]!.candidates.unshift(...alternatives);
    f.screens.A.frames[0]!.tree.unshift(...alternatives.map(({ role, ref, name }) => ({ role, ref, name })));
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const result = await original(request, signal);
      if (request.kind === 'EXPLORE')
        return { ...result, answer: request.choices.find((c) => c.id === 'CLICK:0:e1')?.id ?? 'UNCERTAIN' };
      return result;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(
      f.requests.filter((r) => r.kind === 'EXPLORE').some((r) => r.choices.some((c) => c.id === 'CLICK:0:e1')),
    ).toBe(true);
    expect(f.requests.filter((r) => r.kind === 'EXPLORE').every((r) => r.choices.length <= 100)).toBe(true);
    expect(f.requests.filter((r) => r.kind === 'EXPLORE').some((r) => r.choices.length > 20)).toBe(true);
    for (const request of f.requests) {
      const element = request.action && request.source.candidates.find((item) => item.ref === request.action?.ref);
      const spent =
        request.context.length +
        JSON.stringify(request.choices).length * (request.kind === 'EXPLORE' ? 2 : 1) +
        JSON.stringify(element ?? null).length +
        run.goal.length +
        4000;
      expect(spent).toBeLessThanOrEqual(run.limits.maxContextChars);
    }
  });
  it('resolves an old cached ref to the current unique target', async () => {
    const a = await fingerprint(observation('A', 'e99')),
      b = await fingerprint(observation('B'));
    const f = await fixture({
      nodes: [],
      edges: [{ source: a.screen.id, target: b.screen.id, action: { ...action, ref: 'e99' } }],
    });
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.browser.execute.mock.calls.every(([value]) => value.ref === 'e1')).toBe(true);
    expect(f.requests.some((item) => item.kind === 'EXPLORE' && item.source.state === f.evidence.A!.state)).toBe(false);
  });
  it('never clicks or caches a denied action', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      return request.kind === 'GUARD' ? { ...answer, answer: 'NO' } : answer;
    };
    expect((await f.execute()).outcome).toBe('EXHAUSTED');
    expect(f.browser.execute).not.toHaveBeenCalled();
    expect(f.backend.learn).not.toHaveBeenCalled();
  });
  it('does not recover when nothing ran yet, and ends as a failed recovery would', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      if (request.kind === 'EXPLORE') return { ...answer, answer: 'NONE' };
      // The server cannot name a way back from a page the run has not left.
      return request.kind === 'RECOVER' ? { ...answer, answer: 'UNCERTAIN' } : answer;
    };
    const result = await f.execute();
    expect([result.outcome, result.code]).toEqual(['UNAVAILABLE', 'NAVIGATION_UNRESOLVED_ACTION']);
    expect(f.requests.some((item) => item.kind === 'RECOVER')).toBe(false);
    expect(f.browser.execute).not.toHaveBeenCalled();
  });
  it('recovers toward the previous screen once an action ran', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    let explored = 0;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      return request.kind === 'EXPLORE' && ++explored === 2 ? { ...answer, answer: 'NONE' } : answer;
    };
    const result = await f.execute();
    expect(result.outcome).toBe('REACHED');
    expect(f.requests.some((item) => item.kind === 'RECOVER' && item.source.state === f.evidence.B!.state)).toBe(true);
  });
  it('reobserves after guard and discards a stale decision before executing', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      if (request.kind === 'GUARD') f.setScreen('E');
      return answer;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.browser.execute).not.toHaveBeenCalled();
    expect(f.backend.learn).not.toHaveBeenCalled();
    expect(f.backend.finish).toHaveBeenCalledWith('REACHED', [
      { kind: 'STALE_AFTER_GUARD', reason: 'SCREEN_CHANGED', source: f.evidence.A!.state, action: 'CLICK:0:e1' },
    ]);
  });
  it('observes again on uncertain judgment without repeating the click', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    let judgments = 0;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      if (request.kind === 'JUDGE' && ++judgments === 1) return { ...answer, answer: 'UNCERTAIN' };
      return answer;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.browser.execute).toHaveBeenCalledTimes(2);
    expect(judgments).toBe(3);
  });
  it('does not cache failed transitions and uses guarded recovery controls', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    let first = true;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      if (request.kind === 'JUDGE' && first) {
        first = false;
        return { ...answer, answer: 'FAIL' };
      }
      return answer;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.backend.learn).toHaveBeenCalledTimes(1);
    expect(f.requests.some((item) => item.kind === 'RECOVER')).toBe(true);
    expect(f.events.indexOf('RECOVER')).toBeLessThan(f.events.lastIndexOf('GUARD'));
  });
  it('recovers after bounded uncertain observations without learning the unresolved edge', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    let judgments = 0;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      if (request.kind === 'JUDGE' && ++judgments <= 3) return { ...answer, answer: 'UNCERTAIN' };
      return answer;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.backend.learn).toHaveBeenCalledTimes(1);
    expect(vi.mocked(f.backend.learn).mock.calls[0]![0].source).toBe(f.evidence.B!.screen.id);
    const recovery = f.requests.findIndex((r) => r.kind === 'RECOVER');
    expect(recovery).toBeGreaterThan(0);
    expect(f.requests[recovery + 1]!.kind).toBe('GUARD');
  });
  it('closes runs when loading the graph fails', async () => {
    const f = await fixture();
    f.backend.graph = async () => {
      throw new Error('offline');
    };
    expect((await f.execute()).outcome).toBe('UNAVAILABLE');
    expect(f.backend.finish).toHaveBeenCalledWith('UNAVAILABLE', []);
  });
  it('observes and judges the final allowed click before recognizing the goal', async () => {
    const f = await fixture();
    const result = await navigatePms({
      run: { ...run, limits: { ...run.limits, maxSteps: 2 } },
      backend: f.backend,
      browser: f.browser,
      signal: f.controller.signal,
    });
    expect(result.outcome).toBe('REACHED');
    expect(result.steps).toBe(2);
    expect(f.backend.learn).toHaveBeenCalledTimes(2);
  });

  it('stops at the model limit and closes cancelled runs', async () => {
    const f = await fixture();
    expect(
      (
        await navigatePms({
          run: { ...run, limits: { ...run.limits, maxModelCalls: 1 } },
          backend: f.backend,
          browser: f.browser,
          signal: f.controller.signal,
        })
      ).outcome,
    ).toBe('LIMIT');
    expect(f.browser.execute).not.toHaveBeenCalled();
    f.controller.abort();
    expect((await f.execute()).outcome).toBe('CANCELLED');
  });

  it('keeps exploring past a goal check that stays unsure with all its evidence', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      return request.kind === 'GOAL' && request.source.state === f.evidence.A!.state
        ? { ...answer, answer: 'UNCERTAIN' }
        : answer;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    // Asked once per evidence level (0..3), then treated as not reached: never success, never asked again.
    expect(f.requests.filter((item) => item.kind === 'GOAL' && item.source.state === f.evidence.A!.state)).toHaveLength(
      4,
    );
    expect(f.browser.execute).toHaveBeenCalledTimes(2);
  });

  it('explores on from a page the goal check took when its reader says it is not the goal', async () => {
    // Live (KiotViet): the goal check took the room types list for the rooms goal; the reader found no room name.
    const f = await fixture();
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      return request.kind === 'GOAL' && request.source.state === f.evidence.B!.state
        ? { ...answer, answer: 'YES' }
        : answer;
    };
    const read = vi.fn(async ({ evidence }: { evidence: NavigationEvidence }) =>
      evidence.state === f.evidence.B!.state ? NOT_GOAL : undefined,
    );
    const result = await navigatePms({
      run,
      backend: f.backend,
      browser: f.browser,
      signal: f.controller.signal,
      read,
    });
    expect(result).toMatchObject({ outcome: 'REACHED', state: f.evidence.E!.state });
    expect(result.code).toBeUndefined();
    // The page is not the goal: it is neither read nor checked again.
    expect(read.mock.calls.map(([page]) => page.evidence.state)).toEqual([f.evidence.B!.state, f.evidence.E!.state]);
    expect(f.requests.filter((item) => item.kind === 'GOAL' && item.source.state === f.evidence.B!.state)).toHaveLength(
      1,
    );
    // A run that never reaches a page its reader reads says the field was missing there.
    const nowhere = await fixture();
    const result2 = await navigatePms({
      run: { ...run, limits: { ...run.limits, maxSteps: 2 } },
      backend: nowhere.backend,
      browser: nowhere.browser,
      signal: nowhere.controller.signal,
      read: async () => NOT_GOAL,
    });
    expect(result2).toMatchObject({ outcome: 'LIMIT', code: 'NAVIGATION_FIELD_MISSING' });
  });

  it('reports an unresolved goal only when the budget runs out, and never counts unsure as reached', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      return request.kind === 'GOAL' ? { ...answer, answer: 'UNCERTAIN' } : answer;
    };
    const result = await navigatePms({
      run: { ...run, limits: { ...run.limits, maxSteps: 2 } },
      backend: f.backend,
      browser: f.browser,
      signal: f.controller.signal,
    });
    expect(result).toMatchObject({ outcome: 'LIMIT', code: 'NAVIGATION_UNRESOLVED_GOAL', steps: 2 });
    expect(f.backend.finish).toHaveBeenCalledWith('LIMIT', []);
  });

  it('hovers the same element once when its click left the page unchanged', async () => {
    const f = await fixture();
    const kinds: string[] = [];
    f.browser.execute = vi.fn(async (action: BrowserRefAction) => {
      kinds.push(action.kind);
      // A hover menu: clicking its parent does nothing, holding the pointer over it opens B.
      if (kinds.length === 1) return;
      f.setScreen(kinds.length === 2 ? 'B' : 'E');
    });
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      // The server settles a Judge of an unchanged page as no progress.
      return request.kind === 'JUDGE' && request.target?.state === request.source.state
        ? { ...answer, answer: 'NO_PROGRESS', charged: false }
        : answer;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(kinds).toEqual(['CLICK', 'HOVER', 'CLICK']);
    // The hover was the retry, not a new model choice, and it still passed its own Guard.
    expect(
      f.requests.filter((item) => item.kind === 'EXPLORE' && item.source.state === f.evidence.A!.state),
    ).toHaveLength(1);
    expect(f.requests.filter((item) => item.kind === 'GUARD').map((item) => item.action)).toContainEqual(
      expect.objectContaining({ kind: 'HOVER', frameId: 0, ref: 'e1', locator: action.locator }),
    );
  });

  it('hovers the same element at once when Guard cannot approve its click, not when Guard refuses it', async () => {
    for (const refusal of ['UNCERTAIN', 'NO']) {
      const f = await fixture();
      const kinds: string[] = [];
      f.browser.execute = vi.fn(async (action: BrowserRefAction) => {
        kinds.push(action.kind);
        // A hover menu whose trigger shows no role or name: holding the pointer over it opens B.
        f.setScreen(kinds.length === 1 ? 'B' : 'E');
      });
      const original = f.backend.decide;
      f.backend.decide = async (request, signal) => {
        const answer = await original(request, signal);
        return request.kind === 'GUARD' &&
          request.action?.kind === 'CLICK' &&
          request.source.state === f.evidence.A!.state
          ? { ...answer, answer: refusal, ticket: undefined }
          : answer;
      };
      expect((await f.execute()).outcome).toBe('REACHED');
      expect(kinds).toEqual(['HOVER', 'CLICK']);
      // Unsure, the hover follows at once as the retry, with no new model choice and no second ask about the click;
      // refused, the hover is only a later model choice of its own.
      const atA = f.requests.filter((item) => item.source.state === f.evidence.A!.state);
      const explored = atA.filter((item) => item.kind === 'EXPLORE').length;
      const guarded = atA.filter((item) => item.kind === 'GUARD' && item.action?.kind === 'CLICK').length;
      expect([explored, guarded]).toEqual(refusal === 'UNCERTAIN' ? [1, 1] : [2, 1]);
      expect(f.requests.filter((item) => item.kind === 'GUARD').map((item) => item.action)).toContainEqual(
        expect.objectContaining({ kind: 'HOVER', frameId: 0, ref: 'e1', locator: action.locator }),
      );
    }
  });

  it('keeps an unsure click askable after its hover revealed nothing', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      if (request.kind === 'GUARD' && request.action?.kind === 'CLICK')
        return { ...answer, answer: 'UNCERTAIN', ticket: undefined };
      return answer;
    };
    // The hover runs and the page stays as it was: the control is no hover menu.
    f.browser.execute = vi.fn(async () => {});
    await f.execute();
    expect(vi.mocked(f.browser.execute).mock.calls.map(([action]) => action.kind)).toEqual(['HOVER']);
    // The click was not refused for its hover: it is asked again, with more evidence each time.
    const clicks = f.requests.filter((item) => item.kind === 'GUARD' && item.action?.kind === 'CLICK');
    expect(clicks.length).toBeGreaterThan(1);
  });

  it('asks Guard again with more evidence when the hover of an unsure click was already tried', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    let explored = 0;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      // The model first picks the HOVER of the only control, and Guard refuses it.
      if (request.kind === 'EXPLORE' && ++explored === 1) return { ...answer, answer: 'HOVER:0:e1' };
      if (request.kind === 'GUARD' && request.action?.kind === 'HOVER')
        return { ...answer, answer: 'NO', ticket: undefined };
      if (request.kind === 'GUARD' && request.action?.kind === 'CLICK')
        return { ...answer, answer: 'UNCERTAIN', ticket: undefined };
      return answer;
    };
    await f.execute();
    const clicks = f.requests.filter((item) => item.kind === 'GUARD' && item.action?.kind === 'CLICK');
    // One ask per evidence level (0..3): there is no hover left to try instead.
    expect(clicks).toHaveLength(4);
    expect(f.browser.execute).not.toHaveBeenCalled();
  });

  it("gives the goal check the masked page structure and ranks rows naming the goal's expected facts", async () => {
    const f = await fixture();
    const tree = f.screens.A.frames[0]!.tree;
    tree.push(
      {
        role: 'grid',
        children: [
          {
            role: 'row',
            children: [
              { role: 'columnheader', name: 'Mã phòng' },
              { role: 'columnheader', name: 'Khách hàng' },
            ],
          },
          {
            role: 'row',
            children: [
              { role: 'gridcell', name: 'STD201' },
              { role: 'gridcell', name: 'Nguyễn Văn An' },
            ],
          },
        ],
      },
      // The guest's name titles the opened stay: the raw skeleton holds it, the model's structure must not.
      { role: 'dialog', name: 'Nguyễn Văn An', children: [{ role: 'button', name: 'Đóng', ref: 'e9' }] },
      ...Array.from({ length: 400 }, (_, index) => ({ role: 'heading', name: `Unrelated metric ${index}` })),
      { role: 'cell', name: 'Tình trạng buồng' },
    );
    await navigatePms({
      run: { ...run, expect: ['Mã phòng', 'Tình trạng buồng'], limits: { ...run.limits, maxSteps: 1 } },
      backend: f.backend,
      browser: f.browser,
      signal: f.controller.signal,
    });
    const goal = JSON.parse(f.requests.find((item) => item.kind === 'GOAL')!.context);
    expect(goal.structure.entries).toContain('columnheader:mã phòng');
    expect((await fingerprint(f.screens.A)).screen.skeleton).toContain('dialog>dialog:nguyễn văn an');
    expect(goal.structure.entries).toContain('dialog>dialog:');
    expect(JSON.stringify(goal.structure)).not.toMatch(/nguyễn|văn/iu);
    const names = goal.before.rows.map((item: { row: { name?: string } }) => item.row.name);
    expect(names).toContain('Tình trạng buồng');
    expect(goal.before.omitted).toBeGreaterThan(0);
    // Only the goal check gets the structure.
    expect(
      f.requests.filter((item) => item.kind !== 'GOAL').some((item) => 'structure' in JSON.parse(item.context)),
    ).toBe(false);
  });

  it('asks the reader again only once its action ran, and ends the reading at an action Guard will not approve', async () => {
    for (const guards of [['UNCERTAIN', 'UNCERTAIN', 'YES'], ['NO'], Array(4).fill('UNCERTAIN')]) {
      const f = await fixture();
      const answers = [...guards];
      const original = f.backend.decide;
      f.backend.decide = async (request, signal) => {
        const decision = await original(request, signal);
        if (request.kind !== 'GUARD' || request.source.state !== f.evidence.E!.state) return decision;
        const answer = answers.shift() ?? 'NO';
        return { ...decision, answer, ticket: answer === 'YES' ? decision.ticket : undefined };
      };
      // A reader that opens a record, then reads it: it holds what it opened between two calls.
      let ran = false;
      const execute = f.browser.execute;
      f.browser.execute = vi.fn(async (...args: Parameters<typeof execute>) => {
        if ((await f.browser.observe()) === f.screens.E) ran = true;
        return execute(...args);
      });
      const seen: boolean[] = [];
      const read = vi.fn(async () => {
        seen.push(ran);
        return seen.length === 1 ? { ...action, locator: learned(f.screens.E) } : undefined;
      });
      const result = await navigatePms({
        run,
        backend: f.backend,
        browser: f.browser,
        signal: f.controller.signal,
        read,
      });
      const onGoal = (kind: string) =>
        f.requests.filter((item) => item.kind === kind && item.source.state === f.evidence.E!.state).length;
      if (guards.at(-1) === 'YES') {
        expect(result.outcome).toBe('REACHED');
        expect(seen).toEqual([false, true]);
        // The unsure Guard was asked again about the same action; the goal was not checked again until it ran.
        expect(onGoal('GUARD')).toBe(3);
        expect(onGoal('GOAL')).toBe(2);
      } else {
        expect(result).toMatchObject({ outcome: 'UNAVAILABLE', code: 'NAVIGATION_READ_INCOMPLETE' });
        expect(seen).toEqual([false]);
        expect(onGoal('GUARD')).toBe(guards.length);
        expect(onGoal('GOAL')).toBe(1);
      }
    }
  });

  it('counts only the model calls the server charged', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    const describe = f.backend.describe;
    const kinds: string[] = [];
    // The server refuses every Guard without a model: those answers cost the run nothing.
    f.backend.decide = async (request, signal) => {
      kinds.push(request.kind);
      const result = await original(request, signal);
      return request.kind === 'GUARD' ? { ...result, answer: 'NO', ticket: undefined, charged: false } : result;
    };
    // Nor does a description the server already had.
    f.backend.describe = async (...args) => ({ ...(await describe(...args)), charged: false });
    const result = await f.execute();
    const guards = kinds.filter((kind) => kind === 'GUARD').length;
    expect(guards).toBeGreaterThan(0);
    expect(f.browser.execute).not.toHaveBeenCalled();
    expect(vi.mocked(describe).mock.calls.length).toBeGreaterThan(0);
    expect(result.modelCalls).toBe(kinds.length - guards);
  });
});

/** Records and controls of one screen; NavigationModelTest (backend) rebuilds the same descriptors. */
const records: BrowserObservation['frames'][number]['candidates'] = [
  {
    frameId: 0,
    ref: 'e1',
    role: 'generic',
    name: '',
    text: 'Sạch Phòng 101 Nguyễn An',
    ancestors: [
      { role: 'list', name: '' },
      { role: 'listitem', name: '' },
    ],
    attributes: { id: 'room-101' },
  },
  {
    frameId: 0,
    ref: 'e2',
    role: 'generic',
    name: '',
    text: 'Bẩn Phòng 102',
    ancestors: [
      { role: 'list', name: '' },
      { role: 'listitem', name: '' },
    ],
    attributes: { id: 'room-102' },
  },
  {
    frameId: 0,
    ref: 'e3',
    role: 'row',
    name: 'DP01 Nguyễn An',
    ancestors: [
      { role: 'grid', name: 'Đặt phòng' },
      { role: 'rowgroup', name: '' },
    ],
  },
  {
    frameId: 0,
    ref: 'e4',
    role: 'button',
    name: 'Xem',
    ancestors: [
      { role: 'grid', name: 'Đặt phòng' },
      { role: 'rowgroup', name: '' },
      { role: 'row', name: 'DP02 Trần Bình' },
      { role: 'cell', name: '' },
    ],
  },
  {
    frameId: 0,
    ref: 'e5',
    role: 'button',
    name: 'Tên khách',
    ancestors: [
      { role: 'grid', name: 'Đặt phòng' },
      { role: 'rowgroup', name: '' },
      { role: 'row', name: '' },
      { role: 'columnheader', name: 'Tên khách' },
    ],
  },
  { frameId: 0, ref: 'e6', role: 'button', name: 'Lưu', ancestors: [], attributes: { id: 'save' } },
];

describe('Semantic locator replay', () => {
  it('resolves by the strategies that still name one control and rejects legacy descriptors', async () => {
    const evidence = await fingerprint(observation('A'));
    expect(resolveCachedAction(action, evidence)?.ref).toBe('e1');
    // A regenerated CSS path alone does not lose a control that keeps its name.
    evidence.candidates[0]!.selector = ['#different'];
    expect(resolveCachedAction(action, evidence)?.ref).toBe('e1');
    evidence.candidates[0]!.selector = null;
    expect(resolveCachedAction(action, evidence)?.ref).toBe('e1');
    const legacy = JSON.stringify({ version: 'css-v1', selector: ['#next'], role: 'button', name: 'Open next screen' });
    expect(resolveCachedAction({ ...action, locator: legacy }, evidence)).toBeUndefined();
    expect(resolveCachedAction({ ...action, locator: '{' }, evidence)).toBeUndefined();
  });
  const evidenceOf = (tree: Array<Record<string, unknown> & { role: string }>): NavigationEvidence => ({
    state: 's',
    canonical: '{}',
    snapshot: JSON.stringify({ version: 'aria-semantic-v3', frames: [{ frameId: 0, url: '', tree }] }),
    screen: { id: 'x', route: '', skeleton: [] },
    candidates: [],
  });
  it('tells how a page shows a named control it cannot act on', () => {
    const next = JSON.stringify({
      version: 'target-v2',
      role: 'button',
      strategies: [['name', 'button', 'Trang sau']],
    });
    const shown = (...tree: Array<Record<string, unknown> & { role: string }>) => controlState(next, evidenceOf(tree));
    expect(shown({ role: 'button', name: 'Trang sau', disabled: true })).toBe('disabled');
    expect(shown({ role: 'button', name: 'Trang sau' })).toBe('enabled');
    expect(shown({ role: 'button', name: 'Trang sau', disabled: true }, { role: 'button', name: 'Trang sau' })).toBe(
      'enabled',
    );
    // Hidden, another role or another name is not the control.
    expect(shown({ role: 'button', name: 'Trang sau', ariaHidden: true }, { role: 'link', name: 'Trang sau' })).toBe(
      'absent',
    );
    expect(shown({ role: 'button', name: 'Trang trước' })).toBe('absent');
    // A descriptor without an accessible name cannot be looked for.
    const css = JSON.stringify({ version: 'target-v2', role: 'button', strategies: [['css', 'button', '#next']] });
    expect(controlState(css, evidenceOf([]))).toBeUndefined();
    // Without the page's snapshot nothing can be said.
    expect(controlState(next, { ...evidenceOf([]), snapshot: undefined })).toBeUndefined();
  });
  it('places an icon button among its unnamed siblings, disabled ones counted, and reads its state there', async () => {
    // A pager: first, previous, page numbers, next, last; the icon buttons have no name or text.
    const pager = (disabled: { first?: boolean; next?: boolean }, pages: string[]) => [
      {
        role: 'generic',
        children: [
          { role: 'button', ref: 'p1', ...(disabled.first ? { disabled: true } : {}) },
          { role: 'button', ref: 'p2', ...(disabled.first ? { disabled: true } : {}) },
          ...pages.map((page, at) => ({ role: 'button', name: page, ref: `n${at}` })),
          { role: 'button', ref: 'p3', ...(disabled.next ? { disabled: true } : {}) },
          { role: 'button', ref: 'p4', ...(disabled.next ? { disabled: true } : {}) },
        ],
      },
      { role: 'banner', children: [{ role: 'button', ref: 'h1' }] },
    ];
    const observe = (tree: ReturnType<typeof pager>, candidates: BrowserCandidate[]): BrowserObservation => ({
      frames: [{ frameId: 0, url: 'https://pms.test/list', documentId: 'd', revision: 1, tree, candidates }],
    });
    const button = (ref: string, ancestors = [{ role: 'generic', name: '' }]): BrowserCandidate => ({
      frameId: 0,
      ref,
      role: 'button',
      name: '',
      ancestors,
    });
    const first = await fingerprint(
      observe(pager({ first: true }, ['1', '2']), [button('n0'), button('n1'), button('p3'), button('p4')]),
    );
    expect(first.candidates.find((item) => item.ref === 'p3')?.place).toBe('3/4');
    const locator = screenLocators(first.candidates)(first.candidates.find((item) => item.ref === 'p3')!);
    expect(JSON.parse(locator).strategies).toEqual([['place', 'button', '3/4', 'generic:']]);
    expect(learnableAction({ kind: 'CLICK', frameId: 0, ref: 'p3', locator }, first)).toBe(true);
    // Three pages later the page numbers changed and the first two buttons are enabled: the place still holds.
    const middle = await fingerprint(
      observe(pager({}, ['1', '2', '3']), [
        button('p1'),
        button('p2'),
        button('n0'),
        button('n1'),
        button('n2'),
        button('p3'),
        button('p4'),
      ]),
    );
    expect(resolveCachedAction({ kind: 'CLICK', frameId: 0, ref: 'x', locator }, middle)?.ref).toBe('p3');
    expect(controlState(locator, middle)).toBe('enabled');
    // The last page disables it: the list ends there.
    const last = await fingerprint(
      observe(pager({ next: true }, ['1', '2']), [button('p1'), button('p2'), button('n0'), button('n1')]),
    );
    expect(resolveCachedAction({ kind: 'CLICK', frameId: 0, ref: 'x', locator }, last)).toBeUndefined();
    expect(controlState(locator, last)).toBe('disabled');
    // A place the page does not show is not the button's absence: nothing can be said.
    const gone = await fingerprint(
      observe([{ role: 'generic', children: [] }, pager({}, [])[1]!], [button('h1', [{ role: 'banner', name: '' }])]),
    );
    expect(controlState(locator, gone)).toBeUndefined();
  });
  it('ignores counters in names and keeps only strategies unique on the learning screen', async () => {
    const raw = observation('Rooms');
    raw.frames[0]!.candidates = [
      { frameId: 0, ref: 'e1', role: 'tab', name: 'Đang sử dụng (3)', ancestors: [], attributes: { id: 'tab-used' } },
      { frameId: 0, ref: 'e2', role: 'tab', name: 'Sắp đến (12)', ancestors: [], attributes: { id: 'tab-soon' } },
      { frameId: 0, ref: 'e3', role: 'link', name: 'Sắp đến (12)', ancestors: [] },
    ];
    const locator = learned(raw);
    expect(JSON.parse(locator).strategies).toEqual([
      ['name', 'tab', 'Đang sử dụng (#)'],
      ['attr', 'tab', 'id', 'tab-used'],
      ['scoped', 'tab', 'Đang sử dụng (#)', ''],
    ]);
    const later = structuredClone(raw);
    later.frames[0]!.candidates[0]!.name = 'Đang sử dụng (4)';
    later.frames[0]!.candidates[0]!.ref = 'e9';
    const evidence = await fingerprint(later);
    expect(resolveCachedAction({ ...action, locator }, evidence)?.ref).toBe('e9');
  });
  it('treats strategies that name different controls as drift, never a guess', async () => {
    const raw = observation('Rooms');
    raw.frames[0]!.candidates = [
      { frameId: 0, ref: 'e1', role: 'button', name: 'Lưu', ancestors: [], attributes: { id: 'save' } },
      { frameId: 0, ref: 'e2', role: 'button', name: 'Hủy', ancestors: [], attributes: { id: 'cancel' } },
    ];
    const locator = learned(raw);
    const swapped = structuredClone(raw);
    swapped.frames[0]!.candidates[1]!.attributes = { id: 'save' };
    swapped.frames[0]!.candidates[0]!.attributes = { id: 'cancel' };
    expect(resolveCachedAction({ ...action, locator }, await fingerprint(swapped))).toBeUndefined();
    const renamed = structuredClone(raw);
    renamed.frames[0]!.candidates[0]!.name = 'Lưu lại';
    expect(resolveCachedAction({ ...action, locator }, await fingerprint(renamed))?.ref).toBe('e1');
    const role = structuredClone(raw);
    role.frames[0]!.candidates[0]!.role = 'link';
    expect(resolveCachedAction({ ...action, locator }, await fingerprint(role))).toBeUndefined();
  });
  it('executes and judges live-only controls without saving a reusable edge', async () => {
    const f = await fixture(undefined, false);
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.backend.learn).not.toHaveBeenCalled();
    expect(f.requests.filter((request) => request.kind === 'GUARD')).toHaveLength(2);
    expect(f.requests.filter((request) => request.kind === 'JUDGE')).toHaveLength(2);
  });
  it('rejects missing, ambiguous and legacy ref-only cache entries', async () => {
    const evidence = await fingerprint(observation('A', 'e77'));
    expect(resolveCachedAction(action, evidence)?.ref).toBe('e77');
    expect(resolveCachedAction({ ...action, locator: undefined }, evidence)).toBeUndefined();
    expect(resolveCachedAction(action, { ...evidence, candidates: [] })).toBeUndefined();
    expect(
      resolveCachedAction(action, {
        ...evidence,
        candidates: [...evidence.candidates, { ...evidence.candidates[0]!, ref: 'e78' }],
      }),
    ).toBeUndefined();
    expect(
      resolveCachedAction(action, { ...evidence, candidates: [{ ...evidence.candidates[0]!, name: 'Delete' }] }),
    ).toBeUndefined();
  });
  it('scopes identical names by ancestors and never selects an arbitrary duplicate', async () => {
    const evidence = await fingerprint(observation('A'));
    const scoped = {
      ...evidence.candidates[0]!,
      ref: 'e2',
      selector: null,
      ancestors: [{ role: 'dialog', name: 'Guest details' }],
    };
    evidence.candidates.push(scoped);
    const locator = screenLocators(evidence.candidates)(scoped);
    expect(JSON.parse(locator).strategies).toEqual([
      ['scoped', 'button', 'Open next screen', '', 'dialog:Guest details'],
    ]);
    expect(resolveCachedAction({ ...action, locator }, evidence)?.ref).toBe('e2');
    const twins = { ...evidence, candidates: [...evidence.candidates, { ...scoped, ref: 'e3' }] };
    expect(resolveCachedAction({ ...action, locator }, twins)).toBeUndefined();
  });
  it('keeps records by structure only and resolves them with the record key of the run', async () => {
    const raw = observation('Rooms');
    raw.frames[0]!.candidates = records;
    const evidence = await fingerprint(raw);
    const locators = screenLocators(evidence.candidates);
    const card = locators(evidence.candidates[0]!);
    expect(card).toBe(
      '{"role":"generic","strategies":[["record","generic","list>listitem","id=room-#"]],"version":"target-v2"}',
    );
    expect(card).not.toMatch(/Nguyễn|101|Sạch/u);
    expect(JSON.parse(locators(evidence.candidates[2]!)).strategies).toEqual([['record', 'row', 'grid>rowgroup']]);
    expect(JSON.parse(locators(evidence.candidates[3]!)).strategies).toEqual([
      ['record', 'button', 'grid>rowgroup>row>cell'],
    ]);
    // A column header and a single item with an id are the PMS's own controls.
    expect(JSON.parse(locators(evidence.candidates[4]!)).strategies[0]).toEqual(['name', 'button', 'Tên khách']);
    expect(JSON.parse(locators(evidence.candidates[5]!)).strategies).toContainEqual(['attr', 'button', 'id', 'save']);
    const open = { kind: 'CLICK' as const, frameId: 0, ref: 'e1', locator: card };
    expect(learnableAction(open, evidence)).toBe(true);
    expect(learnableAction({ ...open, ref: 'e5' }, evidence)).toBe(false);
    expect(resolveCachedAction(open, evidence)).toBeUndefined();
    expect(resolveCachedAction(open, evidence, '101')?.ref).toBe('e1');
    expect(resolveCachedAction(open, evidence, ' 102 ')?.ref).toBe('e2');
    // A whole word only, and never one of several records.
    expect(resolveCachedAction(open, evidence, '10')).toBeUndefined();
    expect(resolveCachedAction(open, evidence, 'phòng')).toBeUndefined();
    const row = { ...open, ref: 'e4', locator: locators(evidence.candidates[3]!) };
    expect(resolveCachedAction(row, evidence, 'dp02')?.ref).toBe('e4');
    expect(resolveCachedAction(row, evidence, 'DP01')).toBeUndefined();
    // Another day: other guests, statuses and ids of the same structure.
    const later = structuredClone(raw);
    later.frames[0]!.candidates[0]!.text = 'Bẩn Phòng 101';
    later.frames[0]!.candidates[0]!.attributes = { id: 'room-907' };
    later.frames[0]!.candidates[0]!.ref = 'e9';
    expect(resolveCachedAction(open, await fingerprint(later), '101')?.ref).toBe('e9');
    later.frames[0]!.candidates[0]!.ancestors = [{ role: 'list', name: '' }];
    expect(resolveCachedAction(open, await fingerprint(later), '101')).toBeUndefined();
  });
  it('preserves selected expanded disabled and hierarchy changes in the state', async () => {
    const source = observation('A');
    const before = await fingerprint(source);
    for (const property of ['selected', 'expanded', 'disabled']) {
      const changed = structuredClone(source);
      changed.frames[0]!.tree[1] = { ...(changed.frames[0]!.tree[1] as object), [property]: true } as never;
      expect((await fingerprint(changed)).state).not.toBe(before.state);
    }
  });
  it('replays two learned transitions with changed refs without Explorer', async () => {
    const a = await fingerprint(observation('A'));
    const b = await fingerprint(observation('B'));
    const e = await fingerprint(observation('E'));
    const f = await fixture({
      nodes: [a, b, e].map((item) => node(item.screen.id, 'Known screen')),
      edges: [
        { source: a.screen.id, target: b.screen.id, action },
        { source: b.screen.id, target: e.screen.id, action },
      ],
    });
    Object.assign(f.screens.A, observation('A', 'e101'));
    Object.assign(f.screens.B, observation('B', 'e202'));
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.browser.execute.mock.calls.map(([action]) => action.ref)).toEqual(['e101', 'e202']);
    expect(f.requests.filter((request) => request.kind === 'EXPLORE')).toHaveLength(0);
    expect(f.requests.filter((request) => request.kind === 'GUARD')).toHaveLength(2);
    expect(f.requests.filter((request) => request.kind === 'JUDGE')).toHaveLength(2);
  });
  it('runs the approved action when only live figures changed during Guard', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    let drifted = false;
    let approval: string | undefined;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      if (request.kind === 'GUARD' && !drifted) {
        drifted = true;
        approval = answer.ticket ?? undefined;
        // A dashboard refreshing its numbers: the page hash moves, the screen and the control do not.
        f.screens.A.frames[0]!.tree.push({ role: 'generic', text: 'Revenue 2' });
      }
      return answer;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.browser.execute.mock.calls.map(([item]) => item.ref)).toEqual(['e1', 'e1']);
    expect((await fingerprint(f.screens.A)).screen.id).toBe(f.evidence.A!.screen.id);
    expect((await fingerprint(f.screens.A)).state).not.toBe(f.evidence.A!.state);
    // One Guard per executed action: the drift cost no second question, and the Judge reads the Guard's evidence.
    expect(f.requests.filter((request) => request.kind === 'GUARD')).toHaveLength(2);
    const judge = f.requests.find((request) => request.kind === 'JUDGE')!;
    expect(judge.source.state).toBe(f.evidence.A!.state);
    expect(approval).toBeDefined();
    expect(judge.ticket).toBe(approval);
    expect(f.browser.execute.mock.calls[0]![2]).toBe(approval);
  });
  it('keeps the revealed controls first when a stale decision is dropped on the same screen', async () => {
    const f = await fixture();
    const child = { frameId: 0, ref: 'e2', role: 'link', name: 'Child screen', ancestors: [] };
    f.screens.B.frames[0]!.candidates.push(child);
    f.screens.B.frames[0]!.tree.push({ role: 'link', name: child.name, ref: child.ref });
    const original = f.backend.decide;
    let reloaded = false;
    f.backend.decide = async (request, signal) => {
      const answer = await original(request, signal);
      if (request.kind === 'GUARD' && request.action?.ref === 'e2' && !reloaded) {
        reloaded = true;
        // The page reloads (a new document) and its figures move: the approval no longer holds.
        const frames = structuredClone(f.screens.B.frames);
        frames[0]!.documentId = 'reloaded';
        frames[0]!.tree.push({ role: 'generic', text: 'Revenue 2' });
        f.screens.B.frames = frames;
      }
      return answer;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    const explores = f.requests.filter((request) => request.kind === 'EXPLORE');
    // The second ask on B is for the same page after a reload: its revealed control is still offered first.
    expect(explores[1]!.choices[0]!.id).toBe('CLICK:0:e2');
    expect(explores[2]!.choices[0]!.id).toBe('CLICK:0:e2');
  });
  it('requires fresh approval if the document or ref changes during Guard', async () => {
    const f = await fixture();
    const original = f.backend.decide;
    let changed = false;
    f.backend.decide = async (request) => {
      const result = await original(request, f.controller.signal);
      if (request.kind === 'GUARD' && !changed) {
        changed = true;
        Object.assign(f.screens.A, observation('A', 'e99'));
        f.screens.A.frames[0]!.documentId = 'reloaded';
      }
      return result;
    };
    expect((await f.execute()).outcome).toBe('REACHED');
    expect(f.browser.execute.mock.calls[0]![0].ref).toBe('e99');
    expect(f.requests.filter((request) => request.kind === 'GUARD')).toHaveLength(3);
    expect(f.backend.finish).toHaveBeenCalledWith('REACHED', [
      { kind: 'STALE_AFTER_GUARD', reason: 'DOCUMENT_CHANGED', source: f.evidence.A!.state, action: 'CLICK:0:e1' },
    ]);
  });
  it('tells a changed control from a missing one when the approval no longer holds', async () => {
    for (const [reason, change] of [
      ['TARGET_CHANGED', (candidate: BrowserCandidate) => ({ ...candidate, selector: ['#moved'] })],
      ['TARGET_MISSING', () => undefined],
    ] as const) {
      const f = await fixture();
      const original = f.backend.decide;
      let changed = false;
      f.backend.decide = async (request, signal) => {
        const result = await original(request, signal);
        if (request.kind === 'GUARD' && !changed) {
          changed = true;
          // The same document and screen, the control gone or rebuilt.
          const frames = structuredClone(f.screens.A.frames);
          frames[0]!.candidates = frames[0]!.candidates.flatMap((candidate) => change(candidate) ?? []);
          f.screens.A.frames = frames;
        }
        return result;
      };
      await f.execute();
      expect(f.backend.finish).toHaveBeenCalledWith(expect.any(String), [
        { kind: 'STALE_AFTER_GUARD', reason, source: f.evidence.A!.state, action: 'CLICK:0:e1' },
      ]);
    }
  });
  it('records why an approved action could not run, by its code and never by its text', async () => {
    for (const [message, reason] of [
      ['NAVIGATION_TARGET_COVERED', 'NAVIGATION_TARGET_COVERED'],
      ['Click intercepted by Nguyen Van A 0912345678', 'UNKNOWN'],
    ] as const) {
      const f = await fixture();
      f.browser.execute = vi.fn(async () => {
        throw new Error(message);
      });
      expect((await f.execute()).outcome).toBe('EXHAUSTED');
      // The click and then the hover of the only control both failed.
      expect(f.backend.finish).toHaveBeenCalledWith('EXHAUSTED', [
        { kind: 'EXECUTION_FAILED', reason, source: f.evidence.A!.state, action: 'CLICK:0:e1' },
        { kind: 'EXECUTION_FAILED', reason, source: f.evidence.A!.state, action: 'HOVER:0:e1' },
      ]);
    }
  });
  it('reports at most the first fifty interruptions of a run', async () => {
    const f = await fixture();
    const controls = Array.from({ length: 40 }, (_, index) => `e${index + 1}`);
    Object.assign(f.screens.A, {
      frames: [
        {
          ...f.screens.A.frames[0]!,
          tree: controls.map((ref) => ({ role: 'button', name: `Open ${ref}`, ref })),
          candidates: controls.map((ref) => ({
            frameId: 0,
            ref,
            role: 'button',
            name: `Open ${ref}`,
            ancestors: [],
            selector: [`#${ref}`],
          })),
        },
      ],
    });
    f.browser.execute = vi.fn(async () => {
      throw new Error('NAVIGATION_NOT_ACTIONABLE');
    });
    const limits = { ...run.limits, maxSteps: 200, maxRunSteps: 200, maxModelCalls: 800, maxObservations: 800 };
    const result = await navigatePms({
      run: { ...run, limits },
      backend: f.backend,
      browser: f.browser,
      signal: f.controller.signal,
    });
    // Eighty controls (click and hover of each) failed to run; the server is told of the first fifty.
    expect(f.browser.execute.mock.calls.length).toBeGreaterThan(50);
    const [outcome, reported] = vi.mocked(f.backend.finish).mock.calls[0]!;
    expect(outcome).toBe(result.outcome);
    expect(reported).toHaveLength(50);
    expect(reported[0]).toMatchObject({ action: 'CLICK:0:e1' });
  });
});

describe('Screen signature', () => {
  const page = (url: string, tree: unknown[], extra: BrowserObservation['frames'] = []): BrowserObservation => ({
    frames: [{ frameId: 0, url, documentId: 'doc', revision: 1, tree: tree as never, candidates: [] }, ...extra],
  });
  const rooms = (minutes: number, chat: boolean) =>
    page(
      `https://pms.example/shop-${minutes}/p/rooms?filter=${minutes}#/list?sort=asc`,
      [
        { role: 'heading', level: 1, name: 'Phòng (12)' },
        { role: 'tab', name: `Đang sử dụng (${minutes})`, selected: true },
        { role: 'tab', name: 'Trống' },
        { role: 'columnheader', name: 'Tên phòng' },
        { role: 'alert', name: `Cập nhật ${minutes} phút trước` },
        ...['P101', 'P102', 'P103'].map((room) => ({ role: 'heading', level: 4, name: `Phòng ${room} Executive` })),
        { role: 'row', children: [{ role: 'heading', level: 2, name: 'Nguyễn Văn A' }] },
        { role: 'timer', name: `${minutes}:00` },
      ],
      chat
        ? [
            {
              frameId: 7,
              url: 'https://chat.example',
              documentId: 'out-of-scope',
              revision: 0,
              tree: [{ role: 'iframe', name: 'https://chat.example', unavailable: 'CROSS_ORIGIN_FRAME' }],
              candidates: [],
            },
          ]
        : [],
    );

  it('names the route and structure, not timers, counters, records or support widgets', async () => {
    const first = await fingerprint(rooms(12, false));
    const later = await fingerprint(rooms(47, true));
    expect(later.state).not.toBe(first.state);
    expect(later.screen).toEqual(first.screen);
    expect(first.screen.route).toBe('/:id/p/rooms#/list');
    expect(first.screen.skeleton).toEqual([
      'columnheader:tên phòng',
      'heading1:phòng',
      'headings4:phòng executive',
      'selected-tab:đang sử dụng',
      'tab:trống',
      'tab:đang sử dụng',
    ]);
  });

  it('separates dialogs, selected tabs, tables and routes', async () => {
    const base = await fingerprint(rooms(12, false));
    const dialog = rooms(12, false);
    dialog.frames[0]!.tree.push({
      role: 'dialog',
      name: 'Chi tiết phòng',
      children: [
        { role: 'heading', level: 3, name: 'Superior' },
        { role: 'button', name: 'Đóng' },
      ],
    } as never);
    const tab = rooms(12, false);
    tab.frames[0]!.tree[1] = { role: 'tab', name: 'Đang sử dụng (12)' };
    tab.frames[0]!.tree[2] = { role: 'tab', name: 'Trống', selected: true };
    const table = rooms(12, false);
    table.frames[0]!.tree[3] = { role: 'columnheader', name: 'Loại phòng' };
    const route = rooms(12, false);
    route.frames[0]!.url = 'https://pms.example/shop/p/room-types';
    const ids = await Promise.all([dialog, tab, table, route].map(async (item) => (await fingerprint(item)).screen));
    expect(new Set([base.screen.id, ...ids.map((item) => item.id)]).size).toBe(5);
    expect(ids[0]!.skeleton).toContain('dialog>dialog:chi tiết phòng');
    // The dialog's heading titles the record it opened (a room type): one screen for every room.
    expect(ids[0]!.skeleton.join()).not.toMatch(/superior/u);
    // A dialog without controls is a notice and a live region is transient: neither names a screen.
    const notice = rooms(12, false);
    notice.frames[0]!.tree.push(
      { role: 'alertdialog', name: 'Trình duyệt đang chặn thông báo' } as never,
      { role: 'dialog', name: 'Chi tiết phòng', children: [{ role: 'alert', name: 'Đã lưu' }] } as never,
    );
    expect((await fingerprint(notice)).screen).toEqual(base.screen);
  });

  it('locates a known screen by identity, else by one close skeleton on the same route', async () => {
    const known = (await fingerprint(rooms(12, false))).screen;
    const stored = { screen: known.id, route: known.route, skeleton: known.skeleton, description: 'Rooms' };
    expect(locateScreen(known, [stored])).toBe(stored);
    const banner = { ...known, id: 'x'.repeat(64), skeleton: [...known.skeleton, 'heading2:khuyến mãi'] };
    expect(locateScreen(banner, [stored])).toBe(stored);
    expect(locateScreen({ ...banner, route: '/:id/p/orders' }, [stored])).toBeUndefined();
    expect(locateScreen({ ...banner, skeleton: ['tab:trống'] }, [stored])).toBeUndefined();
    const twin = { ...stored, screen: 'y'.repeat(64) };
    expect(locateScreen(banner, [stored, twin])).toBeUndefined();
    // An overlay (held hover menu, open dialog) is never the screen under it.
    const menu = { ...known, id: 'z'.repeat(64), skeleton: [...known.skeleton, 'hover:button:menu'] };
    expect(locateScreen(menu, [stored])).toBeUndefined();
    const stack = { ...stored, screen: menu.id, skeleton: menu.skeleton };
    expect(
      locateScreen({ ...menu, id: 'w'.repeat(64), skeleton: [...menu.skeleton, 'heading2:khuyến mãi'] }, [
        stored,
        stack,
      ]),
    ).toBe(stack);
    const dialog = { ...known, id: 'v'.repeat(64), skeleton: [...known.skeleton, 'dialog>dialog:chi tiết'] };
    expect(locateScreen(dialog, [stored])).toBeUndefined();
  });

  it('names a held hover menu and repeated card groups as structure, never record data', async () => {
    const menu = rooms(12, false);
    menu.frames[0]!.tree.push(
      { role: 'button', name: 'Thêm (2)', hovered: true } as never,
      { role: 'row', hovered: true, children: [{ role: 'cell', name: 'Nguyễn Văn A' }] } as never,
    );
    const skeleton = (await fingerprint(menu)).screen.skeleton;
    expect(skeleton).toContain('hover:button:thêm');
    expect(skeleton).toContain('hover:row');
    expect(skeleton.join()).not.toMatch(/nguyễn/u);
    const floors = page('https://pms.example/pos/#/map', [
      ...['Tầng 2-3 (4)', 'Tầng 4-5 (4)', 'Tầng 6 (4)'].map((name) => ({ role: 'heading', level: 2, name })),
      ...['Khách SCOJ', 'Standard', 'Deluxe'].map((name) => ({ role: 'heading', level: 4, name })),
    ]);
    expect((await fingerprint(floors)).screen.skeleton).toEqual(['headings2:tầng', 'headings4:']);
  });

  it("keeps a record opened in its table on its list's screen: the cell's tabs and tables are the record's", async () => {
    const list = rooms(12, false);
    const opened = rooms(12, false);
    opened.frames[0]!.tree.push({
      role: 'grid',
      children: [
        { role: 'row', children: [{ role: 'columnheader', name: 'Tên hạng phòng' }] },
        { role: 'row', children: [{ role: 'gridcell', name: 'Standard' }] },
      ],
    } as never);
    list.frames[0]!.tree.push(structuredClone(opened.frames[0]!.tree.at(-1)) as never);
    // The detail a row opens: one cell holding the record's own tabs, a region and a price table.
    (opened.frames[0]!.tree.at(-1) as { children: unknown[] }).children.push({
      role: 'row',
      children: [
        {
          role: 'gridcell',
          children: [
            { role: 'tablist', children: [{ role: 'tab', name: 'Tổng quan', selected: true }] },
            { role: 'region', name: 'Giá' },
            { role: 'table', children: [{ role: 'row', children: [{ role: 'columnheader', name: 'Giá cơ sở' }] }] },
          ],
        },
      ],
    });
    const [before, after] = [await fingerprint(list), await fingerprint(opened)];
    expect(after.state).not.toBe(before.state);
    expect(after.screen).toEqual(before.screen);
    expect(before.screen.skeleton).toContain('columnheader:tên hạng phòng');
  });

  it('keeps route identifiers and query data out of the route', () => {
    expect(screenRoute('https://pms.example/mhql/abc-123/p/orders?x=1')).toBe('/mhql/:id/p/orders');
    expect(screenRoute('https://pms.example/pos/#/reservation?id=9')).toBe('/pos/#/reservation');
    expect(screenRoute('https://pms.example')).toBe('/');
    expect(screenText('Phòng 101 – Đang ở (3)')).toBe('phòng đang ở');
  });
});

// Same observation, screen and target as NavigationModelTest (backend): both sides must agree byte for byte.
describe('Cross-language vector', () => {
  const vector: BrowserObservation = {
    frames: [
      {
        frameId: 0,
        url: 'https://pms.example/shop-12/p/rooms#/list',
        documentId: 'doc',
        revision: 1,
        tree: [
          { role: 'heading', level: 1, name: 'Phòng (12)' },
          { role: 'tab', name: 'Đang sử dụng (3)', selected: true, ref: 'e1' },
          { role: 'tab', name: 'Trống', ref: 'e2', hovered: true },
          { role: 'alert', name: 'Đã lưu' },
          {
            role: 'dialog',
            name: 'Chi tiết',
            children: [
              { role: 'heading', level: 3, name: 'Khách' },
              { role: 'button', name: 'Đóng' },
            ],
          },
          { role: 'alertdialog', name: 'Trình duyệt đang chặn thông báo' },
        ],
        candidates: [
          {
            frameId: 0,
            ref: 'e1',
            role: 'tab',
            name: 'Đang sử dụng (3)',
            ancestors: [],
            attributes: { id: 'tab-used' },
          },
          { frameId: 0, ref: 'e2', role: 'tab', name: 'Trống', ancestors: [], selector: ['#empty'] },
        ],
      },
    ],
  };
  it('produces the screen id and target descriptor the backend recomputes', async () => {
    const evidence = await fingerprint(vector);
    expect(evidence.snapshot).toBe(
      '{"frames":[{"frameId":0,"tree":[{"level":1,"name":"Phòng (12)","role":"heading"},' +
        '{"name":"Đang sử dụng (3)","ref":"e1","role":"tab","selected":true},{"hovered":true,"name":"Trống","ref":"e2","role":"tab"},' +
        '{"name":"Đã lưu","role":"alert"},{"children":[{"level":3,"name":"Khách","role":"heading"},' +
        '{"name":"Đóng","role":"button"}],"name":"Chi tiết","role":"dialog"},' +
        '{"name":"Trình duyệt đang chặn thông báo","role":"alertdialog"}],' +
        '"url":"https://pms.example/shop-12/p/rooms#/list"}],"version":"aria-semantic-v3"}',
    );
    expect(evidence.screen).toEqual({
      id: '17502e127656c9bce39c4654d5c3554da7c981f95751a4d19afa90c5e7c4c802',
      route: '/:id/p/rooms#/list',
      skeleton: [
        'dialog>dialog:chi tiết',
        'heading1:phòng',
        'hover:tab:trống',
        'selected-tab:đang sử dụng',
        'tab:trống',
        'tab:đang sử dụng',
      ],
    });
    expect(learned(vector)).toBe(
      '{"role":"tab","strategies":[["name","tab","Đang sử dụng (#)"],["attr","tab","id","tab-used"],' +
        '["scoped","tab","Đang sử dụng (#)",""]],"version":"target-v2"}',
    );
    expect(learned(vector, 1)).toBe(
      '{"role":"tab","strategies":[["name","tab","Trống"],["scoped","tab","Trống",""],["css","tab","#empty"]],' +
        '"version":"target-v2"}',
    );
  });
});

describe('Model privacy', () => {
  // Same page as the backend's privacy vector (NavigationModelTest): person and shop data go,
  // room numbers, statuses, amounts and UI words stay, also when a name is spelled like UI text.
  const page: BrowserObservation = {
    frames: [
      {
        frameId: 0,
        url: 'https://pms.example/hoa-mai/reception',
        documentId: 'doc',
        revision: 1,
        candidates: [],
        tree: [
          { role: 'heading', level: 1, name: 'Sơ đồ phòng' },
          { role: 'link', name: 'Lễ tân', ref: 'e1', url: '/hoa-mai/bookings' },
          { role: 'link', name: 'Khách hàng', ref: 'e2', url: '/hoa-mai/customers' },
          { role: 'link', name: 'Nhân viên', ref: 'e3', url: '/hoa-mai/staff' },
          { role: 'textbox', name: '', placeholder: 'Tìm khách hàng', text: 'Lê Thị Hoa', ref: 'e4' },
          { role: 'listbox', children: [{ role: 'option', name: 'Sạch', ref: 'e5' }] },
          { role: 'generic', text: 'Khách sạn Hoa Mai' },
          {
            role: 'grid',
            children: [
              {
                role: 'row',
                children: [
                  { role: 'columnheader', name: 'Phòng' },
                  { role: 'columnheader', name: 'Khách hàng \ue9d4' },
                  { role: 'columnheader', name: 'Người đặt' },
                  { role: 'columnheader', name: 'Trạng thái' },
                ],
              },
              {
                role: 'row',
                name: 'STD203 Nguyễn Văn An Trần Thị Bình Đang ở',
                children: [
                  { role: 'gridcell', name: 'STD203' },
                  { role: 'gridcell', name: 'Nguyễn Văn An' },
                  { role: 'gridcell', children: [{ role: 'link', name: 'Trần Thị Bình', ref: 'e6' }] },
                  { role: 'gridcell', name: 'Đang ở' },
                ],
              },
              {
                role: 'row',
                name: 'STD204 Sạch Lễ Tân Trống',
                children: [
                  { role: 'gridcell', name: 'STD204' },
                  { role: 'gridcell', children: [{ role: 'link', name: 'Sạch', ref: 'e7' }] },
                  { role: 'gridcell', name: 'Lễ Tân' },
                  { role: 'gridcell', name: 'Trống' },
                ],
              },
            ],
          },
          {
            role: 'generic',
            children: [
              { role: 'heading', level: 4, name: 'Phạm Minh Đức' },
              { role: 'generic', text: '0912 345 678' },
            ],
          },
          {
            role: 'generic',
            children: [
              { role: 'generic', text: 'Thông tin' },
              { role: 'generic', text: '0987654321' },
            ],
          },
          {
            role: 'generic',
            children: [
              { role: 'generic', text: 'Khách hàng:' },
              {
                role: 'generic',
                children: [
                  { role: 'generic', cursor: 'pointer', name: 'Đỗ Quang Huy' },
                  { role: 'button', name: 'Thêm khách', ref: 'e8' },
                ],
              },
            ],
          },
          { role: 'generic', text: 'Vũ Thị Mai - 0901234567' },
          'Hoàng Văn Nam vừa tạo hóa đơn với giá trị 1.500.000 đ lúc 14:30 03/11/2026',
          'Sđt 0912 345 678, CCCD 001203004567, an.nguyen@mail.vn, hộ chiếu B1234567',
        ],
      },
    ],
  };
  it('hides people, numbers and the shop slug but keeps rooms, statuses, amounts and UI words', async () => {
    const evidence = await fingerprint(page);
    const privacy = modelPrivacy(evidence);
    expect(privacy.values.map(({ value, inside, exact }) => [value, inside, exact])).toEqual([
      ['Hoàng Văn Nam', true, true],
      ['Nguyễn Văn An', true, true],
      ['Phạm Minh Đức', true, true],
      ['Trần Thị Bình', true, true],
      ['Đỗ Quang Huy', true, true],
      ['Lê Thị Hoa', true, true],
      ['Vũ Thị Mai', true, true],
      ['hoa-mai', true, true],
      ['Lễ Tân', true, true],
      // A guest named like the status option: removed in its own cell and row only.
      ['Sạch', false, false],
    ]);
    const masked = maskModelInput(evidence.canonical, privacy);
    expect(masked).toBe(
      '{"frames":[{"tree":[{"level":1,"name":"Sơ đồ phòng","role":"heading"},' +
        '{"name":"Lễ tân","role":"link","url":"/•/bookings"},' +
        '{"name":"Khách hàng","role":"link","url":"/•/customers"},' +
        '{"name":"Nhân viên","role":"link","url":"/•/staff"},' +
        '{"name":"","placeholder":"Tìm khách hàng","role":"textbox","text":"•"},' +
        '{"children":[{"name":"Sạch","role":"option"}],"role":"listbox"},' +
        '{"role":"generic","text":"Khách sạn Hoa Mai"},' +
        '{"children":[{"children":[{"name":"Phòng","role":"columnheader"},' +
        '{"name":"Khách hàng \ue9d4","role":"columnheader"},{"name":"Người đặt","role":"columnheader"},' +
        '{"name":"Trạng thái","role":"columnheader"}],"role":"row"},' +
        '{"children":[{"name":"STD203","role":"gridcell"},{"name":"•","role":"gridcell"},' +
        '{"children":[{"name":"•","role":"link"}],"role":"gridcell"},' +
        '{"name":"Đang ở","role":"gridcell"}],"name":"STD203 • • Đang ở","role":"row"},' +
        '{"children":[{"name":"STD204","role":"gridcell"},' +
        '{"children":[{"name":"•","role":"link"}],"role":"gridcell"},{"name":"•","role":"gridcell"},' +
        '{"name":"Trống","role":"gridcell"}],"name":"STD204 • • Trống","role":"row"}],"role":"grid"},' +
        '{"children":[{"level":4,"name":"•","role":"heading"},' +
        '{"role":"generic","text":"#"}],"role":"generic"},{"children":[{"role":"generic","text":"Thông tin"},' +
        '{"role":"generic","text":"#"}],"role":"generic"},' +
        '{"children":[{"role":"generic","text":"Khách hàng:"},' +
        '{"children":[{"cursor":"pointer","name":"•","role":"generic"},' +
        '{"name":"Thêm khách","role":"button"}],"role":"generic"}],"role":"generic"},' +
        '{"role":"generic","text":"• - #"},"• vừa tạo hóa đơn với giá trị 1.500.000 đ lúc 14:30 03/11/2026","Sđt #, CCCD #, #, hộ chiếu #"],"url":"https://pms.example/•/reception"}],"version":"aria-semantic-v3"}',
    );
    expect(maskModelInput(masked, privacy)).toBe(masked);
    expect(maskModelText('Nguyễn Văn An 0912345678', privacy)).toBe('• #');
    // A guest link's own name leaves the rows it sits in (the server's action element).
    const renamed = structuredClone(page);
    const row = (renamed.frames[0]!.tree[7] as { children: Array<{ name?: string; children: unknown[] }> })
      .children[1]!;
    row.name = 'STD203 Nguyễn Văn An Hoa Đang ở';
    row.children[2] = { role: 'gridcell', children: [{ role: 'link', name: 'Hoa', ref: 'e6' }] };
    const guest = { role: 'link', name: 'Hoa', text: '', url: '', ancestors: [{ role: 'row', name: 'STD101 Hoa' }] };
    expect(JSON.stringify(maskModelJson(guest, modelPrivacy(await fingerprint(renamed))))).toBe(
      '{"role":"link","name":"•","text":"","url":"","ancestors":[{"role":"row","name":"STD101 •"}]}',
    );
  });
  it('keeps identifiers, the goal and model-written descriptions in a context', async () => {
    const privacy = modelPrivacy(await fingerprint(page));
    const context = {
      kind: 'GUARD',
      goal: 'Mở sơ đồ phòng',
      screen: 'a'.repeat(64),
      description: 'Sơ đồ phòng của Hoa Mai',
      action: 'CLICK:0:e1',
      before: {
        rows: [
          {
            frameId: 0,
            path: ['grid:', 'row:STD203 Nguyễn Văn An Trần Thị Bình Đang ở'],
            role: 'gridcell',
            name: 'Nguyễn Văn An',
          },
          {
            frameId: 0,
            path: ['grid:', 'row:STD204 Sạch Lễ Tân Trống', 'gridcell:'],
            role: 'link',
            name: 'Sạch',
            ref: 'e7',
          },
          { frameId: 0, path: ['listbox:'], role: 'option', name: 'Sạch', ref: 'e5' },
          { frameId: 0, path: [], text: 'Hoàng Văn Nam vừa tạo hóa đơn với giá trị' },
        ],
      },
    };
    expect(JSON.parse(maskModelInput(JSON.stringify(context), privacy))).toEqual({
      ...context,
      before: {
        rows: [
          { frameId: 0, path: ['grid:', 'row:STD203 • • Đang ở'], role: 'gridcell', name: '•' },
          // Without the tree a one-word name spelled like the status option cannot be told apart;
          // the runner builds contexts from masked trees, where its cell and row already went.
          {
            frameId: 0,
            path: ['grid:', 'row:STD204 Sạch • Trống', 'gridcell:'],
            role: 'link',
            name: 'Sạch',
            ref: 'e7',
          },
          { frameId: 0, path: ['listbox:'], role: 'option', name: 'Sạch', ref: 'e5' },
          { frameId: 0, path: [], text: '• vừa tạo hóa đơn với giá trị' },
        ],
      },
    });
  });
  it('sends masked context and choices to the backend', async () => {
    const f = await fixture();
    f.screens.A.frames[0]!.tree.push({
      role: 'row',
      name: 'Nguyễn Văn An 0912345678',
      children: [{ role: 'link', name: 'Nguyễn Văn An', ref: 'e9' }],
    });
    // A one-word guest name under a guest column leaves with its cell and its row.
    f.screens.A.frames[0]!.tree.push(
      {
        role: 'row',
        children: [
          { role: 'columnheader', name: 'Phòng' },
          { role: 'columnheader', name: 'Khách hàng' },
        ],
      },
      {
        role: 'row',
        name: 'STD101 Hoa',
        children: [
          { role: 'gridcell', name: 'STD101' },
          { role: 'gridcell', children: [{ role: 'link', name: 'Hoa', ref: 'e10' }] },
        ],
      },
    );
    f.screens.A.frames[0]!.candidates.push({
      frameId: 0,
      ref: 'e10',
      role: 'link',
      name: 'Hoa',
      ancestors: [{ role: 'row', name: 'STD101 Hoa' }],
    });
    f.screens.A.frames[0]!.candidates.push({
      frameId: 0,
      ref: 'e9',
      role: 'link',
      name: 'Nguyễn Văn An',
      ancestors: [{ role: 'row', name: 'Nguyễn Văn An 0912345678' }],
    });
    await f.execute();
    const sent = JSON.stringify(f.requests.map(({ context, choices }) => ({ context, choices })));
    expect(sent).not.toMatch(/Nguyễn|Văn|0912345678|Hoa/u);
    expect(sent).toContain('STD101');
  });
});
