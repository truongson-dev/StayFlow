import { describe, expect, it, vi } from 'vitest';
import { createEventStreamClient, type SSEEvent } from './event-stream';

const baseUrl = 'https://example.invalid/api';
function streamResponse(text: string, bytewise = false) {
  const bytes = new TextEncoder().encode(text);
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        if (bytewise) for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        else controller.enqueue(bytes);
        controller.close();
      },
    }),
    { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
  );
}

describe('authenticated event stream', () => {
  it('decodes split UTF-8, CRLF and multiline named events without dispatching incomplete EOF', async () => {
    const events: SSEEvent[] = [];
    const client = createEventStreamClient({
      baseUrl,
      fetcher: async () =>
        streamResponse(
          '\ufeff: heartbeat\r\nid: 7\r\nevent: resync\r\ndata: tiếng Việt 🏨\r\ndata: next\r\n\r\ndata:\r\n\r\ndata: incomplete',
          true,
        ),
    });
    await client.subscribe('/stream', { onEvent: (event) => events.push(event) });
    expect(events).toEqual([
      { event: 'resync', data: 'tiếng Việt 🏨\nnext', id: '7' },
      { event: 'message', data: '', id: '7' },
    ]);
  });

  it('handles bare CR separators, comments, empty id reset and invalid id fields', async () => {
    const events: SSEEvent[] = [];
    const client = createEventStreamClient({
      baseUrl,
      fetcher: async () =>
        streamResponse('id: first\r\r: keepalive\rdata: one\r\rid: bad\0id\rdata: two\r\rid\rdata: three\r\r'),
    });
    await client.subscribe('/stream', { onEvent: (event) => events.push(event) });
    expect(events.map((event) => [event.id, event.data])).toEqual([
      ['first', 'one'],
      ['first', 'two'],
      ['', 'three'],
    ]);
  });

  it('reads credentials on every subscribe and forbids redirects', async () => {
    let token = 'first';
    const authorization: (string | null)[] = [];
    const client = createEventStreamClient({
      baseUrl,
      getHeaders: () => ({ Authorization: `Bearer ${token}` }),
      fetcher: async (url, init) => {
        expect(String(url)).toBe(`${baseUrl}/stream`);
        expect(new Headers(init?.headers).get('accept')).toBe('text/event-stream');
        expect(init?.redirect).toBe('error');
        authorization.push(new Headers(init?.headers).get('authorization'));
        return streamResponse('');
      },
    });
    await client.subscribe('/stream', { onEvent: vi.fn() });
    token = 'rotated';
    await client.subscribe('/stream', { onEvent: vi.fn() });
    expect(authorization).toEqual(['Bearer first', 'Bearer rotated']);
  });

  it.each(['https://other.invalid/stream', '//other.invalid', '\\other.invalid', ' /stream'])(
    'rejects unsafe path %s before credentials',
    async (path) => {
      const getHeaders = vi.fn();
      const client = createEventStreamClient({ baseUrl, getHeaders });
      await expect(client.subscribe(path, { onEvent: vi.fn() })).rejects.toMatchObject({
        error: { kind: 'validation' },
      });
      expect(getHeaders).not.toHaveBeenCalled();
    },
  );

  it('normalizes backend errors and empty HTTP failures', async () => {
    for (const [body, status, expected] of [
      [JSON.stringify({ code: 'FORBIDDEN', detail: 'No access' }), 403, { code: 'FORBIDDEN', message: 'No access' }],
      ['', 503, { message: 'API request failed' }],
    ] as const) {
      const client = createEventStreamClient({
        baseUrl,
        fetcher: async () => new Response(body, { status, headers: { 'retry-after': '4' } }),
      });
      await expect(client.subscribe('/stream', { onEvent: vi.fn() })).rejects.toMatchObject({
        error: { kind: 'http', status, retryAfterSeconds: 4, ...expected },
      });
    }
  });

  it('cancels a blocked reader on abort and emits no later events', async () => {
    const abort = new AbortController();
    const cancel = vi.fn();
    const onEvent = vi.fn(() => abort.abort());
    const client = createEventStreamClient({
      baseUrl,
      fetcher: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('data: first\n\ndata: forbidden\n\n'));
            },
            cancel,
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        ),
    });
    await expect(client.subscribe('/stream', { signal: abort.signal, onEvent })).rejects.toMatchObject({
      error: { kind: 'aborted' },
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(onEvent).toHaveBeenCalledOnce();
  });

  it('aborts during an indefinitely pending read', async () => {
    const abort = new AbortController();
    const cancel = vi.fn();
    const client = createEventStreamClient({
      baseUrl,
      fetcher: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull() {
              queueMicrotask(() => abort.abort());
            },
            cancel,
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        ),
    });
    await expect(client.subscribe('/stream', { signal: abort.signal, onEvent: vi.fn() })).rejects.toMatchObject({
      error: { kind: 'aborted' },
    });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('rejects pre-aborted connections, wrong content types and oversized incomplete events', async () => {
    const abort = new AbortController();
    abort.abort();
    const fetcher = vi.fn();
    await expect(
      createEventStreamClient({ baseUrl, fetcher }).subscribe('/stream', { signal: abort.signal, onEvent: vi.fn() }),
    ).rejects.toMatchObject({ error: { kind: 'aborted' } });
    expect(fetcher).not.toHaveBeenCalled();
    for (const response of [new Response('{}'), streamResponse(`data: ${'x'.repeat(1_048_576)}`)]) {
      await expect(
        createEventStreamClient({ baseUrl, fetcher: async () => response }).subscribe('/stream', { onEvent: vi.fn() }),
      ).rejects.toMatchObject({ error: { kind: 'validation' } });
    }
  });
});

describe('event stream credential recovery', () => {
  const rejection = () => Response.json({ code: 'AUTHENTICATION_FAILED' }, { status: 401 });
  it('renews after a 401 and connects once more with the new credentials', async () => {
    let token = 'old';
    const bearers: (string | null)[] = [];
    const events: SSEEvent[] = [];
    const renew = vi.fn(async () => {
      token = 'new';
      return true;
    });
    const client = createEventStreamClient({
      baseUrl,
      getHeaders: () => ({ Authorization: `Bearer ${token}` }),
      recoverCredentials: { scope: () => 1, renew },
      fetcher: async (_url, init) => {
        bearers.push(new Headers(init?.headers).get('authorization'));
        return bearers.length === 1 ? rejection() : streamResponse('data: hello\n\n');
      },
    });
    await client.subscribe('/stream', { onEvent: (event) => events.push(event) });
    expect(renew).toHaveBeenCalledOnce();
    expect(bearers).toEqual(['Bearer old', 'Bearer new']);
    expect(events).toEqual([{ event: 'message', data: 'hello' }]);
  });

  it('surfaces a second 401 and a refused renewal as the 401', async () => {
    for (const renewed of [true, false]) {
      const fetcher = vi.fn(async () => rejection());
      const client = createEventStreamClient({
        baseUrl,
        getHeaders: () => ({ Authorization: 'Bearer old' }),
        recoverCredentials: { scope: () => 1, renew: async () => renewed },
        fetcher,
      });
      await expect(client.subscribe('/stream', { onEvent: () => undefined })).rejects.toMatchObject({
        error: { kind: 'http', status: 401 },
      });
      expect(fetcher).toHaveBeenCalledTimes(renewed ? 2 : 1);
    }
  });
});
