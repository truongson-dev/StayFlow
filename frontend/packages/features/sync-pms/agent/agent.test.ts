import { describe, expect, it, vi } from 'vitest';
import type { NavigationRecipe } from '@repo/entities/pms-automation';
import type { BrowserNavigationPort } from '@repo/shared/platform';
import type { CatalogImportPort } from '../catalog/import';
import type { RecipeNavigation, RecipeProgress, RecipeReading, RecipeResult } from '../recipe/run';
import type { LearnResult } from '../recipe/learn';
import { agentStatus, learnPms, syncDue, syncPms, type PmsAgentActivity, type RecipeStore } from './agent';

type RecipeLearn = typeof import('../recipe/learn');
type RecipeRun = typeof import('../recipe/run');

const ORIGIN = 'https://pms.example';
const capacity = { standardAdult: '2', standardChildren: '0', maxAdult: '2', maxChildren: '0' };
const types: RecipeReading = {
  section: 'ROOM_TYPES',
  records: [{ name: 'Deluxe', ...capacity }],
  proof: { kind: 'total', count: 1 },
};
const rooms: RecipeReading = {
  section: 'ROOMS',
  records: [{ name: '101', type: 'Deluxe' }],
  proof: { kind: 'end-of-list', pages: 1 },
};
const recipe: NavigationRecipe = {
  version: 3,
  status: 'ACTIVE',
  hash: 'a'.repeat(64),
  sections: [],
  screens: [],
  routes: [],
};

const mocks = vi.hoisted(() => ({ learnRecipe: vi.fn(), readByRecipe: vi.fn() }));
vi.mock('../recipe/learn', async (importOriginal) => ({
  ...(await importOriginal<RecipeLearn>()),
  learnRecipe: mocks.learnRecipe,
}));
vi.mock('../recipe/run', async (importOriginal) => ({
  ...(await importOriginal<RecipeRun>()),
  readByRecipe: mocks.readByRecipe,
}));

/** A run that reports a navigation step and then each reading, and ends with `result`. */
function runs<T>(result: T, readings: RecipeReading[]) {
  return async (input: { progress?: (progress: RecipeProgress) => void }) => {
    input.progress?.({
      section: 'ROOM_TYPES',
      navigation: { phase: 'NAVIGATING', steps: 1, modelCalls: 0 },
    });
    for (const reading of readings) input.progress?.({ section: reading.section, reading });
    return result;
  };
}

const unused = () => Promise.reject(new Error('UNUSED'));
const browser: BrowserNavigationPort = {
  observe: unused,
  open: unused,
  execute: unused,
  settle: unused,
  scroll: unused,
};
const navigation: RecipeNavigation = {
  start: unused,
  forRun: () => ({ graph: unused, describe: unused, decide: unused, learn: unused, finish: unused }),
};

function base() {
  const reported: PmsAgentActivity[] = [];
  return {
    reported,
    run: {
      origin: ORIGIN,
      // The recipe runs are faked whole: the tab and the navigation API are never used here.
      browser,
      navigation,
      signal: new AbortController().signal,
      report: (activity: PmsAgentActivity) => reported.push(activity),
    },
  };
}

const store = (): RecipeStore => ({
  list: vi.fn(async () => [recipe]),
  draft: vi.fn(async () => ({ ...recipe, status: 'DRAFT' as const, version: 4 })),
  confirm: vi.fn(async () => recipe),
});

describe('DiAgent learning the PMS', () => {
  it('reports each section it reaches and reads, and ends with the draft for a person to check', async () => {
    const learned: LearnResult = {
      ok: true,
      recipe: { ...recipe, status: 'DRAFT', version: 4, hash: 'b'.repeat(64) },
      readings: [types, rooms],
      skipped: [],
      modelCalls: 5,
      runs: [],
    };
    mocks.learnRecipe.mockImplementationOnce(runs(learned, [types, rooms]));
    const { run, reported } = base();
    const recipes = store();
    const result = await learnPms({ ...run, home: `${ORIGIN}/#/home`, recipes, sections: ['ROOM_TYPES', 'ROOMS'] });
    expect(result).toEqual({ kind: 'LEARNED', version: 4, hash: 'b'.repeat(64), readings: [types, rooms] });
    expect(reported[0]).toEqual({ kind: 'LEARNING', sections: ['ROOM_TYPES', 'ROOMS'], readings: [], again: false });
    expect(reported.at(-1)).toMatchObject({ kind: 'LEARNING', section: 'ROOM_TYPES', readings: [types, rooms] });
    // The draft goes to the hotel's PMS origin.
    await mocks.learnRecipe.mock.calls[0]![0].draft([], run.signal);
    expect(recipes.draft).toHaveBeenCalledWith(ORIGIN, [], run.signal);
  });

  it('tells where the PMS moved its start page, for learning again from there', async () => {
    const { run } = base();
    const moved = vi.fn();
    mocks.learnRecipe.mockResolvedValueOnce({
      ok: false,
      section: 'ROOMS',
      outcome: 'CANCELLED',
      modelCalls: 0,
      runs: [],
    });
    await learnPms({ ...run, home: `${ORIGIN}/#/home`, recipes: store(), moved });
    expect(mocks.learnRecipe.mock.lastCall![0].moved).toBe(moved);
  });

  it('ends signed out, stopped or failed with the run code', async () => {
    const { run } = base();
    const input = { ...run, home: `${ORIGIN}/#/home`, recipes: store() };
    const stop = (outcome: string, code?: string) => ({
      ok: false,
      section: 'ROOMS',
      outcome,
      code,
      modelCalls: 0,
      runs: [],
    });
    mocks.learnRecipe.mockResolvedValueOnce(stop('UNAVAILABLE', 'NAVIGATION_SIGNED_OUT'));
    expect(await learnPms(input)).toEqual({ kind: 'SIGNED_OUT' });
    mocks.learnRecipe.mockResolvedValueOnce(stop('CANCELLED'));
    expect(await learnPms(input)).toEqual({ kind: 'IDLE' });
    mocks.learnRecipe.mockResolvedValueOnce(stop('EXHAUSTED', 'NAVIGATION_LIST_UNPROVEN'));
    expect(await learnPms(input)).toEqual({ kind: 'FAILED', code: 'NAVIGATION_LIST_UNPROVEN' });
  });
});

describe('DiAgent reading by the recipe', () => {
  const catalog = (): CatalogImportPort => ({
    hotel: vi.fn(async () => ({ ok: true as const, data: { created: 0, updated: 0, unchanged: 0 } })),
    roomTypes: vi.fn(async () => ({ ok: true as const, data: { created: 1, updated: 0, unchanged: 0 } })),
    rooms: vi.fn(async () => ({ ok: true as const, data: { created: 1, updated: 0, unchanged: 0 } })),
  });

  it('imports a whole reading and sends the currency the PMS showed with its rooms', async () => {
    const read: RecipeResult = { ok: true, readings: [types, rooms], modelCalls: 0, runs: [] };
    mocks.readByRecipe.mockImplementationOnce(runs(read, [types, rooms]));
    const { run, reported } = base();
    const port = catalog();
    const result = await syncPms({ ...run, recipe, catalog: port });
    expect(result).toEqual({ activity: { kind: 'IDLE' }, imported: true });
    expect(reported.at(-1)).toMatchObject({ kind: 'SYNCING', readings: [types, rooms] });
    expect(port.rooms).toHaveBeenCalledWith(expect.any(Array), 'UNKNOWN', expect.anything());
  });

  it('asks for the changed part to be learned again when the PMS no longer shows what the recipe learned', async () => {
    const { run } = base();
    const input = { ...run, recipe, catalog: catalog() };
    const stop = (outcome: string, code?: string) => ({
      ok: false,
      section: 'ROOMS',
      outcome,
      code,
      modelCalls: 0,
      runs: [],
    });
    for (const code of ['NAVIGATION_RECIPE_DRIFT', 'NAVIGATION_READ_INCOMPLETE', 'NAVIGATION_LIST_UNPROVEN']) {
      mocks.readByRecipe.mockResolvedValueOnce(stop('UNAVAILABLE', code));
      expect((await syncPms(input)).activity).toEqual({ kind: 'CHANGED', sections: ['ROOMS'] });
    }
    mocks.readByRecipe.mockResolvedValueOnce(stop('UNAVAILABLE', 'NAVIGATION_SIGNED_OUT'));
    expect((await syncPms(input)).activity).toEqual({ kind: 'SIGNED_OUT' });
    mocks.readByRecipe.mockResolvedValueOnce(stop('CANCELLED'));
    expect((await syncPms(input)).activity).toEqual({ kind: 'IDLE' });
    // A limit or the server is not the PMS's change.
    mocks.readByRecipe.mockResolvedValueOnce(stop('UNAVAILABLE', 'NAVIGATION_RUN_LIMIT'));
    expect((await syncPms(input)).activity).toEqual({ kind: 'FAILED', code: 'NAVIGATION_RUN_LIMIT' });
  });

  it('imports nothing from a reading with a problem', async () => {
    const bad = { ...types, records: [{ name: 'Deluxe', standardAdult: '2', maxAdult: '1' }] };
    mocks.readByRecipe.mockResolvedValueOnce({ ok: true, readings: [bad, rooms], modelCalls: 0, runs: [] });
    const { run } = base();
    const port = catalog();
    const result = await syncPms({ ...run, recipe, catalog: port });
    expect(result).toEqual({ activity: { kind: 'FAILED', problem: { code: 'CAPACITY_INVALID', roomType: 'Deluxe' } } });
    expect(port.roomTypes).not.toHaveBeenCalled();
  });
});

describe('DiAgent status', () => {
  it('reads the daily sync as due once per hotel day', () => {
    const at = Date.parse('2026-11-03T16:30:00Z'); // 23:30 in Hồ Chí Minh
    expect(syncDue(null, at, 'Asia/Ho_Chi_Minh')).toBe(true);
    expect(syncDue(at, at + 20 * 60_000, 'Asia/Ho_Chi_Minh')).toBe(false);
    expect(syncDue(at, at + 40 * 60_000, 'Asia/Ho_Chi_Minh')).toBe(true);
  });

  it('shows watching, learning, needs help or not connected', () => {
    expect(agentStatus({ kind: 'IDLE' }, true)).toEqual({ kind: 'WATCHING' });
    expect(agentStatus({ kind: 'IDLE' }, false)).toEqual({ kind: 'OFFLINE' });
    expect(agentStatus({ kind: 'SYNCING', readings: [] }, true)).toEqual({ kind: 'WATCHING' });
    expect(agentStatus({ kind: 'LEARNING', sections: ['ROOMS'], readings: [], again: true }, true)).toEqual({
      kind: 'LEARNING',
    });
    expect(agentStatus({ kind: 'LEARNED', version: 1, hash: 'h', readings: [] }, true)).toEqual({
      kind: 'NEEDS_HELP',
      help: 'CONFIRM',
    });
    expect(agentStatus({ kind: 'SIGNED_OUT' }, true)).toEqual({ kind: 'NEEDS_HELP', help: 'SIGN_IN' });
    expect(agentStatus({ kind: 'CHANGED', sections: ['ROOMS'] }, true)).toEqual({
      kind: 'NEEDS_HELP',
      help: 'CHANGED',
    });
    expect(agentStatus({ kind: 'FAILED' }, false)).toEqual({ kind: 'NEEDS_HELP', help: 'FAILED' });
  });
});
