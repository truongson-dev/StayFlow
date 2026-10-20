import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiRequestError, createHttpClient, createQueryClient, shouldRetryQuery, unwrapApiResult } from './index';

describe('shared infrastructure public API', () => {
  it('validates successful responses', async () => {
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async () => new Response(JSON.stringify({ value: 1 })),
    });
    expect(await client.request('/demo', z.object({ value: z.number() }))).toEqual({ ok: true, data: { value: 1 } });
  });
  it('normalizes HTTP, invalid payload and network errors', async () => {
    for (const [fetcher, kind] of [
      [async () => new Response('', { status: 503 }), 'http'],
      [async () => new Response('{}'), 'validation'],
      [
        async () => {
          throw new Error('offline');
        },
        'network',
      ],
    ] as const) {
      const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
      const result = await client.request('/demo', z.string());
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.kind).toBe(kind);
    }
  });
  it('distinguishes cancellation and stream failures after response headers', async () => {
    for (const [error, kind] of [
      [Object.assign(new Error('cancelled'), { name: 'AbortError' }), 'aborted'],
      [new TypeError('stream disconnected'), 'network'],
      [new SyntaxError('invalid JSON'), 'validation'],
    ] as const) {
      const response = new Response('{}');
      response.json = async () => {
        throw error;
      };
      const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher: async () => response });
      const result = await client.request('/demo', z.string());
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.kind).toBe(kind);
    }
  });
  it('creates independent query caches', () => {
    const first = createQueryClient();
    const second = createQueryClient();
    first.setQueryData(['demo'], 'one');
    expect(second.getQueryData(['demo'])).toBeUndefined();
    first.clear();
    second.clear();
  });
});

describe('HTTP boundary contract', () => {
  it('serializes query and JSON, resolves live credentials, and lets request headers override them', async () => {
    let token = 'first';
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://example.invalid/api/',
      getHeaders: () => ({ Authorization: `Bearer ${token}` }),
      fetcher: async (url, init) => {
        calls.push({ url: String(url), init });
        return new Response(null, { status: 204 });
      },
    });
    const signal = new AbortController().signal;
    expect(
      await client.request('/example?keep=yes', z.undefined(), {
        method: 'POST',
        query: { name: 'a & b', enabled: false, page: 0, absent: null },
        json: { value: 1 },
        signal,
      }),
    ).toEqual({ ok: true, data: undefined });
    token = 'second';
    await client.request('/example', z.undefined());
    await client.request('/example', z.undefined(), { headers: { Authorization: 'Bearer explicit' } });
    expect(calls[0]?.url).toBe('https://example.invalid/api/example?keep=yes&name=a+%26+b&enabled=false&page=0');
    expect(calls[0]?.init?.signal).toBe(signal);
    expect(calls[0]?.init?.body).toBe('{"value":1}');
    expect(new Headers(calls[0]?.init?.headers).get('content-type')).toBe('application/json');
    expect(calls.map((call) => new Headers(call.init?.headers).get('authorization'))).toEqual([
      'Bearer first',
      'Bearer second',
      'Bearer explicit',
    ]);
  });

  it('preserves backend code-only failures and HTTP status with bounded optional metadata', async () => {
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async () =>
        new Response(JSON.stringify({ code: 'INVALID_LOGIN_TICKET' }), {
          status: 401,
          headers: { 'x-request-id': 'request-1' },
        }),
    });
    const result = await client.request('/example', z.unknown());
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'http',
        status: 401,
        code: 'INVALID_LOGIN_TICKET',
        message: 'API request failed',
        requestId: 'request-1',
      },
    });
    expect(() => unwrapApiResult(result)).toThrow(ApiRequestError);
  });

  it('sends the live UI language unless the request overrides it, and keeps error params', async () => {
    let language = 'vi';
    const languages: (string | null)[] = [];
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      getLanguage: () => language,
      fetcher: async (_url, init) => {
        languages.push(new Headers(init?.headers).get('accept-language'));
        return new Response(JSON.stringify({ code: 'TASK_SELF_CLAIM_CLOSED', params: { minutes: 5 } }), {
          status: 409,
        });
      },
    });
    const result = await client.request('/example', z.unknown());
    language = 'ko';
    await client.request('/example', z.unknown());
    await client.request('/example', z.unknown(), { headers: { 'Accept-Language': 'en' } });
    expect(languages).toEqual(['vi', 'ko', 'en']);
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'http',
        status: 409,
        code: 'TASK_SELF_CLAIM_CLOSED',
        params: { minutes: 5 },
        message: 'API request failed',
      },
    });
  });

  it('does not expose arbitrary error body fields or malformed proxy bodies', async () => {
    for (const body of [
      '<html>Bad gateway</html>',
      '{"code":12,"message":"bad"}',
      JSON.stringify({ message: 'x'.repeat(2049) }),
    ]) {
      const client = createHttpClient({
        baseUrl: 'https://example.invalid',
        fetcher: async () => new Response(body, { status: 502 }),
      });
      expect(await client.request('/example', z.unknown())).toEqual({
        ok: false,
        error: { kind: 'http', status: 502, message: 'API request failed' },
      });
    }
  });

  it('preserves valid backend messages and rejects invalid request inputs without fetching', async () => {
    let calls = 0;
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async () => {
        calls += 1;
        return new Response('{"code":"INVALID_INPUT","message":"Missing field"}', { status: 400 });
      },
    });
    await expect(client.request('/example', z.unknown())).resolves.toMatchObject({
      error: { code: 'INVALID_INPUT', message: 'Missing field' },
    });
    for (const path of ['https://other.invalid', '//other.invalid']) {
      await expect(client.request(path, z.unknown())).resolves.toMatchObject({ error: { kind: 'validation' } });
    }
    await expect(client.request('/example', z.unknown(), { body: 'a', json: {} })).resolves.toMatchObject({
      error: { kind: 'validation' },
    });
    expect(calls).toBe(1);
  });

  it('does not send a request cancelled while waiting for credentials', async () => {
    const controller = new AbortController();
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      getHeaders: async () => {
        controller.abort('navigation');
        return {};
      },
      fetcher: async () => {
        throw new Error('Must not fetch');
      },
    });
    await expect(client.request('/example', z.unknown(), { signal: controller.signal })).resolves.toMatchObject({
      error: { kind: 'aborted' },
    });
  });

  it('does not send pre-aborted requests and preserves nonstandard abort reasons', async () => {
    const controller = new AbortController();
    controller.abort('navigation');
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async () => {
        throw new Error('Must not fetch');
      },
    });
    await expect(client.request('/example', z.unknown(), { signal: controller.signal })).resolves.toMatchObject({
      ok: false,
      error: { kind: 'aborted' },
    });
  });

  it('retries only transient query failures once and never retries mutations', async () => {
    expect(shouldRetryQuery(0, new ApiRequestError({ kind: 'network', message: 'offline' }))).toBe(true);
    for (const kind of ['validation', 'aborted'] as const) {
      expect(shouldRetryQuery(0, new ApiRequestError({ kind, message: kind }))).toBe(false);
    }
    for (const status of [400, 401, 403, 404, 409, 429]) {
      expect(shouldRetryQuery(0, new ApiRequestError({ kind: 'http', status, message: 'failure' }))).toBe(false);
    }
    const unavailable = new ApiRequestError({ kind: 'http', status: 503, message: 'unavailable' });
    expect(shouldRetryQuery(0, unavailable)).toBe(true);
    expect(shouldRetryQuery(1, unavailable)).toBe(false);
    expect(shouldRetryQuery(0, new Error('programming error'))).toBe(false);
    const client = createQueryClient();
    let attempts = 0;
    const mutation = client.getMutationCache().build(client, {
      mutationFn: async () => {
        attempts += 1;
        return unwrapApiResult({ ok: false, error: { kind: 'http', status: 503, message: 'unavailable' } });
      },
    });
    await expect(mutation.execute(undefined)).rejects.toBeInstanceOf(ApiRequestError);
    expect(attempts).toBe(1);
    expect(mutation.state.status).toBe('error');
    client.clear();
  });
});

describe('heterogeneous backend errors and binary transport', () => {
  it('omits inherited and explicit Authorization only for a public exchange', async () => {
    const headers: Headers[] = [];
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      getHeaders: () => ({ Authorization: 'Bearer expired', 'x-client': 'extension' }),
      fetcher: async (_url, init) => {
        headers.push(new Headers(init?.headers));
        return new Response(null, { status: 204 });
      },
    });
    await client.request('/exchange', z.undefined(), {
      omitAuthorization: true,
      headers: { authorization: 'Bearer also-expired' },
    });
    await client.request('/private', z.undefined());
    expect(headers[0]?.has('authorization')).toBe(false);
    expect(headers[0]?.get('x-client')).toBe('extension');
    expect(headers[1]?.get('authorization')).toBe('Bearer expired');
  });
  it('preserves Property and Configuration codes with nullable messages', async () => {
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async () => new Response(JSON.stringify({ code: 'PROPERTY_FORBIDDEN', message: null }), { status: 403 }),
    });
    expect(await client.request('/example', z.unknown())).toEqual({
      ok: false,
      error: {
        kind: 'http',
        status: 403,
        code: 'PROPERTY_FORBIDDEN',
        message: 'API request failed',
      },
    });
  });
  it.each(['SUBSCRIPTION_CONFLICT', 'SUBSCRIPTION_CAPACITY_EXCEEDED'])(
    'preserves %s when the backend serializes empty error params as null',
    async (code) => {
      const client = createHttpClient({
        baseUrl: 'https://example.invalid',
        fetcher: async () =>
          new Response(JSON.stringify({ code, params: null, message: 'Subscription conflict' }), { status: 409 }),
      });
      expect(await client.request('/example', z.unknown())).toEqual({
        ok: false,
        error: {
          kind: 'http',
          status: 409,
          code,
          message: 'Subscription conflict',
        },
      });
    },
  );
  it('keeps the code of the native-money 409 whose params are the backend flat counts', async () => {
    const body = {
      code: 'PROPERTY_PMS_NATIVE_MONEY_OPEN',
      params: {
        inHouseCount: 1,
        awaitingBookingCount: 1,
        depositCount: 0,
        openBalanceCount: 2,
        openCashShiftCount: 1,
        debtCount: 0,
      },
      message: 'Settle what StayFlow still holds before leaving native StayFlow mode',
    };
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async () => new Response(JSON.stringify(body), { status: 409 }),
    });
    expect(await client.request('/example', z.unknown())).toEqual({
      ok: false,
      error: { kind: 'http', status: 409, code: body.code, params: body.params, message: body.message },
    });
  });
  it('preserves Communication ProblemDetail and cooldown delta-seconds', async () => {
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async () =>
        new Response(
          JSON.stringify({
            type: 'about:blank',
            title: 'Conflict',
            status: 409,
            detail: 'Conversation membership changed',
            code: 'COMMUNICATION_CONFLICT',
          }),
          {
            status: 409,
            headers: { 'retry-after': '12' },
          },
        ),
    });
    expect(await client.request('/example', z.unknown())).toEqual({
      ok: false,
      error: {
        kind: 'http',
        status: 409,
        code: 'COMMUNICATION_CONFLICT',
        message: 'Conversation membership changed',
        retryAfterSeconds: 12,
      },
    });
  });

  it('keeps empty security 403 and ignores malformed retry timing', async () => {
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async () => new Response('', { status: 403, headers: { 'retry-after': '-10' } }),
    });
    expect(await client.requestBlob('/content')).toEqual({
      ok: false,
      error: { kind: 'http', status: 403, message: 'API request failed' },
    });
  });

  it('downloads authenticated bytes and preserves binary stream cancellation', async () => {
    let authorization = '';
    const controller = new AbortController();
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      getHeaders: () => ({ Authorization: 'Bearer token' }),
      fetcher: async (_url, init) => {
        authorization = new Headers(init?.headers).get('authorization') ?? '';
        expect(new Headers(init?.headers).get('accept')).toBe('*/*');
        expect(init?.signal).toBe(controller.signal);
        return new Response(new Uint8Array([0, 255, 1]), { headers: { 'content-type': 'image/png' } });
      },
    });
    const result = await client.requestBlob('/content', { signal: controller.signal });
    expect(authorization).toBe('Bearer token');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.type).toBe('image/png');
      expect([...new Uint8Array(await result.data.arrayBuffer())]).toEqual([0, 255, 1]);
    }
    const response = new Response('data');
    response.blob = async () => {
      throw Object.assign(new Error('cancelled'), { name: 'AbortError' });
    };
    const cancelled = createHttpClient({ baseUrl: 'https://example.invalid', fetcher: async () => response });
    expect(await cancelled.requestBlob('/content')).toMatchObject({ ok: false, error: { kind: 'aborted' } });
  });
});

describe('explicit void endpoints', () => {
  it('accepts intentional empty 200 and 204 without changing JSON semantics', async () => {
    for (const status of [200, 204]) {
      const client = createHttpClient({
        baseUrl: 'https://example.invalid',
        fetcher: async () => new Response(null, { status }),
      });
      expect(await client.requestVoid('/unit', { method: 'POST' })).toEqual({ ok: true, data: undefined });
    }
    const json = createHttpClient({ baseUrl: 'https://example.invalid', fetcher: async () => new Response('') });
    expect(await json.request('/expected-json', z.unknown())).toMatchObject({
      ok: false,
      error: { kind: 'validation' },
    });
  });
  it('rejects unexpected nonempty success and preserves backend failures', async () => {
    for (const body of ['{}', 'null', '<html>proxy</html>']) {
      const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher: async () => new Response(body) });
      expect(await client.requestVoid('/unit')).toMatchObject({ ok: false, error: { kind: 'validation' } });
    }
    const rejected = createHttpClient({
      baseUrl: 'https://example.invalid',
      fetcher: async () => new Response('{"code":"FORBIDDEN"}', { status: 403 }),
    });
    expect(await rejected.requestVoid('/unit')).toMatchObject({
      ok: false,
      error: { kind: 'http', status: 403, code: 'FORBIDDEN' },
    });
  });
});

describe('credential recovery', () => {
  const rejection = () => Response.json({ code: 'AUTHENTICATION_FAILED' }, { status: 401 });
  function setup(options: {
    answers: (call: number, init: RequestInit | undefined) => Response;
    renew?: (rejected: { headers: Headers }) => Promise<boolean>;
    scope?: () => string | number | null;
    authenticated?: boolean;
  }) {
    let token = 'old';
    const calls: RequestInit[] = [];
    const renew = vi.fn(
      options.renew ??
        (async () => {
          token = 'new';
          return true;
        }),
    );
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      getHeaders: (): Record<string, string> =>
        options.authenticated === false ? {} : { Authorization: `Bearer ${token}` },
      recoverCredentials: { scope: options.scope ?? (() => 1), renew },
      fetcher: async (_url, init) => {
        calls.push(init ?? {});
        return options.answers(calls.length, init);
      },
    });
    return { client, calls, renew };
  }
  const bearer = (init: RequestInit | undefined) => new Headers(init?.headers).get('authorization');

  it('renews after a 401 and resends the same request once with the new credentials', async () => {
    const { client, calls, renew } = setup({
      answers: (call) => (call === 1 ? rejection() : Response.json({ value: 1 })),
    });
    const result = await client.request('/example', z.object({ value: z.number() }), {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-1' },
      json: { amount: 5 },
    });
    expect(result).toEqual({ ok: true, data: { value: 1 } });
    expect(renew).toHaveBeenCalledOnce();
    expect(renew.mock.calls[0]?.[0].headers.get('authorization')).toBe('Bearer old');
    expect(calls.map(bearer)).toEqual(['Bearer old', 'Bearer new']);
    expect(calls.map((call) => new Headers(call.headers).get('idempotency-key'))).toEqual(['key-1', 'key-1']);
    expect(calls.map((call) => call.body)).toEqual(['{"amount":5}', '{"amount":5}']);
  });

  it('resends a multipart body unchanged', async () => {
    const { client, calls } = setup({
      answers: (call) => (call === 1 ? rejection() : new Response(null, { status: 204 })),
    });
    const body = new FormData();
    body.set('file', new Blob(['x']), 'x.txt');
    expect(await client.requestVoid('/upload', { method: 'POST', body })).toEqual({ ok: true, data: undefined });
    expect(calls.map((call) => call.body)).toEqual([body, body]);
  });

  it('treats a second 401 as final', async () => {
    const { client, calls, renew } = setup({ answers: rejection });
    expect(await client.request('/example', z.unknown())).toMatchObject({
      ok: false,
      error: { kind: 'http', status: 401, code: 'AUTHENTICATION_FAILED' },
    });
    expect(calls).toHaveLength(2);
    expect(renew).toHaveBeenCalledOnce();
  });

  it('returns the original 401 when renewal fails or throws', async () => {
    for (const renew of [async () => false, async () => Promise.reject(new Error('offline'))]) {
      const { client, calls } = setup({ answers: rejection, renew });
      expect(await client.request('/example', z.unknown())).toMatchObject({
        ok: false,
        error: { kind: 'http', status: 401 },
      });
      expect(calls).toHaveLength(1);
    }
  });

  it('never renews other failures or a request that carried no credentials', async () => {
    for (const [status, authenticated] of [
      [403, true],
      [500, true],
      [401, false],
    ] as const) {
      const { client, calls, renew } = setup({
        answers: () => new Response('{}', { status }),
        authenticated,
      });
      await client.request('/example', z.unknown());
      expect(renew).not.toHaveBeenCalled();
      expect(calls).toHaveLength(1);
    }
    const anonymous = setup({ answers: rejection, scope: () => null });
    await anonymous.client.request('/example', z.unknown());
    expect(anonymous.renew).not.toHaveBeenCalled();
  });

  it('does not resend under another identity when the credential scope changed', async () => {
    let scope = 1;
    const { client, calls } = setup({
      answers: rejection,
      scope: () => scope,
      renew: async () => {
        scope = 2;
        return true;
      },
    });
    expect(await client.request('/example', z.unknown())).toMatchObject({ ok: false, error: { status: 401 } });
    expect(calls).toHaveLength(1);
  });

  it('does not resend a body that can be read only once', async () => {
    const { client, calls, renew } = setup({ answers: rejection });
    const body = new ReadableStream<Uint8Array>();
    await client.request('/upload', z.unknown(), { method: 'POST', body, duplex: 'half' } as RequestInit);
    expect(calls).toHaveLength(1);
    expect(renew).not.toHaveBeenCalled();
  });

  it('reports a cancellation that arrives while renewing instead of resending', async () => {
    const controller = new AbortController();
    const { client, calls } = setup({
      answers: rejection,
      renew: async () => {
        controller.abort();
        return true;
      },
    });
    expect(await client.request('/example', z.unknown(), { signal: controller.signal })).toEqual({
      ok: false,
      error: { kind: 'aborted', message: 'Request aborted' },
    });
    expect(calls).toHaveLength(1);
  });

  it('keeps the request activity open across the resend', async () => {
    const events: string[] = [];
    let sent = 0;
    const client = createHttpClient({
      baseUrl: 'https://example.invalid',
      getHeaders: () => ({ Authorization: 'Bearer old' }),
      recoverCredentials: { scope: () => 1, renew: async () => true },
      onRequestStart: () => {
        events.push('start');
        return () => events.push('finish');
      },
      fetcher: async () => (++sent === 1 ? rejection() : Response.json({})),
    });
    await client.request('/example', z.unknown());
    expect(events).toEqual(['start', 'finish']);
  });
});
