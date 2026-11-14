import { browser } from 'wxt/browser';
import type { NavigationRecipe, RecipeSectionName } from '@repo/entities/pms-automation';
import { PmsError } from '@repo/entities/pms';
import {
  createCatalogImportPort,
  importCatalog,
  learnPms,
  navigationApi,
  readPmsSyncStatus,
  recipeApi,
  syncDue,
  syncPms,
  type PmsAgentAbilities,
  type PmsAgentActivity,
  type PmsAgentSync,
  type PmsSourceTab,
  type PmsSyncState,
} from '@repo/features/sync-pms';
import { PmsNavigationBrowser, focusBrowserTab } from '../../shared/platform';
import { keepPmsRunAlive, navigationCode, pmsRunClient, type PmsCredentials } from './pms-client';

/**
 * What this device remembers of a hotel's PMS: the address DiAgent connected to and, once known, the PMS's sign-in page
 * (what a person's sign-in or a signed-out run showed), which tells a signed-out PMS from one that only redirects (when
 * it synced is StayFlow's). A value stored before the sign-in page was kept has none.
 */
type Remembered = { origin: string; signIn?: string };
const NOT_CONNECTED = { key: 'DiAgent chưa kết nối PMS' };
const TAB_CLOSED = { key: 'Tab PMS đã đóng. Hãy mở PMS và bắt đầu lại.' };
const storageKey = (accommodationId: string) => `pms-agent:${accommodationId}`;

const pageOf = (url: string | undefined) => {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return ['https:', 'http:'].includes(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
};
/** The page a URL shows, without its query: a sign-in page that only adds an error message is still the same page. */
const screenOf = (url: URL) => `${url.origin}${url.pathname}${url.hash.split('?')[0]}`;
const sourceOf = (tab: { id?: number; title?: string; url?: string }): PmsSourceTab | null =>
  tab.id !== undefined && pageOf(tab.url) ? { id: tab.id, title: tab.title ?? '', url: tab.url ?? '' } : null;

/**
 * DiAgent in the background worker: one run at a time (learning or reading), so closing the panel does not end it.
 * Learning and a reading the person asks for run on the hotel's PMS tab; the daily reading runs in a tab of its own,
 * opened in the background and closed after, so the person's tab is never moved. It never signs in: a PMS signed out
 * asks the person to sign in, or to have DiAgent open its login page. Bearers stay in memory; this device keeps only the
 * PMS address. When the hotel last synced, by any device, is StayFlow's record, read for a person who may sync or onboard.
 */
export function createPmsAgent(credentials: () => PmsCredentials | null, publish: () => void) {
  let activity: PmsAgentActivity = { kind: 'IDLE' };
  let remembered: Remembered | null = null;
  /** The hotel's last sync as StayFlow keeps it; `undefined` until read for this session's hotel. */
  let synced: PmsAgentSync | null | undefined;
  let loadedFor: string | null = null;
  let active: NavigationRecipe | null | undefined;
  let sourceTabId: number | null = null;
  /** The page learning began on, where learning again starts too. */
  let home: string | null = null;
  /**
   * A PMS sign-in page, until the person signs in there: the login tab DiAgent opened, or the PMS tab a run found
   * signed out, where DiAgent then connects again by itself; or (`tabId` null) the daily reading's own tab, already
   * closed, after which the daily reading runs again once any tab of the PMS leaves its sign-in page.
   */
  let waiting: { tabId: number | null; login: string; opened: boolean } | null = null;
  let abilities: PmsAgentAbilities = { sync: false, onboard: false };
  let timeZone: string | null = null;
  let controller: AbortController | undefined;
  let pending: Promise<void> | undefined;

  const report = (next: PmsAgentActivity) => {
    activity = next;
    publish();
  };

  async function load(current: PmsCredentials) {
    if (loadedFor === current.accommodationId) return;
    const key = storageKey(current.accommodationId);
    const stored = (await browser.storage.local.get(key))[key] as Remembered | undefined;
    if (credentials()?.accommodationId !== current.accommodationId) throw new Error('NAVIGATION_SESSION_ENDED');
    remembered =
      stored && typeof stored.origin === 'string'
        ? { origin: stored.origin, ...(typeof stored.signIn === 'string' ? { signIn: stored.signIn } : {}) }
        : null;
    synced = undefined;
    active = undefined;
    loadedFor = current.accommodationId;
  }
  async function remember(current: PmsCredentials, value: Remembered) {
    remembered = value;
    await browser.storage.local.set({ [storageKey(current.accommodationId)]: value });
  }
  /** The PMS's sign-in page DiAgent knows of `origin`: only what this device remembers of that very PMS. */
  const signInOf = (origin: string) => (remembered?.origin === origin ? remembered.signIn : undefined);
  /** Keeps `login` as the sign-in page of the remembered PMS, when it is a page of it that is not yet kept. */
  async function rememberSignIn(current: PmsCredentials, login: URL) {
    if (!remembered || remembered.origin !== login.origin || remembered.signIn === screenOf(login)) return;
    await remember(current, { origin: remembered.origin, signIn: screenOf(login) });
  }

  /** Reads the hotel's last sync from StayFlow, the one record every device of the hotel shares. */
  async function readSynced(client: ReturnType<typeof pmsRunClient>, current: PmsCredentials, signal: AbortSignal) {
    const status = await readPmsSyncStatus(client, current.accommodationId, signal);
    if (credentials()?.accommodationId !== current.accommodationId) throw new Error('NAVIGATION_SESSION_ENDED');
    synced = status.syncedAt && status.currency ? { at: Date.parse(status.syncedAt), currency: status.currency } : null;
    return synced;
  }

  /** The same, outside a run: a lookup bound to the current session. */
  function lookUpSynced(current: PmsCredentials) {
    const own = new AbortController();
    return readSynced(pmsRunClient(credentials, current, own), current, own.signal);
  }

  /** The PMS tab to read: the one in use while it stays on the origin, else an open tab of the origin. */
  async function pmsTab(origin: string): Promise<PmsSourceTab | null> {
    if (sourceTabId !== null) {
      const tab = await browser.tabs.get(sourceTabId).catch(() => null);
      const source = tab && sourceOf(tab);
      if (source && new URL(source.url).origin === origin) return source;
    }
    if (!(await browser.permissions.contains({ origins: [`${origin}/*`] }))) return null;
    const tabs = await browser.tabs.query({ url: `${origin}/*` });
    const source = tabs.map(sourceOf).find((tab) => tab !== null) ?? null;
    sourceTabId = source?.id ?? null;
    return source;
  }

  /** Runs one learning or reading at a time, bound to the session it started with. */
  function run(
    work: (input: {
      current: PmsCredentials;
      signal: AbortSignal;
      client: ReturnType<typeof pmsRunClient>;
    }) => Promise<void>,
  ) {
    if (pending) throw new Error('NAVIGATION_ALREADY_RUNNING');
    const current = credentials();
    if (!current) throw new Error('NAVIGATION_SESSION_ENDED');
    const own = new AbortController();
    controller = own;
    const client = pmsRunClient(credentials, current, own);
    const release = keepPmsRunAlive(own);
    pending = (async () => {
      try {
        await work({ current, signal: own.signal, client });
      } catch (error) {
        report(own.signal.aborted ? { kind: 'IDLE' } : { kind: 'FAILED', code: navigationCode(error) });
      } finally {
        release();
        pending = undefined;
        controller = undefined;
        publish();
      }
    })();
    publish();
  }

  async function activeRecipe(
    client: ReturnType<typeof pmsRunClient>,
    current: PmsCredentials,
    origin: string,
    signal: AbortSignal,
  ) {
    const recipes = await recipeApi(client, current.accommodationId).list(origin, signal);
    active = recipes.find((recipe) => recipe.status === 'ACTIVE') ?? null;
    return active;
  }

  /**
   * Learns on the PMS tab from the page it has settled on (only `sections` of `keep` when the PMS changed there); `own`:
   * the daily reading's own tab. A tab that has just signed in passes through several pages on its way to the PMS's
   * start page, so the page is read once the tab has stopped moving, never as the first page it shows.
   */
  async function learnOn(
    input: { current: PmsCredentials; signal: AbortSignal; client: ReturnType<typeof pmsRunClient> },
    tab: PmsSourceTab,
    again?: { keep: NavigationRecipe; sections: RecipeSectionName[] },
    own = false,
  ) {
    const origin = new URL(tab.url).origin;
    const navigationBrowser = new PmsNavigationBrowser(tab.id, origin, signInOf(origin));
    let learned: PmsAgentActivity;
    try {
      // The page of an earlier learning on this PMS was settled then; any other start is the page the tab settles on.
      const earlier = !again && home && new URL(home).origin === origin ? home : null;
      const from = earlier ?? (await navigationBrowser.settledAddress(input.signal));
      home = from;
      learned = await learnPms({
        origin,
        home: from,
        // The PMS moved its start page: learning, and learning again later, starts from where it now is.
        moved: (page) => {
          home = page;
        },
        browser: navigationBrowser,
        navigation: navigationApi(input.client, input.current.accommodationId),
        recipes: recipeApi(input.client, input.current.accommodationId),
        signal: input.signal,
        report,
        ...(again ? { keep: again.keep, sections: again.sections } : {}),
      });
    } finally {
      await navigationBrowser.dismiss();
    }
    if (learned.kind === 'SIGNED_OUT') await awaitSignIn(input.current, tab.id, own);
    report(learned);
  }

  /**
   * The PMS tab shows its sign-in page: once the person signs in there, DiAgent carries on from it; from the daily
   * reading's own tab (`own`), once they sign in on any tab of the PMS.
   */
  async function awaitSignIn(current: PmsCredentials, tabId: number, own: boolean) {
    const page = pageOf((await browser.tabs.get(tabId).catch(() => null))?.url);
    if (!page) return;
    waiting = { tabId: own ? null : tabId, login: page.href, opened: false };
    await rememberSignIn(current, page);
  }

  /**
   * Reads the PMS by the active recipe in the PMS tab and imports it; the person's tab is put back on the page it
   * showed, the daily reading's own tab (`own`) is left to be closed. Where the PMS changed, a person who onboards it has
   * that part learned again at once, in the same tab; anyone else is asked for help.
   */
  async function syncOn(
    input: { current: PmsCredentials; signal: AbortSignal; client: ReturnType<typeof pmsRunClient> },
    tab: PmsSourceTab,
    recipe: NavigationRecipe,
    own = false,
  ) {
    const origin = new URL(tab.url).origin;
    const navigationBrowser = new PmsNavigationBrowser(tab.id, origin, signInOf(origin));
    let result: Awaited<ReturnType<typeof syncPms>>;
    try {
      result = await syncPms({
        origin,
        recipe,
        browser: navigationBrowser,
        navigation: navigationApi(input.client, input.current.accommodationId),
        catalog: createCatalogImportPort(input.client, input.current.accommodationId),
        signal: input.signal,
        report,
      });
    } catch (error) {
      if (!own) await restore(tab);
      throw error;
    } finally {
      await navigationBrowser.dismiss();
    }
    // A signed-out PMS stays on its sign-in page for the person; any other ending puts their page back.
    if (result.activity.kind === 'SIGNED_OUT') await awaitSignIn(input.current, tab.id, own);
    else if (!own) await restore(tab);
    if (result.imported) await readSynced(input.client, input.current, input.signal);
    if (result.activity.kind === 'CHANGED' && abilities.onboard) {
      const page = own ? sourceOf(await browser.tabs.get(tab.id)) : await pmsTab(origin);
      if (page) return learnOn(input, page, { keep: recipe, sections: result.activity.sections }, own);
    }
    report(result.activity);
  }

  /** Puts the PMS tab back on the page the person left it on, when a reading moved it elsewhere on the PMS. */
  async function restore(tab: PmsSourceTab) {
    const now = await browser.tabs.get(tab.id).catch(() => null);
    if (now?.url && now.url !== tab.url && new URL(now.url).origin === new URL(tab.url).origin)
      await browser.tabs.update(tab.id, { url: tab.url }).catch(() => undefined);
  }

  /**
   * Connects to the PMS in `tab`: reads by its active recipe when it has one, else learns one. `signIn` is the PMS's
   * sign-in page when the person has just signed in through it.
   */
  function connect(tab: PmsSourceTab, signIn?: string) {
    const origin = new URL(tab.url).origin;
    run(async (input) => {
      await load(input.current);
      sourceTabId = tab.id;
      waiting = null;
      if (remembered?.origin !== origin) await remember(input.current, { origin });
      if (signIn) await rememberSignIn(input.current, new URL(signIn));
      const recipe = await activeRecipe(input.client, input.current, origin, input.signal);
      if (recipe) {
        if (abilities.sync) return syncOn(input, tab, recipe);
        return report({ kind: 'IDLE' });
      }
      if (!abilities.onboard) return report({ kind: 'IDLE' });
      return learnOn(input, tab);
    });
  }

  /**
   * Runs the daily reading when it is due and DiAgent can (a person who syncs, an active recipe, access to the PMS), in
   * a tab of its own: opened in the background in the person's window, on the recipe's entry, and closed once read. The
   * browser's session is the person's: a PMS signed out shows its sign-in page there, and the reading ends signed out.
   */
  async function daily() {
    const current = credentials();
    const zone = timeZone;
    if (pending || !current || !abilities.sync || !zone) return;
    await load(current);
    const due = (sync: PmsAgentSync | null | undefined) => syncDue(sync?.at ?? null, Date.now(), zone);
    if (!remembered || !due(synced) || activity.kind !== 'IDLE') return;
    const origin = remembered.origin;
    // A PMS with no recipe (or none confirmed yet) has nothing to read daily.
    if (active === null || !(await browser.permissions.contains({ origins: [`${origin}/*`] }))) return;
    // What this worker last read may be old: another device of the hotel may have synced today since.
    if (!due(await lookUpSynced(current)) || pending) return;
    run(async (input) => {
      const recipe = active ?? (await activeRecipe(input.client, input.current, origin, input.signal));
      if (!recipe) return;
      const entry = recipe.sections[0]?.entryUrl ?? `${origin}/`;
      const own = await browser.tabs.create({ url: 'about:blank', active: false });
      if (own.id === undefined) throw new Error('NAVIGATION_EXECUTION_FAILED');
      try {
        await syncOn(input, { id: own.id, title: '', url: entry }, recipe, true);
      } finally {
        await browser.tabs.remove(own.id).catch(() => undefined);
      }
    });
  }

  // A loaded page, or a single-page PMS moving to another screen.
  browser.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (change.status !== 'complete' && !change.url) return;
    const page = pageOf(tab.url);
    // The sign-in tab (any tab of the PMS, after the daily reading) left its sign-in page: the person signed in.
    if (waiting && (waiting.tabId === null || tabId === waiting.tabId)) {
      const login = new URL(waiting.login);
      const source = sourceOf(tab);
      if (page?.origin === login.origin && screenOf(page) !== screenOf(login) && source && !pending && credentials()) {
        if (waiting.tabId !== null) return connect(source, waiting.login);
        waiting = null;
        report({ kind: 'IDLE' });
        void daily().catch(() => undefined);
      }
      return;
    }
    if (remembered && page?.origin === remembered.origin) void daily().catch(() => undefined);
  });
  browser.tabs.onRemoved.addListener((tabId) => {
    if (waiting?.tabId === tabId) waiting = null;
    if (sourceTabId === tabId) sourceTabId = null;
    publish();
  });

  return {
    running: () => !!pending,
    async state(): Promise<PmsSyncState> {
      const current = credentials();
      if (current) await load(current);
      const source = remembered ? await pmsTab(remembered.origin) : null;
      return {
        activity,
        origin: remembered?.origin ?? null,
        active: active === undefined ? null : !!active,
        source,
        waiting: !!waiting?.opened,
        syncedAt: synced?.at ?? null,
        foreignCurrency: synced?.currency === 'OTHER',
        running: !!pending,
      };
    },
    async arm(input: Record<string, unknown>) {
      const sync = input.sync === true;
      const onboard = input.onboard === true;
      if (typeof input.timeZone !== 'string' || !input.timeZone) throw new PmsError({ key: 'Thiếu múi giờ của cơ sở' });
      abilities = { sync, onboard };
      timeZone = input.timeZone;
      const current = credentials();
      if (current && (sync || onboard)) {
        await load(current);
        if (synced === undefined) await lookUpSynced(current);
      }
      await daily();
    },
    async openLogin(input: Record<string, unknown>) {
      const login = pageOf(typeof input.url === 'string' ? input.url : undefined);
      if (!login) throw new PmsError({ key: 'Tên miền không hợp lệ: "{0}".', values: [String(input.url)] });
      const tab = await browser.tabs.create({ url: login.href, active: true });
      if (tab.id !== undefined) waiting = { tabId: tab.id, login: login.href, opened: true };
      publish();
    },
    async showPms() {
      if (!remembered) throw new PmsError(NOT_CONNECTED);
      const tab = await pmsTab(remembered.origin);
      if (tab) return focusBrowserTab(tab.id);
      // The tab was closed: open the PMS where the recipe enters it; a signed-out PMS shows its login page there.
      const entry = active?.sections[0]?.entryUrl ?? `${remembered.origin}/`;
      const opened = await browser.tabs.create({ url: entry, active: true });
      sourceTabId = opened.id ?? null;
    },
    async connect(input: Record<string, unknown>) {
      if (typeof input.tabId !== 'number') throw new PmsError(TAB_CLOSED);
      const tab = sourceOf(await browser.tabs.get(input.tabId));
      if (!tab || !(await browser.permissions.contains({ origins: [`${new URL(tab.url).origin}/*`] })))
        throw new PmsError({ key: 'Cần cho phép truy cập PMS để đồng bộ' });
      connect(tab);
    },
    async confirm() {
      if (activity.kind !== 'LEARNED' || !remembered) throw new PmsError({ key: 'Không còn gì để xác nhận' });
      const learned = activity;
      const origin = remembered.origin;
      run(async (input) => {
        active = await recipeApi(input.client, input.current.accommodationId).confirm(
          origin,
          learned.version,
          learned.hash,
          input.signal,
        );
        if (!abilities.sync) return report({ kind: 'IDLE' });
        // What the person confirmed is what is imported: the reading they checked, not a new one.
        const imported = await importCatalog(
          learned.readings,
          createCatalogImportPort(input.client, input.current.accommodationId),
          input.signal,
        );
        if (!imported.ok) return report({ kind: 'FAILED', problem: imported.problem });
        await readSynced(input.client, input.current, input.signal);
        report({ kind: 'IDLE' });
      });
    },
    async relearn() {
      if (!remembered) throw new PmsError(NOT_CONNECTED);
      const tab = await pmsTab(remembered.origin);
      if (!tab) throw new PmsError(TAB_CLOSED);
      run((input) => learnOn(input, tab));
    },
    async syncNow() {
      if (!remembered) throw new PmsError(NOT_CONNECTED);
      const origin = remembered.origin;
      const tab = await pmsTab(origin);
      if (!tab) throw new PmsError(TAB_CLOSED);
      run(async (input) => {
        const recipe = await activeRecipe(input.client, input.current, origin, input.signal);
        if (!recipe) return report({ kind: 'IDLE' });
        await syncOn(input, tab, recipe);
      });
    },
    async stop() {
      controller?.abort();
      await pending;
    },
    /** Forgets the session's hotel: a new session loads its own. */
    clear() {
      if (pending) throw new Error('NAVIGATION_ALREADY_RUNNING');
      activity = { kind: 'IDLE' };
      remembered = null;
      synced = undefined;
      loadedFor = null;
      active = undefined;
      sourceTabId = null;
      home = null;
      waiting = null;
      abilities = { sync: false, onboard: false };
      timeZone = null;
    },
  };
}
