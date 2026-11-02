import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { CLIENT_HEADER, createClientTelemetry } from '@repo/shared/api';
import { createTrialRequestPort } from '../landing/providers/trial-request-port';
import { createConsoleRuntime } from './runtime';

vi.mock('./app-update-port', () => ({
  createConsoleUpdatePort: () => ({
    poll: false,
    active: () => false,
    subscribe: () => () => undefined,
    check: async () => null,
    apply: async () => 'cancelled',
  }),
}));
vi.mock('@/shared/platform', () => ({
  getLocale: () => 'vi',
}));
vi.mock('@/shared/i18n', () => ({ consoleI18n: { t: (key: string) => key }, consoleNamespace: 'console' }));

const baseUrl = 'https://console.example';
const storage = {
  get: async () => null,
  set: async () => undefined,
  remove: async () => undefined,
  exclusive: <T>(_key: string, run: () => Promise<T>) => run(),
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('console client telemetry', () => {
  it('names the console and the release baked in from package.json, once per tab', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '0.1.13');
    const { consoleTelemetry } = await import('./client-telemetry');
    expect(consoleTelemetry(baseUrl).header).toBe('console/0.1.13');
    expect(consoleTelemetry(baseUrl)).toBe(consoleTelemetry(baseUrl));
  });

  it('puts the header on the public and the signed-in requests of one runtime', async () => {
    const seen: (string | null)[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      seen.push(new Headers(init?.headers).get(CLIENT_HEADER));
      return Response.json({});
    };
    const telemetry = createClientTelemetry({ app: 'console', version: '0.1.13', baseUrl, fetcher });
    const runtime = createConsoleRuntime(baseUrl, { fetcher, storage, telemetry });
    await runtime.client.request('/api/private', z.object({}));
    await runtime
      .resetPasswordByLink({ token: 'a'.repeat(43), password: 'Test-Only-Password-1!' })
      .catch(() => undefined);
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.every((value) => value === 'console/0.1.13')).toBe(true);
    runtime.dispose();
  });

  it('counts a 5xx answer and an unreachable API from the runtime clients', async () => {
    const reports: string[] = [];
    let answer: () => Response = () => new Response('', { status: 500 });
    const runtime = createConsoleRuntime(baseUrl, {
      fetcher: async () => answer(),
      storage,
      telemetry: { header: 'console/0.1.13', report: (kind) => reports.push(kind) },
    });
    await runtime.client.request('/api/private', z.object({}));
    answer = () => {
      throw new TypeError('offline');
    };
    await runtime.client.request('/api/private', z.object({}));
    expect(reports).toEqual(['api_5xx', 'network']);
    runtime.dispose();
  });

  it('names the console on the landing trial request', async () => {
    const seen: (string | null)[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      seen.push(new Headers(init?.headers).get(CLIENT_HEADER));
      return new Response(null, { status: 204 });
    };
    const port = createTrialRequestPort(
      baseUrl,
      fetcher,
      undefined,
      createClientTelemetry({ app: 'console', version: '0.1.13', baseUrl, fetcher }),
    );
    const draft = {
      fullName: 'Nguyễn Văn A',
      phone: '0901234567',
      email: 'a@example.test',
      need: 'Dùng thử 10 phòng',
      note: '',
    };
    await port.submit(draft, 'captcha', new AbortController().signal).catch(() => undefined);
    expect(seen).toEqual(['console/0.1.13']);
  });
});
