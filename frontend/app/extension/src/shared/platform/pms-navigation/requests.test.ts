import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchRequests, type RequestFilter, type WebRequestEvents } from './requests';

const ORIGIN = 'https://pms.test';

type Details = { requestId: string; tabId: number; url: string; type: NonNullable<RequestFilter['types']>[number] };

/** A `chrome.webRequest` that delivers an event only to the listeners whose filter matches it, as Chrome does. */
function fakeWebRequest() {
  const events = () => {
    const listeners = new Map<(details: Details) => undefined, RequestFilter>();
    return {
      listeners,
      addListener: (listener: (details: Details) => undefined, filter: RequestFilter) =>
        listeners.set(listener, filter),
      removeListener: (listener: (details: Details) => undefined) => listeners.delete(listener),
    };
  };
  const api = {
    onBeforeRequest: events(),
    onCompleted: events(),
    onErrorOccurred: events(),
  } satisfies WebRequestEvents;
  const matches = (filter: RequestFilter, details: Details) =>
    (filter.tabId === undefined || filter.tabId === details.tabId) &&
    (filter.types === undefined || filter.types.includes(details.type)) &&
    filter.urls.some((pattern) => details.url.startsWith(pattern.replace(/\*$/u, '')));
  const fire = (name: keyof typeof api, details: Partial<Details> & { requestId: string }) => {
    const full: Details = { tabId: 7, url: `${ORIGIN}/api/rooms`, type: 'xmlhttprequest', ...details };
    for (const [listener, filter] of api[name].listeners) if (matches(filter, full)) listener(full);
  };
  const listening = () => Object.values(api).reduce((total, event) => total + event.listeners.size, 0);
  return { api, fire, listening };
}

const signal = () => new AbortController().signal;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => vi.useRealTimers());

it('is quiet at once when no request was ever seen', async () => {
  const web = fakeWebRequest();
  const requests = watchRequests(web.api, 7, ORIGIN);
  expect(requests.quietFor(500)).toBe(true);
  await expect(requests.idle(500, Date.now() + 5000, signal())).resolves.toBe(true);
});

it('waits for a request in flight, then for the quiet window after it ends', async () => {
  const web = fakeWebRequest();
  const requests = watchRequests(web.api, 7, ORIGIN);
  web.fire('onBeforeRequest', { requestId: 'a' });
  let result: boolean | undefined;
  void requests.idle(500, Date.now() + 5000, signal()).then((value) => (result = value));
  await vi.advanceTimersByTimeAsync(3000);
  expect(result).toBeUndefined();
  web.fire('onCompleted', { requestId: 'a' });
  await vi.advanceTimersByTimeAsync(400);
  expect(result).toBeUndefined();
  await vi.advanceTimersByTimeAsync(200);
  expect(result).toBe(true);
});

it('counts a request that begins inside the quiet window as activity and ends on error as well', async () => {
  const web = fakeWebRequest();
  const requests = watchRequests(web.api, 7, ORIGIN);
  web.fire('onBeforeRequest', { requestId: 'a' });
  web.fire('onCompleted', { requestId: 'a' });
  await vi.advanceTimersByTimeAsync(400);
  expect(requests.quietFor(500)).toBe(false);
  web.fire('onBeforeRequest', { requestId: 'b' });
  await vi.advanceTimersByTimeAsync(1000);
  expect(requests.quietFor(500)).toBe(false);
  web.fire('onErrorOccurred', { requestId: 'b' });
  await vi.advanceTimersByTimeAsync(500);
  expect(requests.quietFor(500)).toBe(true);
});

it('gives up at the hard cap on a request that never ends', async () => {
  const web = fakeWebRequest();
  const requests = watchRequests(web.api, 7, ORIGIN);
  web.fire('onBeforeRequest', { requestId: 'long-poll' });
  let result: boolean | undefined;
  void requests.idle(500, Date.now() + 5000, signal()).then((value) => (result = value));
  await vi.advanceTimersByTimeAsync(4800);
  expect(result).toBeUndefined();
  await vi.advanceTimersByTimeAsync(300);
  expect(result).toBe(false);
  expect(requests.quietFor(500)).toBe(false);
});

it('is held by documents, scripts and data requests only', () => {
  const web = fakeWebRequest();
  const requests = watchRequests(web.api, 7, ORIGIN);
  const ignored: Details['type'][] = [
    'ping',
    'media',
    'websocket',
    'other',
    'image',
    'font',
    'stylesheet',
    'csp_report',
  ];
  for (const type of ignored) web.fire('onBeforeRequest', { requestId: type, type });
  expect(requests.quietFor(0)).toBe(true);
  const tracked: Details['type'][] = ['main_frame', 'sub_frame', 'script', 'xmlhttprequest'];
  for (const type of tracked) {
    web.fire('onBeforeRequest', { requestId: type, type });
    expect(requests.quietFor(0)).toBe(false);
    web.fire('onCompleted', { requestId: type, type });
    expect(requests.quietFor(0)).toBe(true);
  }
});

it('sees only the requests of its own tab and origin', () => {
  const web = fakeWebRequest();
  const mine = watchRequests(web.api, 7, ORIGIN);
  const other = watchRequests(web.api, 8, ORIGIN);
  web.fire('onBeforeRequest', { requestId: 'a', tabId: 8 });
  expect(mine.quietFor(0)).toBe(true);
  expect(other.quietFor(0)).toBe(false);
  web.fire('onBeforeRequest', { requestId: 'b', tabId: 7, url: 'https://tracker.example/pixel.js' });
  expect(mine.quietFor(0)).toBe(true);
  // The same id completing on its own tab does not release the other tab's request.
  web.fire('onCompleted', { requestId: 'a', tabId: 7 });
  expect(other.quietFor(0)).toBe(false);
});

it('removes its listeners when stopped and ends a wait that is still going', async () => {
  const web = fakeWebRequest();
  const requests = watchRequests(web.api, 7, ORIGIN);
  const other = watchRequests(web.api, 8, ORIGIN);
  expect(web.listening()).toBe(6);
  web.fire('onBeforeRequest', { requestId: 'a' });
  let result: boolean | undefined;
  void requests.idle(500, Date.now() + 60_000, signal()).then((value) => (result = value));
  await vi.advanceTimersByTimeAsync(1000);
  expect(result).toBeUndefined();
  requests.stop();
  await vi.advanceTimersByTimeAsync(100);
  expect(result).toBe(false);
  // Only this watch's listeners are gone, and nothing it saw is kept.
  expect(web.listening()).toBe(3);
  web.fire('onBeforeRequest', { requestId: 'b', tabId: 8 });
  expect(other.quietFor(0)).toBe(false);
  other.stop();
  expect(web.listening()).toBe(0);
});

it('stops waiting when the run is aborted', async () => {
  const web = fakeWebRequest();
  const requests = watchRequests(web.api, 7, ORIGIN);
  web.fire('onBeforeRequest', { requestId: 'a' });
  const controller = new AbortController();
  const waiting = expect(requests.idle(500, Date.now() + 60_000, controller.signal)).rejects.toThrow('stop');
  await vi.advanceTimersByTimeAsync(300);
  controller.abort(new Error('stop'));
  await vi.advanceTimersByTimeAsync(100);
  await waiting;
});
