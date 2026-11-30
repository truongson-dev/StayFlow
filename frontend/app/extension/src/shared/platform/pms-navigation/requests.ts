import type { browser } from 'wxt/browser';

export type RequestFilter = Parameters<typeof browser.webRequest.onCompleted.addListener>[1];
type RequestListener = (details: { requestId: string }) => undefined;
type RequestEvent = {
  addListener(listener: RequestListener, filter: RequestFilter): unknown;
  removeListener(listener: RequestListener): unknown;
};
/** The three `chrome.webRequest` events a watch listens to; the browser's own, or a stand-in with these methods. */
export type WebRequestEvents = Record<'onBeforeRequest' | 'onCompleted' | 'onErrorOccurred', RequestEvent>;

/**
 * A page is settled when its tab has had no request in flight for `NETWORK_QUIET` ms and its frames have stopped
 * changing. 500 ms outlasts the pause of about 400 ms between the staged requests of one form (a field's value arrives
 * with its own request after the form shows) and stays under the runtime's longest quiet window (1000 ms). A request
 * that never ends (a long poll) holds the wait only until `NETWORK_CAP` ms, the runtime's own cap per frame.
 */
export const NETWORK_QUIET = 500;
export const NETWORK_CAP = 5000;

/** The requests of one PMS tab that are still on their way, as the background sees them. */
export type TabRequests = {
  /**
   * Resolves `true` once no request has been in flight for `quiet` ms, `false` when `until` (a clock time) comes
   * first or the watch has stopped; a request that never ends (a long poll) can therefore never hold a caller.
   */
  idle(quiet: number, until: number, signal: AbortSignal): Promise<boolean>;
  /** Whether no request is in flight now and none began or ended within the last `quiet` ms. */
  quietFor(quiet: number): boolean;
  /** Ends the watch: its listeners are removed and nothing is waited for any more. */
  stop(): void;
};

/**
 * Watches the requests the PMS page of `tabId` makes to its own origin, from `chrome.webRequest` (observing only, no
 * blocking). Only requests that bring or change what the page shows count: the documents, scripts and data requests
 * (fetch and XMLHttpRequest) of the tab. Beacons (`ping`), media, sockets and event streams (`websocket`, `other`) may
 * stay open for good, and images and fonts change nothing a reader sees, so none of them holds a page back.
 * Requests to another origin are not seen: the extension holds the PMS origin's host permission only.
 *
 * `chrome.webRequest` serializes nothing, but the benchmark's throwaway extension runs this very function through
 * `toString()`: it MUST stay self-contained (no imports, no outer scope).
 */
export function watchRequests(webRequest: WebRequestEvents, tabId: number, origin: string): TabRequests {
  const inFlight = new Set<string>();
  // Nothing seen yet means nothing to wait for: the watch begins before the click or the load it follows.
  let lastActivity = 0;
  let stopped = false;
  const filter = {
    tabId,
    urls: [`${origin}/*`],
    types: ['main_frame', 'sub_frame', 'xmlhttprequest', 'script'],
  } satisfies RequestFilter;
  const begin: RequestListener = (request) => {
    inFlight.add(request.requestId);
    lastActivity = Date.now();
    return undefined;
  };
  const end: RequestListener = (request) => {
    inFlight.delete(request.requestId);
    lastActivity = Date.now();
    return undefined;
  };
  webRequest.onBeforeRequest.addListener(begin, filter);
  webRequest.onCompleted.addListener(end, filter);
  webRequest.onErrorOccurred.addListener(end, filter);
  const quietFor = (quiet: number) => inFlight.size === 0 && Date.now() - lastActivity >= quiet;
  return {
    quietFor,
    async idle(quiet, until, signal) {
      for (;;) {
        signal.throwIfAborted();
        if (stopped) return false;
        if (quietFor(quiet)) return true;
        if (Date.now() >= until) return false;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    },
    stop() {
      stopped = true;
      webRequest.onBeforeRequest.removeListener(begin);
      webRequest.onCompleted.removeListener(end);
      webRequest.onErrorOccurred.removeListener(end);
      inFlight.clear();
    },
  };
}
