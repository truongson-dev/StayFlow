import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { CLIENT_HEADER, createClientTelemetry } from '@repo/shared/api';
import { sessionKeys } from '@repo/entities/session';
import { createAppRuntime } from './runtime';
import { mobileTelemetry } from './client-telemetry';

vi.mock('../../shared/platform', () => ({ appVersion: '0.1.13' }));
const sent: { url: string; init: RequestInit | undefined }[] = [];
vi.mock('expo/fetch', () => ({
  fetch: async (url: string, init?: RequestInit) => {
    sent.push({ url, init });
    return new Response(null, { status: 204 });
  },
}));

const baseUrl = 'https://api.test';
const tokens = {
  serverTime: '2026-09-08T22:45:00Z',
  status: 'AUTHENTICATED' as const,
  accessToken: 'access-one',
  refreshToken: 'refresh-one',
  expiresAt: '2030-01-01T00:00:00Z',
  tokenType: 'Bearer',
};

describe('mobile client telemetry', () => {
  it('names the mobile app and its Expo release, once per process', () => {
    expect(mobileTelemetry(baseUrl).header).toBe('mobile/0.1.13');
    expect(mobileTelemetry(baseUrl)).toBe(mobileTelemetry(baseUrl));
  });

  it('reports through expo/fetch with a non-empty JSON body', () => {
    mobileTelemetry(baseUrl).report('js_error');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(`${baseUrl}/api/telemetry/client-errors`);
    expect(sent[0]?.init?.body).toBe('{"kind":"js_error"}');
    expect(sent[0]?.init?.headers).toMatchObject({
      'content-type': 'application/json',
      [CLIENT_HEADER]: 'mobile/0.1.13',
    });
  });

  it('puts the header on the signed-in, public and scoped requests of one runtime', async () => {
    const seen: (string | null)[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      seen.push(new Headers(init?.headers).get(CLIENT_HEADER));
      return Response.json({});
    };
    const telemetry = createClientTelemetry({ app: 'mobile', version: '0.1.13', baseUrl, fetcher });
    const runtime = createAppRuntime({ apiBaseUrl: baseUrl }, { fetcher, telemetry });
    runtime.sessionStore.getState().establish(tokens);
    const scope = runtime.getSessionScope()!;
    runtime.queryClient.setQueryData(sessionKeys.identity(scope), { id: 'staff', type: 'STAFF' });
    await runtime.client.request('/signed-in', z.object({}));
    await runtime.createScopedClient(scope).request('/scoped', z.object({}));
    expect(seen).toEqual(['mobile/0.1.13', 'mobile/0.1.13']);
    runtime.signIn.dispose();
    runtime.recovery.dispose();
    runtime.queryClient.clear();
  });

  it('counts a 5xx answer and an unreachable API from the runtime clients', async () => {
    const reports: string[] = [];
    let answer: () => Response = () => new Response('', { status: 502 });
    const runtime = createAppRuntime(
      { apiBaseUrl: baseUrl },
      {
        fetcher: async () => answer(),
        telemetry: { header: 'mobile/0.1.13', report: (kind) => reports.push(kind) },
      },
    );
    await runtime.client.request('/a', z.object({}));
    answer = () => {
      throw new TypeError('offline');
    };
    await runtime.client.request('/a', z.object({}));
    expect(reports).toEqual(['api_5xx', 'network']);
    runtime.signIn.dispose();
    runtime.recovery.dispose();
    runtime.queryClient.clear();
  });
});
