import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  CLIENT_ERROR_INTERVAL_MS,
  CLIENT_ERROR_KINDS,
  CLIENT_HEADER,
  createClientTelemetry,
  createEventStreamClient,
  createHttpClient,
  observeClientErrors,
  type ClientErrorEvent,
  type ClientErrorEventTarget,
} from './index';

const baseUrl = 'https://api.example.invalid';

function setup(options: { fetcher?: typeof fetch; now?: () => number; lifecycle?: EventTarget } = {}) {
  const sent: { url: string; init: RequestInit }[] = [];
  const fetcher: typeof fetch =
    options.fetcher ??
    (async (url, init) => {
      sent.push({ url: String(url), init: init ?? {} });
      return new Response(null, { status: 204 });
    });
  const now = options.now ?? vi.fn(() => 0);
  const telemetry = createClientTelemetry({
    app: 'console',
    version: '0.1.13',
    baseUrl,
    fetcher,
    now,
    lifecycle: options.lifecycle,
  });
  return { telemetry, sent, now };
}

describe('client identity header', () => {
  it('is <app>/<version>, and an unreadable version is sent as unknown', () => {
    expect(setup().telemetry.header).toBe('console/0.1.13');
    for (const version of [undefined, '', 'has space', 'x'.repeat(33), '1.0\r\nInjected: 1']) {
      expect(createClientTelemetry({ app: 'mobile', version, baseUrl }).header).toBe('mobile/unknown');
    }
  });
  it('rides every kind of HTTP request, and a caller cannot replace it', async () => {
    const seen: (string | null)[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      seen.push(new Headers(init?.headers).get(CLIENT_HEADER));
      return new Response('{}', { status: 200 });
    };
    const { telemetry } = setup();
    const client = createHttpClient({ baseUrl, fetcher, telemetry });
    await client.request('/a', z.object({}));
    await client.request('/b', z.object({}), { method: 'POST', json: { value: 1 } });
    await client.request('/c', z.object({}), {
      method: 'PUT',
      body: new FormData(),
      headers: { [CLIENT_HEADER]: 'x/1' },
    });
    await client.requestBlob('/d');
    await client.requestVoid('/e', { method: 'DELETE', omitAuthorization: true }).catch(() => undefined);
    expect(seen).toEqual(Array(5).fill('console/0.1.13'));
  });
  it('is sent again when a rejected credential is renewed and the request is resent', async () => {
    const seen: (string | null)[] = [];
    let status = 401;
    const fetcher: typeof fetch = async (_url, init) => {
      seen.push(new Headers(init?.headers).get(CLIENT_HEADER));
      const response = new Response('{}', { status });
      status = 200;
      return response;
    };
    const client = createHttpClient({
      baseUrl,
      fetcher,
      telemetry: setup().telemetry,
      getHeaders: () => ({ Authorization: 'Bearer t' }),
      recoverCredentials: { scope: () => 1, renew: async () => true },
    });
    expect((await client.request('/a', z.object({}))).ok).toBe(true);
    expect(seen).toEqual(['console/0.1.13', 'console/0.1.13']);
  });
  it('rides event-stream connections', async () => {
    const seen: (string | null)[] = [];
    const client = createEventStreamClient({
      baseUrl,
      telemetry: setup().telemetry,
      fetcher: async (_url, init) => {
        seen.push(new Headers(init?.headers).get(CLIENT_HEADER));
        return new Response('', { headers: { 'content-type': 'text/event-stream' } });
      },
    });
    await client.subscribe('/api/stream', { onEvent: () => undefined });
    await client.subscribe('/api/stream', { method: 'POST', json: {}, onEvent: () => undefined });
    expect(seen).toEqual(['console/0.1.13', 'console/0.1.13']);
  });
  it('is absent only when the caller is not an app', async () => {
    const seen: (string | null)[] = [];
    const client = createHttpClient({
      baseUrl,
      fetcher: async (_url, init) => {
        seen.push(new Headers(init?.headers).get(CLIENT_HEADER));
        return new Response('{}');
      },
    });
    await client.request('/a', z.object({}));
    expect(seen).toEqual([null]);
  });
});

describe('client error reports', () => {
  it('posts only the kind, as JSON, with the client header and no credentials', async () => {
    const { telemetry, sent } = setup();
    for (const kind of CLIENT_ERROR_KINDS) telemetry.report(kind);
    expect(sent.map((request) => request.url)).toEqual(Array(5).fill(`${baseUrl}/api/telemetry/client-errors`));
    expect(sent.map((request) => request.init.body)).toEqual(
      CLIENT_ERROR_KINDS.map((kind) => JSON.stringify({ kind })),
    );
    const first = sent[0]!.init;
    expect(first.method).toBe('POST');
    expect(first.credentials).toBe('omit');
    expect(first.headers).toEqual({ 'content-type': 'application/json', [CLIENT_HEADER]: 'console/0.1.13' });
  });
  it('sends at most one report per kind inside 30 seconds, and again once the window has passed', () => {
    let at = 1_000;
    const { telemetry, sent } = setup({ now: () => at });
    telemetry.report('js_error');
    telemetry.report('js_error');
    telemetry.report('network');
    at += CLIENT_ERROR_INTERVAL_MS - 1;
    telemetry.report('js_error');
    expect(sent).toHaveLength(2);
    at += 1;
    telemetry.report('js_error');
    expect(sent).toHaveLength(3);
  });
  it('is not muted for longer than one window by a clock that moved backwards', () => {
    let at = 1_000_000;
    const { telemetry, sent } = setup({ now: () => at });
    telemetry.report('js_error');
    at = 5;
    telemetry.report('js_error');
    expect(sent).toHaveLength(2);
  });
  it('does not count a network failure while the page is leaving, and counts it again once shown', () => {
    const lifecycle = new EventTarget();
    const { telemetry, sent } = setup({ lifecycle });
    lifecycle.dispatchEvent(new Event('pagehide'));
    telemetry.report('network');
    expect(sent).toHaveLength(0);
    // Leaving the page explains no other failure, and a report it swallowed did not use up the window of its kind.
    telemetry.report('api_5xx');
    expect(sent).toHaveLength(1);
    lifecycle.dispatchEvent(new Event('pageshow'));
    telemetry.report('network');
    expect(sent.map((request) => request.init.body)).toEqual([
      JSON.stringify({ kind: 'api_5xx' }),
      JSON.stringify({ kind: 'network' }),
    ]);
  });
  it('never throws or rejects, whatever the transport does', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    for (const fetcher of [
      (async () => {
        throw new TypeError('offline');
      }) as typeof fetch,
      (() => {
        throw new Error('sync failure');
      }) as typeof fetch,
      (async () => ({}) as Response) as typeof fetch,
      (async () => new Response('server down', { status: 503 })) as typeof fetch,
    ]) {
      const { telemetry } = setup({ fetcher });
      expect(() => telemetry.report('js_error')).not.toThrow();
    }
    expect(() =>
      setup({
        now: () => {
          throw new Error('clock');
        },
      }).telemetry.report('network'),
    ).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 10));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});

describe('failure reporting cannot loop', () => {
  it('reports an unreachable API and a 5xx answer once, and not its own failing report', async () => {
    const calls: string[] = [];
    const fetcher: typeof fetch = async (url) => {
      calls.push(String(url));
      throw new TypeError('offline');
    };
    const telemetry = createClientTelemetry({ app: 'pwa', version: '0.1.13', baseUrl, fetcher, now: () => 0 });
    const client = createHttpClient({ baseUrl, fetcher, telemetry });
    for (let index = 0; index < 5; index += 1) await client.request('/a', z.object({}));
    await new Promise((resolve) => setTimeout(resolve, 10));
    // Five failed API calls, one throttled report; the report's own failure triggers nothing further.
    expect(calls.filter((url) => url.endsWith('/api/telemetry/client-errors'))).toHaveLength(1);
    expect(calls).toHaveLength(6);
  });
  it('reports 5xx through the shared transport but not 4xx, validation or cancellation', async () => {
    const reports: string[] = [];
    const telemetry = { header: 'pwa/0.1.13', report: (kind: string) => reports.push(kind) };
    const controller = new AbortController();
    const answers: Record<string, () => Response | Promise<Response>> = {
      '/server': () => new Response('', { status: 500 }),
      '/gateway': () => new Response('', { status: 502 }),
      '/client': () => new Response('', { status: 404 }),
      '/invalid': () => new Response('"text"'),
      '/aborted': () => {
        controller.abort();
        throw new DOMException('aborted', 'AbortError');
      },
    };
    const client = createHttpClient({
      baseUrl,
      fetcher: async (url) => answers[new URL(String(url)).pathname]!(),
      telemetry,
    });
    for (const path of Object.keys(answers)) await client.request(path, z.object({}), { signal: controller.signal });
    expect(reports).toEqual(['api_5xx', 'api_5xx']);
  });
  it('does not count a failure that happens before the request leaves the device', async () => {
    const reports: string[] = [];
    const client = createHttpClient({
      baseUrl,
      fetcher: async () => new Response('{}'),
      telemetry: { header: 'pwa/0.1.13', report: (kind) => reports.push(kind) },
      getHeaders: () => {
        throw new Error('Session changed');
      },
    });
    expect((await client.request('/a', z.object({}))).ok).toBe(false);
    expect(reports).toEqual([]);
  });
  it('counts an unreachable API as network', async () => {
    const reports: string[] = [];
    const client = createHttpClient({
      baseUrl,
      fetcher: async () => {
        throw new TypeError('offline');
      },
      telemetry: { header: 'pwa/0.1.13', report: (kind) => reports.push(kind) },
    });
    await client.request('/a', z.object({}));
    expect(reports).toEqual(['network']);
  });
});

describe('observeClientErrors', () => {
  function observe() {
    const listeners = new Map<string, (event: ClientErrorEvent) => void>();
    const target: ClientErrorEventTarget = {
      addEventListener: (type, listener) => void listeners.set(type, listener),
      removeEventListener: (type, listener) => {
        if (listeners.get(type) === listener) listeners.delete(type);
      },
    };
    const reports: string[] = [];
    const stop = observeClientErrors({ report: (kind) => reports.push(kind) }, target);
    const raise = (type: string, event: Event & { message?: unknown } = new Event(type)) =>
      listeners.get(type)?.(event);
    return { listeners, reports, stop, raise };
  }

  it('reports uncaught errors and unhandled rejections until it is cleaned up', () => {
    const { listeners, reports, stop, raise } = observe();
    raise('error');
    raise('unhandledrejection');
    expect(reports).toEqual(['js_error', 'unhandled_rejection']);
    stop();
    expect(listeners.size).toBe(0);
  });

  it('does not count the ResizeObserver notices the browser raises as errors, whatever else says', () => {
    const { reports, raise } = observe();
    for (const message of [
      'ResizeObserver loop completed with undelivered notifications.',
      'ResizeObserver loop limit exceeded',
    ])
      raise('error', Object.assign(new Event('error'), { message }));
    expect(reports).toEqual([]);
    for (const message of ['ResizeObserver loop failed', 'Uncaught TypeError: x is not a function', undefined])
      raise('error', Object.assign(new Event('error'), { message }));
    expect(reports).toEqual(['js_error', 'js_error', 'js_error']);
  });
});
