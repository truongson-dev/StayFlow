import { beforeEach, expect, it, vi } from 'vitest';
import type { NavigationRecipe } from '@repo/entities/pms-automation';
import type { RecipeReading } from '@repo/features/sync-pms';
import { createPmsAgent } from './pms-agent';

type SyncPms = typeof import('@repo/features/sync-pms');

const ORIGIN = 'https://pms.test';
const recipe: NavigationRecipe = {
  version: 2,
  status: 'ACTIVE',
  hash: 'a'.repeat(64),
  sections: [],
  screens: [],
  routes: [],
};
const types: RecipeReading = {
  section: 'ROOM_TYPES',
  records: [{ name: 'Deluxe', standardAdult: '2', standardChildren: '0', maxAdult: '2', maxChildren: '0' }],
  proof: { kind: 'total', count: 1 },
};

type Tab = { id: number; title?: string; url?: string };
type TabListener = (tabId: number, change: { status?: string; url?: string }, tab: Tab) => void;
const chrome = vi.hoisted(() => ({
  stored: new Map<string, unknown>(),
  tabs: new Map<number, Tab>(),
  updated: [] as TabListener[],
  created: vi.fn(),
  update: vi.fn(),
  removed: vi.fn(),
}));
vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => (chrome.stored.has(key) ? { [key]: chrome.stored.get(key) } : {}),
        set: async (values: Record<string, unknown>) => {
          for (const [key, value] of Object.entries(values)) chrome.stored.set(key, value);
        },
      },
    },
    permissions: { contains: async () => true },
    tabs: {
      get: async (id: number) => {
        const tab = chrome.tabs.get(id);
        if (!tab) throw new Error('No tab');
        return tab;
      },
      query: async ({ url }: { url: string }) =>
        [...chrome.tabs.values()].filter((tab) => tab.url?.startsWith(url.slice(0, -1))),
      create: chrome.created,
      update: chrome.update,
      remove: chrome.removed,
      onUpdated: { addListener: (listener: TabListener) => chrome.updated.push(listener) },
      onRemoved: { addListener: () => undefined },
    },
  },
}));

const runs = vi.hoisted(() => ({
  learnPms: vi.fn(),
  syncPms: vi.fn(),
  importCatalog: vi.fn(),
  list: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock('@repo/features/sync-pms', async (importOriginal) => ({
  ...(await importOriginal<SyncPms>()),
  learnPms: runs.learnPms,
  syncPms: runs.syncPms,
  importCatalog: runs.importCatalog,
  recipeApi: () => ({ list: runs.list, confirm: runs.confirm, draft: vi.fn() }),
}));
/** The PMS tab's browser: what it was given, and the pages a tab passes through before it settles. */
const navigation = vi.hoisted(() => ({
  signIns: [] as Array<string | undefined>,
  /** Called as a tab settles; a PMS that redirects after a sign-in moves the tab here. */
  settling: undefined as ((tabId: number) => void) | undefined,
  settled: vi.fn(),
}));
vi.mock('../../shared/platform', () => ({
  focusBrowserTab: vi.fn(),
  PmsNavigationBrowser: class {
    constructor(
      private readonly tabId: number,
      _origin: string,
      signIn?: string,
    ) {
      navigation.signIns.push(signIn);
    }
    async settledAddress() {
      navigation.settled(this.tabId);
      navigation.settling?.(this.tabId);
      return chrome.tabs.get(this.tabId)!.url!;
    }
    async dismiss() {}
  },
}));
/** StayFlow's record of the hotel's last sync (`/pms-sync/status`), which an import stamps. */
const server = vi.hoisted(() => ({
  status: { syncedAt: null as string | null, currency: null as string | null },
  reads: 0,
  stamp(currency = 'VND') {
    server.status = { syncedAt: new Date().toISOString(), currency };
  },
}));
vi.mock('./pms-client', () => ({
  keepPmsRunAlive: () => () => undefined,
  navigationCode: () => undefined,
  pmsRunClient: () => ({
    request: vi.fn(async (url: string) => {
      if (!url.endsWith('/pms-sync/status')) throw new Error(`Unexpected request ${url}`);
      server.reads++;
      return { ok: true, data: server.status };
    }),
  }),
}));

const credentials = { scope: 'staff-a', token: 'access', accommodationId: 'hotel' };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const agent = () =>
  createPmsAgent(
    () => credentials,
    () => undefined,
  );
function navigate(id: number, url: string) {
  const tab = { ...chrome.tabs.get(id), id, url };
  chrome.tabs.set(id, tab);
  for (const listener of chrome.updated) listener(id, { status: 'complete' }, tab);
}

beforeEach(() => {
  vi.clearAllMocks();
  navigation.signIns.length = 0;
  navigation.settling = undefined;
  chrome.stored.clear();
  chrome.tabs.clear();
  chrome.updated.length = 0;
  chrome.tabs.set(9, { id: 9, title: 'PMS', url: `${ORIGIN}/#/dashboard` });
  runs.list.mockResolvedValue([]);
  runs.learnPms.mockResolvedValue({ kind: 'LEARNED', version: 3, hash: 'b'.repeat(64), readings: [types] });
  server.status = { syncedAt: null, currency: null };
  server.reads = 0;
  runs.syncPms.mockImplementation(async () => {
    server.stamp();
    return { activity: { kind: 'IDLE' }, imported: true };
  });
  runs.importCatalog.mockImplementation(async () => {
    server.stamp();
    return { ok: true, counts: {} };
  });
  runs.confirm.mockResolvedValue(recipe);
  chrome.update.mockResolvedValue({});
  chrome.removed.mockImplementation(async (id: number) => chrome.tabs.delete(id));
  // A tab DiAgent opens is tab 20.
  chrome.created.mockImplementation(async ({ url }: { url: string }) => {
    chrome.tabs.set(20, { id: 20, url });
    return { id: 20, url };
  });
});

it('learns a PMS with no recipe from the page it shows, then imports exactly what the person confirmed', async () => {
  const pms = agent();
  await pms.arm({ sync: true, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.connect({ tabId: 9 });
  await settle();
  expect(runs.learnPms).toHaveBeenCalledWith(
    expect.objectContaining({ origin: ORIGIN, home: `${ORIGIN}/#/dashboard` }),
  );
  expect((await pms.state()).activity).toMatchObject({ kind: 'LEARNED', version: 3 });

  await pms.confirm();
  await settle();
  expect(runs.confirm).toHaveBeenCalledWith(ORIGIN, 3, 'b'.repeat(64), expect.anything());
  expect(runs.importCatalog).toHaveBeenCalledWith([types], expect.anything(), expect.anything());
  const state = await pms.state();
  expect(state).toMatchObject({ activity: { kind: 'IDLE' }, origin: ORIGIN, active: true });
  expect(state.syncedAt).not.toBeNull();
});

it('does not learn for a person who cannot onboard the PMS', async () => {
  const pms = agent();
  await pms.arm({ sync: true, onboard: false, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.connect({ tabId: 9 });
  await settle();
  expect(runs.learnPms).not.toHaveBeenCalled();
  expect((await pms.state()).active).toBe(false);
});

it('reads by the active recipe once per hotel day in a background tab of its own, and closes it', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  server.status = { syncedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), currency: 'VND' };
  runs.list.mockResolvedValue([recipe]);
  const pms = agent();
  await pms.arm({ sync: true, onboard: false, timeZone: 'Asia/Ho_Chi_Minh' });
  await settle();
  expect(runs.syncPms).toHaveBeenCalledTimes(1);
  // Opened inactive, read, closed: the person's PMS tab is never moved.
  expect(chrome.created).toHaveBeenCalledWith({ url: 'about:blank', active: false });
  expect(chrome.removed).toHaveBeenCalledWith(20);
  expect(chrome.update).not.toHaveBeenCalled();
  expect(chrome.tabs.get(9)?.url).toBe(`${ORIGIN}/#/dashboard`);

  navigate(9, `${ORIGIN}/#/dashboard`);
  await settle();
  expect(runs.syncPms).toHaveBeenCalledTimes(1);
});

it("shows the hotel's last sync as StayFlow keeps it, and skips the daily reading another device already made", async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  runs.list.mockResolvedValue([recipe]);
  server.status = { syncedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), currency: 'VND' };
  const pms = agent();
  await pms.arm({ sync: false, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  expect(await pms.state()).toMatchObject({ syncedAt: Date.parse(server.status.syncedAt!), foreignCurrency: false });

  // Another device synced today, from a PMS that shows another currency: read again before the daily reading.
  server.stamp('OTHER');
  await pms.arm({ sync: true, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await settle();
  expect(runs.syncPms).not.toHaveBeenCalled();
  expect(await pms.state()).toMatchObject({ syncedAt: Date.parse(server.status.syncedAt!), foreignCurrency: true });
  // A PMS page that loads does not ask StayFlow again the same day.
  const reads = server.reads;
  navigate(9, `${ORIGIN}/#/rooms`);
  await settle();
  expect(server.reads).toBe(reads);
});

it('asks StayFlow nothing for a person who neither syncs nor onboards', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  const pms = agent();
  await pms.arm({ sync: false, onboard: false, timeZone: 'Asia/Ho_Chi_Minh' });
  navigate(9, `${ORIGIN}/#/rooms`);
  await settle();
  expect(server.reads).toBe(0);
  expect((await pms.state()).syncedAt).toBeNull();
});

it('reads daily without a PMS tab open, and asks for a sign-in when the session has ended', async () => {
  chrome.tabs.clear();
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  runs.list.mockResolvedValue([recipe]);
  // The PMS sends its own tab to the sign-in page: the browser's session has ended.
  runs.syncPms.mockImplementationOnce(async () => {
    chrome.tabs.set(20, { id: 20, url: `${ORIGIN}/#/login` });
    return { activity: { kind: 'SIGNED_OUT' } };
  });
  const pms = agent();
  await pms.arm({ sync: true, onboard: false, timeZone: 'Asia/Ho_Chi_Minh' });
  await settle();
  expect(chrome.removed).toHaveBeenCalledWith(20);
  expect((await pms.state()).activity).toEqual({ kind: 'SIGNED_OUT' });

  // The person opens the PMS: its sign-in page alone reads nothing; signed in, the daily reading runs again.
  chrome.tabs.set(9, { id: 9, url: `${ORIGIN}/#/login` });
  navigate(9, `${ORIGIN}/#/login`);
  await settle();
  expect(runs.syncPms).toHaveBeenCalledTimes(1);
  navigate(9, `${ORIGIN}/#/dashboard`);
  await settle();
  expect(runs.syncPms).toHaveBeenCalledTimes(2);
  expect(chrome.created).toHaveBeenCalledTimes(2);
  expect(chrome.update).not.toHaveBeenCalled();
  expect((await pms.state()).activity).toEqual({ kind: 'IDLE' });
});

it('learns again in its own tab what the daily reading found changed, then closes it', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  runs.list.mockResolvedValue([recipe]);
  runs.syncPms.mockImplementationOnce(async () => {
    chrome.tabs.set(20, { id: 20, url: `${ORIGIN}/#/rooms` });
    return { activity: { kind: 'CHANGED', sections: ['ROOMS'] } };
  });
  const pms = agent();
  await pms.arm({ sync: true, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await settle();
  expect(runs.learnPms).toHaveBeenCalledWith(
    expect.objectContaining({ home: `${ORIGIN}/#/rooms`, keep: recipe, sections: ['ROOMS'] }),
  );
  expect(chrome.removed).toHaveBeenCalledWith(20);
  expect(chrome.update).not.toHaveBeenCalled();
  expect((await pms.state()).activity).toMatchObject({ kind: 'LEARNED' });
});

it('waits for a person who syncs before reading daily', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  runs.list.mockResolvedValue([recipe]);
  const pms = agent();
  await pms.arm({ sync: false, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await settle();
  expect(runs.syncPms).not.toHaveBeenCalled();
});

it('learns again only the part the PMS changed, keeping the rest of the active recipe', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  server.stamp();
  runs.list.mockResolvedValue([recipe]);
  runs.syncPms.mockResolvedValue({ activity: { kind: 'CHANGED', sections: ['ROOMS'] } });
  const pms = agent();
  await pms.arm({ sync: true, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.syncNow();
  await settle();
  expect(runs.learnPms).toHaveBeenCalledWith(expect.objectContaining({ keep: recipe, sections: ['ROOMS'] }));
});

it('asks for help when the PMS changed and the person cannot onboard it', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  server.stamp();
  runs.list.mockResolvedValue([recipe]);
  runs.syncPms.mockResolvedValue({ activity: { kind: 'CHANGED', sections: ['ROOMS'] } });
  const pms = agent();
  await pms.arm({ sync: true, onboard: false, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.syncNow();
  await settle();
  expect(runs.learnPms).not.toHaveBeenCalled();
  expect((await pms.state()).activity).toEqual({ kind: 'CHANGED', sections: ['ROOMS'] });
});

it('carries on by itself once the person signs in again on the PMS tab', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  server.stamp();
  runs.list.mockResolvedValue([recipe]);
  runs.syncPms.mockImplementationOnce(async () => {
    chrome.tabs.set(9, { id: 9, url: `${ORIGIN}/#/login?expired=1` });
    return { activity: { kind: 'SIGNED_OUT' } };
  });
  const pms = agent();
  await pms.arm({ sync: true, onboard: false, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.syncNow();
  await settle();
  expect((await pms.state()).activity).toEqual({ kind: 'SIGNED_OUT' });

  // A failed attempt stays on the sign-in page.
  navigate(9, `${ORIGIN}/#/login?error=1`);
  await settle();
  expect(runs.syncPms).toHaveBeenCalledTimes(1);
  navigate(9, `${ORIGIN}/#/dashboard`);
  await settle();
  expect(runs.syncPms).toHaveBeenCalledTimes(2);
  expect((await pms.state()).activity).toEqual({ kind: 'IDLE' });
});

it('opens the login page it is given and connects once the person has signed in there', async () => {
  chrome.created.mockReset();
  chrome.created.mockImplementation(async ({ url }: { url: string }) => {
    chrome.tabs.set(12, { id: 12, url });
    return { id: 12, url };
  });
  const pms = agent();
  await pms.arm({ sync: true, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.openLogin({ url: `${ORIGIN}/login` });
  expect((await pms.state()).waiting).toBe(true);
  navigate(12, `${ORIGIN}/login`);
  await settle();
  expect(runs.learnPms).not.toHaveBeenCalled();
  navigate(12, `${ORIGIN}/shop/#/dashboard`);
  await settle();
  expect(runs.learnPms).toHaveBeenCalledWith(expect.objectContaining({ home: `${ORIGIN}/shop/#/dashboard` }));
  expect((await pms.state()).waiting).toBe(false);
});

it('learns from the page the PMS has settled on after a sign-in, not from the first page that leaves the login', async () => {
  chrome.created.mockImplementation(async ({ url }: { url: string }) => {
    chrome.tabs.set(12, { id: 12, url });
    return { id: 12, url };
  });
  // The PMS leads the signed-in tab through start pages: its own redirects bring it to the dashboard.
  navigation.settling = (id) => chrome.tabs.set(id, { id, url: `${ORIGIN}/shop/p/dashboard` });
  const pms = agent();
  await pms.arm({ sync: true, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.openLogin({ url: `${ORIGIN}/login` });
  navigate(12, `${ORIGIN}/shop/#/`);
  await settle();
  expect(navigation.settled).toHaveBeenCalledWith(12);
  expect(runs.learnPms).toHaveBeenCalledWith(expect.objectContaining({ home: `${ORIGIN}/shop/p/dashboard` }));
  // The sign-in page the person used is kept with the PMS, and given to the tab's browser.
  expect(chrome.stored.get('pms-agent:hotel')).toEqual({ origin: ORIGIN, signIn: `${ORIGIN}/login` });
  expect(navigation.signIns).toEqual([`${ORIGIN}/login`]);
});

it('learns again what the PMS changed from the page the tab has settled on', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  server.stamp();
  runs.list.mockResolvedValue([recipe]);
  runs.syncPms.mockResolvedValue({ activity: { kind: 'CHANGED', sections: ['ROOMS'] } });
  navigation.settling = (id) => chrome.tabs.set(id, { id, url: `${ORIGIN}/#/rooms` });
  const pms = agent();
  await pms.arm({ sync: true, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.syncNow();
  await settle();
  expect(navigation.settled).toHaveBeenCalledTimes(1);
  expect(runs.learnPms).toHaveBeenCalledWith(expect.objectContaining({ home: `${ORIGIN}/#/rooms`, keep: recipe }));
});

it('learns on request from the page the tab has settled on', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  navigation.settling = (id) => chrome.tabs.set(id, { id, url: `${ORIGIN}/#/settled` });
  const pms = agent();
  await pms.arm({ sync: true, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.relearn();
  await settle();
  expect(runs.learnPms).toHaveBeenCalledWith(expect.objectContaining({ home: `${ORIGIN}/#/settled` }));
});

it('learns again from the page the PMS moved its start page to, without waiting for the tab', async () => {
  runs.learnPms.mockImplementationOnce(async (input: { moved: (home: string) => void }) => {
    input.moved(`${ORIGIN}/#/moved`);
    return { kind: 'LEARNED', version: 3, hash: 'b'.repeat(64), readings: [types] };
  });
  const pms = agent();
  await pms.arm({ sync: true, onboard: true, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.connect({ tabId: 9 });
  await settle();
  expect(navigation.settled).toHaveBeenCalledTimes(1);
  await pms.relearn();
  await settle();
  expect(navigation.settled).toHaveBeenCalledTimes(1);
  expect(runs.learnPms).toHaveBeenLastCalledWith(expect.objectContaining({ home: `${ORIGIN}/#/moved` }));
});

it('keeps the sign-in page a signed-out run found, and loads a value stored without one', async () => {
  chrome.stored.set('pms-agent:hotel', { origin: ORIGIN });
  server.stamp();
  runs.list.mockResolvedValue([recipe]);
  runs.syncPms.mockImplementationOnce(async () => {
    chrome.tabs.set(9, { id: 9, url: `${ORIGIN}/#/login?expired=1` });
    return { activity: { kind: 'SIGNED_OUT' } };
  });
  const pms = agent();
  await pms.arm({ sync: true, onboard: false, timeZone: 'Asia/Ho_Chi_Minh' });
  await pms.syncNow();
  await settle();
  // A value stored before the sign-in page was kept has none: its browser is made without one.
  expect(navigation.signIns).toEqual([undefined]);
  expect(chrome.stored.get('pms-agent:hotel')).toEqual({ origin: ORIGIN, signIn: `${ORIGIN}/#/login` });

  // From the next worker on, the browser of a reading knows the sign-in page.
  const next = agent();
  await next.arm({ sync: true, onboard: false, timeZone: 'Asia/Ho_Chi_Minh' });
  chrome.tabs.set(9, { id: 9, url: `${ORIGIN}/#/dashboard` });
  await next.syncNow();
  await settle();
  expect(navigation.signIns.at(-1)).toBe(`${ORIGIN}/#/login`);
});
