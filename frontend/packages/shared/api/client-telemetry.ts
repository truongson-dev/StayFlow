/** Header every app request carries, `<app>/<version>`; the backend tags its metrics by the app part only. */
export const CLIENT_HEADER = 'X-StayFlow-Client';

export const CLIENT_APPS = ['extension', 'mobile', 'pwa', 'console'] as const;
export type ClientApp = (typeof CLIENT_APPS)[number];

/** Closed set the backend counts; it rejects any other value, so a new kind starts there. */
export const CLIENT_ERROR_KINDS = ['js_error', 'unhandled_rejection', 'render_error', 'api_5xx', 'network'] as const;
export type ClientErrorKind = (typeof CLIENT_ERROR_KINDS)[number];

const CLIENT_ERROR_PATH = '/api/telemetry/client-errors';
/** At most one report per kind inside this window. */
export const CLIENT_ERROR_INTERVAL_MS = 30_000;
const versionPattern = /^[0-9A-Za-z.+_-]{1,32}$/;

export interface ClientTelemetry {
  /** Value of `X-StayFlow-Client`. */
  readonly header: string;
  /**
   * Counts one client failure. Fire-and-forget: it never throws, never waits, never retries and never reports its own
   * failure. Only the kind leaves the device: no message, stack or URL.
   */
  report(kind: ClientErrorKind): void;
}

export interface ClientTelemetryOptions {
  app: ClientApp;
  /** The version the app already shows people; a missing or malformed one is sent as `unknown`. */
  version: string | undefined;
  baseUrl: string;
  /** Platform transport. The report is sent here directly, never through `createHttpClient`, so it cannot report itself. */
  fetcher?: typeof fetch;
  now?: () => number;
  /** Where `pagehide` and `pageshow` come from: the page's `window`. An app that has no page leaves it out. */
  lifecycle?: Pick<EventTarget, 'addEventListener'>;
}

/** The identity header alone, for transports that do not report failures (event streams). */
export type ClientIdentity = Pick<ClientTelemetry, 'header'>;

export function createClientTelemetry({
  app,
  version,
  baseUrl,
  fetcher = fetch,
  now = Date.now,
  lifecycle,
}: ClientTelemetryOptions): ClientTelemetry {
  const header = `${app}/${version !== undefined && versionPattern.test(version) ? version : 'unknown'}`;
  const lastSent = new Map<ClientErrorKind, number>();
  // Leaving the page cancels what is still on its way, and the browser rejects those requests like a lost connection,
  // after `pagehide`. Nothing was lost then, so no `network` failure is counted until the page is shown again.
  let leaving = false;
  lifecycle?.addEventListener('pagehide', () => (leaving = true));
  lifecycle?.addEventListener('pageshow', () => (leaving = false));
  return {
    header,
    report(kind) {
      try {
        if (kind === 'network' && leaving) return;
        const at = now();
        const previous = lastSent.get(kind);
        // A clock that moved backwards must not mute the kind for longer than one window.
        if (previous !== undefined && at >= previous && at - previous < CLIENT_ERROR_INTERVAL_MS) return;
        lastSent.set(kind, at);
        const url = `${baseUrl.replace(/\/$/, '')}${CLIENT_ERROR_PATH}`;
        // Public by design: the call carries the client header, never credentials, so no session logic can loop here.
        void Promise.resolve(
          fetcher(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', [CLIENT_HEADER]: header },
            body: JSON.stringify({ kind }),
            credentials: 'omit',
            cache: 'no-store',
          }),
        )
          .then((response) => response.body?.cancel())
          .catch(() => undefined);
      } catch {
        // Telemetry must never break the app it observes.
      }
    },
  };
}

/** What the observers read of an event; an `error` event carries the script's `message`. */
export type ClientErrorEvent = Event & { readonly message?: unknown };

/** The part of `window`, `self` or a worker scope the observers need. */
export interface ClientErrorEventTarget {
  addEventListener(type: 'error' | 'unhandledrejection', listener: (event: ClientErrorEvent) => void): void;
  removeEventListener(type: 'error' | 'unhandledrejection', listener: (event: ClientErrorEvent) => void): void;
}

/**
 * The browser raises these on `window` as an `error` event when a layout observer could not deliver every change in
 * one frame. No script failed and nothing is thrown, so they are not client errors.
 */
const resizeObserverNotice = /^ResizeObserver loop (?:limit exceeded|completed with undelivered notifications\.?)$/;

/** Reports uncaught script errors and unhandled promise rejections of one JS context; returns the cleanup. */
export function observeClientErrors(telemetry: Pick<ClientTelemetry, 'report'>, target: ClientErrorEventTarget) {
  const onError = (event: ClientErrorEvent) => {
    if (typeof event.message === 'string' && resizeObserverNotice.test(event.message)) return;
    telemetry.report('js_error');
  };
  const onRejection = () => telemetry.report('unhandled_rejection');
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}
