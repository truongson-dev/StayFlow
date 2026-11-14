import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserObservation } from '@repo/shared/platform';
import { PmsNavigationBrowser } from './index';

const ORIGIN = 'https://pms.test';
const ENTRY = `${ORIGIN}/app/dashboard`;
const LOGIN = `${ORIGIN}/app/login`;
const tab = vi.hoisted(() => ({ url: '', status: 'complete', loads: [] as Array<{ url: string; status: string }> }));
// After `tabs.update`, each `tabs.get` reads the next state of the load.
const api = vi.hoisted(() => ({ update: vi.fn(), settle: vi.fn(), clicking: false }));
// The page's requests: the listeners the browser registered, as `chrome.webRequest` would call them.
const web = vi.hoisted(() => {
  const listeners = {
    begin: [] as Array<(details: { requestId: string }) => void>,
    end: [] as Array<(d: { requestId: string }) => void>,
  };
  const removed = vi.fn();
  const event = (list: Array<(details: { requestId: string }) => void>) => ({
    addListener: (listener: (details: { requestId: string }) => void) => list.push(listener),
    removeListener: removed,
  });
  return {
    listeners,
    removed,
    onBeforeRequest: event(listeners.begin),
    onCompleted: event(listeners.end),
    onErrorOccurred: event(listeners.end),
  };
});
vi.mock('wxt/browser', () => ({
  browser: {
    tabs: {
      get: async () => {
        const next = api.update.mock.calls.length ? tab.loads.shift() : undefined;
        if (next) Object.assign(tab, next);
        return { id: 7, url: tab.url, status: tab.status };
      },
      update: api.update,
    },
    webRequest: {
      onBeforeRequest: web.onBeforeRequest,
      onCompleted: web.onCompleted,
      onErrorOccurred: web.onErrorOccurred,
    },
    debugger: { onDetach: { removeListener: vi.fn() } },
    webNavigation: { getAllFrames: async () => [{ frameId: 0, url: tab.url }] },
    scripting: {
      executeScript: async (input: { files?: string[]; args?: unknown[]; func?: (...args: unknown[]) => unknown }) => {
        if (input.files) return [];
        // A click runs its function as the page would, against the runtime the test installs on the global.
        if (api.clicking) return [{ result: await input.func?.(...(input.args ?? [])) }];
        api.settle();
        return [{ result: true }];
      },
    },
  },
}));
beforeEach(() => {
  vi.clearAllMocks();
  api.settle.mockReset();
  web.listeners.begin.length = 0;
  web.listeners.end.length = 0;
  api.clicking = false;
  Object.assign(tab, { url: `${ORIGIN}/app/rooms`, status: 'complete', loads: [] });
});

const open = (signIn?: string) => new PmsNavigationBrowser(7, ORIGIN, signIn).open(ENTRY, new AbortController().signal);

it('arrives once the loaded page has settled on the address', async () => {
  tab.loads = [
    { url: ENTRY, status: 'loading' },
    { url: ENTRY, status: 'complete' },
  ];
  await expect(open(LOGIN)).resolves.toEqual({ kind: 'SHOWN' });
  expect(api.update).toHaveBeenCalledWith(7, { url: ENTRY });
  expect(api.settle).toHaveBeenCalled();
});
it('is signed out when a single-page PMS sends the loaded tab to its login page as it settles', async () => {
  tab.loads = [
    { url: ENTRY, status: 'loading' },
    { url: ENTRY, status: 'complete' },
  ];
  api.settle.mockImplementation(() => {
    tab.url = `${LOGIN}?expired=1`;
  });
  // The sign-in page is told by its screen: a query on it does not make it another page.
  await expect(open(LOGIN)).resolves.toEqual({ kind: 'SIGN_IN' });
});
it('is signed out when the load ends on the login page', async () => {
  tab.loads = [
    { url: ENTRY, status: 'loading' },
    { url: LOGIN, status: 'complete' },
  ];
  await expect(open(LOGIN)).resolves.toEqual({ kind: 'SIGN_IN' });
  expect(api.settle).not.toHaveBeenCalled();
});
it('is moved, not signed out, when the load ends on another page of the PMS, once that page has settled', async () => {
  tab.loads = [
    { url: ENTRY, status: 'loading' },
    { url: `${ORIGIN}/app/#/hotel`, status: 'complete' },
  ];
  await expect(open(LOGIN)).resolves.toEqual({ kind: 'MOVED', url: `${ORIGIN}/app/#/hotel` });
  expect(api.settle).toHaveBeenCalled();
});
it('is moved to where a single-page PMS sends the loaded tab on from its own script', async () => {
  tab.loads = [
    { url: ENTRY, status: 'loading' },
    { url: ENTRY, status: 'complete' },
  ];
  api.settle.mockImplementation(() => {
    tab.url = `${ORIGIN}/app/#/hotel`;
  });
  await expect(open(LOGIN)).resolves.toEqual({ kind: 'MOVED', url: `${ORIGIN}/app/#/hotel` });
});
it('takes any other page for the login page while the PMS sign-in address is not known', async () => {
  tab.loads = [
    { url: ENTRY, status: 'loading' },
    { url: `${ORIGIN}/app/#/hotel`, status: 'complete' },
  ];
  await expect(open()).resolves.toEqual({ kind: 'SIGN_IN' });
  expect(api.settle).not.toHaveBeenCalled();
});

it('reads the address of a tab only once it has stopped moving between pages', async () => {
  // A sign-in leads through two start pages before the PMS's own.
  const pages = [`${ORIGIN}/app/#/start`, `${ORIGIN}/app/#/home`, `${ORIGIN}/app/#/dashboard`];
  tab.url = `${ORIGIN}/app/#/login-done`;
  api.settle.mockImplementation(() => {
    const next = pages.shift();
    if (next) tab.url = next;
  });
  await expect(new PmsNavigationBrowser(7, ORIGIN).settledAddress(new AbortController().signal)).resolves.toBe(
    `${ORIGIN}/app/#/dashboard`,
  );
  expect(api.settle).toHaveBeenCalledTimes(4);
});
it('gives up on a tab that never stops moving', async () => {
  vi.useFakeTimers();
  try {
    api.settle.mockImplementation(() => {
      tab.url = `${tab.url}x`;
      vi.setSystemTime(Date.now() + 16_000);
    });
    const settled = expect(
      new PmsNavigationBrowser(7, ORIGIN).settledAddress(new AbortController().signal),
    ).rejects.toThrow('NAVIGATION_SETTLE_TIMEOUT');
    await vi.advanceTimersByTimeAsync(2000);
    await settled;
  } finally {
    vi.useRealTimers();
  }
});

const begin = (requestId: string) => web.listeners.begin.forEach((listener) => listener({ requestId }));
const end = (requestId: string) => web.listeners.end.forEach((listener) => listener({ requestId }));

it('settles at once on a quiet page, whose frames have stopped changing', async () => {
  const settled = new PmsNavigationBrowser(7, ORIGIN).settle(new AbortController().signal);
  await expect(settled).resolves.toBeUndefined();
  expect(api.settle).toHaveBeenCalledTimes(1);
});

it('does not settle while a request of the page is in flight, only after a quiet window', async () => {
  vi.useFakeTimers();
  try {
    let done = false;
    const settled = new PmsNavigationBrowser(7, ORIGIN).settle(new AbortController().signal).then(() => (done = true));
    begin('rooms');
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.settle).not.toHaveBeenCalled();
    end('rooms');
    await vi.advanceTimersByTimeAsync(400);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(300);
    await settled;
    expect(api.settle).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it('waits again when a request begins while the frames settle', async () => {
  vi.useFakeTimers();
  try {
    api.settle.mockImplementationOnce(() => begin('staged'));
    const settled = new PmsNavigationBrowser(7, ORIGIN).settle(new AbortController().signal);
    await vi.advanceTimersByTimeAsync(2000);
    expect(api.settle).toHaveBeenCalledTimes(1);
    end('staged');
    await vi.advanceTimersByTimeAsync(700);
    await settled;
    expect(api.settle).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it('settles at the cap when a request never ends', async () => {
  vi.useFakeTimers();
  try {
    const settled = new PmsNavigationBrowser(7, ORIGIN).settle(new AbortController().signal);
    begin('long-poll');
    await vi.advanceTimersByTimeAsync(5500);
    await expect(settled).resolves.toBeUndefined();
    expect(api.settle).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});

it('stops waiting for the page when the run is aborted', async () => {
  const controller = new AbortController();
  const settled = new PmsNavigationBrowser(7, ORIGIN).settle(controller.signal);
  begin('rooms');
  controller.abort(new Error('stopped'));
  await expect(settled).rejects.toThrow('stopped');
  expect(api.settle).not.toHaveBeenCalled();
});

it('watches the tab until it is dismissed, and then listens no more', async () => {
  const navigation = new PmsNavigationBrowser(7, ORIGIN);
  await navigation.settle(new AbortController().signal);
  await navigation.settle(new AbortController().signal);
  expect(web.listeners.begin).toHaveLength(1);
  await navigation.dismiss();
  expect(web.removed).toHaveBeenCalledTimes(3);
});

describe('executing an approved click', () => {
  const approval = 'A'.repeat(43);
  const page: BrowserObservation = {
    frames: [
      {
        frameId: 0,
        url: ENTRY,
        documentId: 'doc',
        revision: 1,
        tree: [],
        candidates: [{ frameId: 0, ref: 'e1', role: 'button', name: 'Open', ancestors: [] }],
      },
    ],
  };
  const click = (runtime: { click: () => Promise<{ clicked: boolean }> }) => {
    api.clicking = true;
    vi.stubGlobal('__stayflowPmsNavigationV1', runtime);
    return new PmsNavigationBrowser(7, ORIGIN).execute(
      { kind: 'CLICK', frameId: 0, ref: 'e1' },
      page,
      approval,
      new AbortController().signal,
    );
  };
  afterEach(() => vi.unstubAllGlobals());

  it('reports the code of the check that stopped the click', async () => {
    await expect(
      click({
        click: async () => {
          throw new Error('NAVIGATION_TARGET_COVERED');
        },
      }),
    ).rejects.toThrow(/^NAVIGATION_TARGET_COVERED$/);
  });
  it('never reports an error text of the page, only that the click failed', async () => {
    await expect(
      click({
        click: async () => {
          throw new Error('Click intercepted by Nguyen Van A 0912345678');
        },
      }),
    ).rejects.toThrow(/^NAVIGATION_EXECUTION_FAILED$/);
    await expect(click({ click: async () => ({ clicked: false }) })).rejects.toThrow(/^NAVIGATION_EXECUTION_FAILED$/);
  });
  it('clicks when the runtime does', async () => {
    await expect(click({ click: async () => ({ clicked: true }) })).resolves.toBeUndefined();
  });
});
