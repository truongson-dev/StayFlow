import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { CLIENT_HEADER, createClientTelemetry } from '@repo/shared/api';
import { sessionKeys } from '@repo/entities/session';
import { createAppRuntime } from './runtime';
import { createNotificationRuntime } from './notification-runtime';
import { extensionTelemetry } from './client-telemetry';

vi.mock('../../shared/platform', () => ({ getAppVersion: () => '0.1.13' }));

const baseUrl = 'https://api.test';
const tokens = {
  serverTime: '2026-09-08T22:45:00Z',
  status: 'AUTHENTICATED' as const,
  accessToken: 'access-one',
  refreshToken: 'refresh-one',
  expiresAt: '2030-01-01T00:00:00Z',
  tokenType: 'Bearer',
};

describe('extension client telemetry', () => {
  it('names the extension and the manifest release, once per JS context', () => {
    expect(extensionTelemetry(baseUrl).header).toBe('extension/0.1.13');
    expect(extensionTelemetry(baseUrl)).toBe(extensionTelemetry(baseUrl));
  });

  it('puts the header on the signed-in, public, scoped and stream requests of one runtime', async () => {
    const seen: { path: string; client: string | null }[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/client-errors')) return new Response(null, { status: 204 });
      seen.push({ path, client: new Headers(init?.headers).get(CLIENT_HEADER) });
      return path === '/stream'
        ? new Response('', { headers: { 'content-type': 'text/event-stream' } })
        : Response.json({});
    };
    const telemetry = createClientTelemetry({ app: 'extension', version: '0.1.13', baseUrl, fetcher });
    const runtime = createAppRuntime({ apiBaseUrl: baseUrl }, { fetcher, telemetry });
    runtime.sessionStore.getState().establish(tokens);
    const scope = runtime.getSessionScope()!;
    runtime.queryClient.setQueryData(sessionKeys.identity(scope), { id: 'staff', type: 'STAFF' });
    await runtime.client.request('/signed-in', z.object({}));
    await runtime.createScopedClient(scope).request('/scoped', z.object({}));
    const stream = createNotificationRuntime(runtime, baseUrl, fetcher)('hotel', 'staff');
    stream.start();
    await vi.waitFor(() => expect(seen.some((request) => request.path.includes('notification'))).toBe(true));
    stream.dispose();
    expect(seen.length).toBeGreaterThanOrEqual(3);
    expect(seen.every((request) => request.client === 'extension/0.1.13')).toBe(true);
    runtime.signIn.dispose();
    runtime.recovery.dispose();
    runtime.queryClient.clear();
  });

  it('counts an unreachable API and a 5xx answer from every client of the runtime', async () => {
    const reports: string[] = [];
    let answer: () => Response = () => new Response('', { status: 503 });
    const fetcher: typeof fetch = async () => answer();
    const runtime = createAppRuntime(
      { apiBaseUrl: baseUrl },
      { fetcher, telemetry: { header: 'extension/0.1.13', report: (kind) => reports.push(kind) } },
    );
    runtime.sessionStore.getState().establish(tokens);
    await runtime.client.request('/signed-in', z.object({}));
    answer = () => {
      throw new TypeError('offline');
    };
    await runtime.createScopedClient(runtime.getSessionScope()!).request('/scoped', z.object({}));
    expect(reports).toEqual(['api_5xx', 'network']);
    runtime.signIn.dispose();
    runtime.recovery.dispose();
    runtime.queryClient.clear();
  });
});
