import { browser } from 'wxt/browser';
import { navigationCursor } from './navigation-cursor';
import { NETWORK_CAP, NETWORK_QUIET, watchRequests, type TabRequests } from './requests';
import { isBrowserExecutionCode } from '@repo/shared/platform';
import type {
  BrowserFrameObservation,
  BrowserLanding,
  BrowserNavigationPort,
  BrowserObservation,
  BrowserRefAction,
} from '@repo/shared/platform';

export { queryActiveTab, focusBrowserTab } from './tabs';

type Runtime = {
  snapshot(frameId: number): BrowserFrameObservation;
  cancel(): void;
  prepareHover(input: { ref: string; documentId: string; revision: number }): Promise<{ ticket: string }>;
  commitHover(ticket: string): { x: number; y: number };
  settle(frameId: number, resourceQuiet?: number): Promise<void>;
  click(input: { ref: string; documentId: string; revision: number }): Promise<{ clicked: boolean }>;
  scroll(): { shown: boolean };
};
declare global {
  var __stayflowPmsNavigationV1: Runtime | undefined;
  var __diRoomNavigationCursor:
    { move(element: Element, label: string): Promise<void>; click(): void; dismiss(): void } | undefined;
}

/** Longest wait for a tab to stop moving between pages (`settledAddress`), and for an opened address to load. */
const MOVING_DEADLINE = 15_000;

/** Owns only the explicitly selected tab; no provider API, remote browser or fallback selector. */
function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) {
      void operation.catch(() => undefined);
      reject(signal.reason);
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

export class PmsNavigationBrowser implements BrowserNavigationPort {
  private attached = false;
  private detached = false;
  // The engine's pointer rests where a committed HOVER put it, so the page keeps that menu open.
  private holding = false;
  private requests: TabRequests | undefined;
  private readonly onDetach = (source: { tabId?: number }) => {
    if (source.tabId === this.tabId && this.attached) {
      this.attached = false;
      this.detached = true;
    }
  };
  private async attach(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    if (this.detached) throw new Error('NAVIGATION_DEBUGGER_DETACHED');
    if (this.attached) return;
    await this.frames(signal);
    await browser.debugger.attach({ tabId: this.tabId }, '1.3');
    this.attached = true;
    browser.debugger.onDetach.addListener(this.onDetach);
    signal.throwIfAborted();
  }

  /**
   * `signIn` is the PMS's sign-in address when it is known; it tells the PMS's sign-in page from its other pages in
   * `open`. Unknown, every page other than the one asked for counts as the sign-in page.
   */
  constructor(
    private readonly tabId: number,
    private readonly allowedOrigin: string,
    private readonly signIn?: string,
  ) {}

  private async frames(signal: AbortSignal) {
    signal.throwIfAborted();
    const tab = await browser.tabs.get(this.tabId);
    if (!tab.url || new URL(tab.url).origin !== this.allowedOrigin) throw new Error('NAVIGATION_ORIGIN_CHANGED');
    const frames = await browser.webNavigation.getAllFrames({ tabId: this.tabId });
    if (!frames?.length) throw new Error('NAVIGATION_TAB_UNAVAILABLE');
    return frames.sort((a, b) => a.frameId - b.frameId);
  }

  /** The tab's requests, watched from the first call that can start one (a click, a load) until `dismiss`. */
  private watch(): TabRequests {
    this.requests ??= watchRequests(browser.webRequest, this.tabId, this.allowedOrigin);
    return this.requests;
  }

  async dismiss(): Promise<void> {
    this.requests?.stop();
    this.requests = undefined;
    browser.debugger.onDetach.removeListener(this.onDetach);
    this.holding = false;
    if (this.attached) {
      this.attached = false;
      await browser.debugger.detach({ tabId: this.tabId }).catch(() => undefined);
    }
    // Best effort on every exit, including a lost session or changed origin.
    await browser.scripting
      .executeScript({
        target: { tabId: this.tabId, allFrames: true },
        world: 'ISOLATED',
        func: () => globalThis.__diRoomNavigationCursor?.dismiss(),
      })
      .catch(() => undefined);
  }

  async observe(signal: AbortSignal): Promise<BrowserObservation> {
    const frames = [];
    for (const frame of await this.frames(signal)) {
      signal.throwIfAborted();
      if (frame.url !== 'about:blank' && new URL(frame.url).origin !== this.allowedOrigin) {
        // Keep an explicit opaque frame in evidence; unrelated support widgets
        // must not prevent navigating the PMS. No cross-origin DOM is read and
        // no ref from an inaccessible frame can become an executable action.
        frames.push({
          frameId: frame.frameId,
          url: new URL(frame.url).origin,
          documentId: 'out-of-scope',
          revision: 0,
          tree: [{ role: 'iframe', name: new URL(frame.url).origin, unavailable: 'CROSS_ORIGIN_FRAME' }],
          candidates: [],
        });
        continue;
      }
      await browser.scripting.executeScript({
        target: { tabId: this.tabId, frameIds: [frame.frameId] },
        func: navigationCursor,
        world: 'ISOLATED',
      });
      await browser.scripting.executeScript({
        target: { tabId: this.tabId, frameIds: [frame.frameId] },
        files: ['/pms-playwright-runtime.js'],
        world: 'ISOLATED',
      });
      const [result] = await browser.scripting.executeScript({
        target: { tabId: this.tabId, frameIds: [frame.frameId] },
        world: 'ISOLATED',
        args: [frame.frameId],
        func: (frameId: number) => {
          try {
            return { observation: globalThis.__stayflowPmsNavigationV1?.snapshot(frameId) };
          } catch {
            return { observation: undefined };
          }
        },
      });
      if (!result?.result?.observation) throw new Error('NAVIGATION_OBSERVATION_FAILED');
      frames.push(result.result.observation);
    }
    signal.throwIfAborted();
    return { frames };
  }

  async execute(
    action: BrowserRefAction,
    observation: BrowserObservation,
    approval: string,
    signal: AbortSignal,
  ): Promise<void> {
    if (!/^[A-Za-z0-9_-]{43}$/u.test(approval)) throw new Error('NAVIGATION_UNAPPROVED_ACTION');
    this.watch();
    if (action.kind === 'HOVER') await this.attach(signal);
    const liveFrames = await this.frames(signal);
    const liveFrame = liveFrames.find((item) => item.frameId === action.frameId);
    if (!liveFrame || (liveFrame.url !== 'about:blank' && new URL(liveFrame.url).origin !== this.allowedOrigin))
      throw new Error('NAVIGATION_FRAME_OUT_OF_SCOPE');
    const frame = observation.frames.find((item) => item.frameId === action.frameId);
    if (!frame || !frame.candidates.some((item) => item.ref === action.ref)) throw new Error('NAVIGATION_UNKNOWN_REF');
    signal.throwIfAborted();
    const cancel = () => {
      void browser.scripting
        .executeScript({
          target: { tabId: this.tabId, frameIds: [frame.frameId] },
          world: 'ISOLATED',
          func: () => globalThis.__stayflowPmsNavigationV1?.cancel(),
        })
        .catch(() => undefined);
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      if (action.kind === 'HOVER') {
        const [prepared] = await abortable(
          browser.scripting.executeScript({
            target: { tabId: this.tabId, frameIds: [frame.frameId] },
            world: 'ISOLATED',
            args: [{ ref: action.ref, documentId: frame.documentId, revision: frame.revision }],
            func: async (request) => globalThis.__stayflowPmsNavigationV1?.prepareHover(request),
          }),
          signal,
        );
        const ticket = prepared?.result?.ticket;
        if (!ticket) throw new Error('NAVIGATION_EXECUTION_FAILED');
        await this.frames(signal);
        if (!this.attached || this.detached) throw new Error('NAVIGATION_DEBUGGER_DETACHED');
        const [committed] = await abortable(
          browser.scripting.executeScript({
            target: { tabId: this.tabId, frameIds: [frame.frameId] },
            world: 'ISOLATED',
            args: [ticket],
            func: (value) => globalThis.__stayflowPmsNavigationV1?.commitHover(value),
          }),
          signal,
        );
        signal.throwIfAborted();
        const point = committed?.result;
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
          throw new Error('NAVIGATION_EXECUTION_FAILED');
        await abortable(
          browser.debugger.sendCommand({ tabId: this.tabId }, 'Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: point.x,
            y: point.y,
            button: 'none',
            buttons: 0,
          }),
          signal,
        );
        this.holding = true;
        signal.throwIfAborted();
        return;
      }
      const [result] = await abortable(
        browser.scripting.executeScript({
          target: { tabId: this.tabId, frameIds: [frame.frameId] },
          world: 'ISOLATED',
          args: [{ ref: action.ref, documentId: frame.documentId, revision: frame.revision }],
          // Runs in the page: it reports the runtime's error text, and only a known code leaves this module.
          func: async (input) => {
            try {
              return { clicked: (await globalThis.__stayflowPmsNavigationV1?.click(input))?.clicked === true };
            } catch (error) {
              return { clicked: false, code: error instanceof Error ? error.message : undefined };
            }
          },
        }),
        signal,
      );
      signal.throwIfAborted();
      if (!result?.result?.clicked) {
        const code = result?.result?.code;
        throw new Error(isBrowserExecutionCode(code) ? code : 'NAVIGATION_EXECUTION_FAILED');
      }
      // A click ends a held hover (the runtime stops marking it). The pointer leaves the page
      // too, or the menu it opened stays over the screen the click led to.
      if (this.holding && this.attached) {
        await abortable(
          browser.debugger.sendCommand({ tabId: this.tabId }, 'Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: -1,
            y: -1,
            button: 'none',
            buttons: 0,
          }),
          signal,
        );
      }
      this.holding = false;
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }

  async settle(signal: AbortSignal): Promise<void> {
    const requests = this.watch();
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      signal.throwIfAborted();
      const tab = await browser.tabs.get(this.tabId);
      if (tab.status === 'complete') {
        // Settled: no own-origin request in flight (background) and no resource completed from any origin (each frame)
        // for a quiet window, and the frames still. A request that begins while the frames settle (a field filling in
        // after a pause) sends the wait round again, until the cap.
        const cap = Date.now() + NETWORK_CAP;
        do {
          await requests.idle(NETWORK_QUIET, cap, signal);
          await this.settleFrames(signal);
        } while (!requests.quietFor(NETWORK_QUIET) && Date.now() < cap);
        signal.throwIfAborted();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('NAVIGATION_SETTLE_TIMEOUT');
  }

  /** Waits until the content of each frame of the PMS has stopped changing. */
  private async settleFrames(signal: AbortSignal): Promise<void> {
    for (const frame of await this.frames(signal)) {
      if (frame.url !== 'about:blank' && new URL(frame.url).origin !== this.allowedOrigin) continue;
      await browser.scripting.executeScript({
        target: { tabId: this.tabId, frameIds: [frame.frameId] },
        files: ['/pms-playwright-runtime.js'],
        world: 'ISOLATED',
      });
      const [result] = await abortable(
        browser.scripting.executeScript({
          target: { tabId: this.tabId, frameIds: [frame.frameId] },
          world: 'ISOLATED',
          args: [frame.frameId, NETWORK_QUIET],
          func: async (frameId: number, resourceQuiet: number) => {
            try {
              await globalThis.__stayflowPmsNavigationV1?.settle(frameId, resourceQuiet);
              return true;
            } catch {
              return false;
            }
          },
        }),
        signal,
      );
      if (result?.result !== true) throw new Error('NAVIGATION_SETTLE_TIMEOUT');
    }
  }

  async scroll(signal: AbortSignal): Promise<void> {
    for (const frame of await this.frames(signal)) {
      if (frame.url !== 'about:blank' && new URL(frame.url).origin !== this.allowedOrigin) continue;
      await browser.scripting.executeScript({
        target: { tabId: this.tabId, frameIds: [frame.frameId] },
        files: ['/pms-playwright-runtime.js'],
        world: 'ISOLATED',
      });
      const [result] = await abortable(
        browser.scripting.executeScript({
          target: { tabId: this.tabId, frameIds: [frame.frameId] },
          world: 'ISOLATED',
          func: () => globalThis.__stayflowPmsNavigationV1?.scroll(),
        }),
        signal,
      );
      if (!result?.result) throw new Error('NAVIGATION_EXECUTION_FAILED');
      if (!result.result.shown) throw new Error('NAVIGATION_TAB_HIDDEN');
    }
    signal.throwIfAborted();
  }

  /**
   * The address of the tab once it has stopped moving: a page reached by a chain of redirects (a sign-in that leads
   * through several start pages) is read only after it has settled, and again while the address changed meanwhile.
   */
  async settledAddress(signal: AbortSignal): Promise<string> {
    const deadline = Date.now() + MOVING_DEADLINE;
    for (;;) {
      const before = (await browser.tabs.get(this.tabId)).url;
      await this.settle(signal);
      const after = (await browser.tabs.get(this.tabId)).url;
      if (after && after === before) return after;
      if (Date.now() >= deadline) throw new Error('NAVIGATION_SETTLE_TIMEOUT');
    }
  }

  /** Where a tab showing `url` has landed, for the address asked for. */
  private landing(url: string | undefined, asked: string): BrowserLanding {
    if (url && withoutQuery(url) === withoutQuery(asked)) return { kind: 'SHOWN' };
    // The sign-in address is known once the person has signed in through it; until then any other page is taken for it.
    if (!url || !this.signIn || withoutQuery(url) === withoutQuery(this.signIn)) return { kind: 'SIGN_IN' };
    return { kind: 'MOVED', url };
  }

  async open(url: string, signal: AbortSignal): Promise<BrowserLanding> {
    signal.throwIfAborted();
    if (new URL(url).origin !== this.allowedOrigin) throw new Error('NAVIGATION_ORIGIN_CHANGED');
    this.watch();
    const current = await browser.tabs.get(this.tabId);
    // Already there: opening it again would reload the page under an observation.
    if (this.landing(current.url, url).kind === 'SHOWN') return { kind: 'SHOWN' };
    await browser.tabs.update(this.tabId, { url });
    // Loaded once the tab shows the address, or has finished loading wherever the PMS sent it. The sign-in page is a
    // landing as it is; another page of the PMS is read once settled.
    const deadline = Date.now() + MOVING_DEADLINE;
    let loading = false;
    for (;;) {
      if (Date.now() >= deadline) throw new Error('NAVIGATION_SETTLE_TIMEOUT');
      signal.throwIfAborted();
      const tab = await browser.tabs.get(this.tabId);
      if (tab.status !== 'complete') loading = true;
      else {
        const landed = this.landing(tab.url, url);
        if (landed.kind === 'SHOWN') break;
        if (loading) {
          if (landed.kind === 'SIGN_IN') return landed;
          break;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // A single-page PMS sends a signed-out tab to its login page from its own script, after the page has loaded
    // (KiotViet: some 700 ms later, the same document): the landing counts only once the page has settled.
    await this.settle(signal);
    return this.landing((await browser.tabs.get(this.tabId)).url, url);
  }
}

/** An address as an observation names it: no query, also none in a hash route. */
function withoutQuery(value: string) {
  const url = new URL(value);
  url.search = '';
  url.hash = url.hash.split('?')[0] ?? '';
  return url.href;
}
