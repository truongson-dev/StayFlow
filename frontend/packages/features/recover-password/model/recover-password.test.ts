import { describe, expect, it, vi } from 'vitest';
import { createSessionStore } from '@repo/entities/session';
import { createHttpClient } from '@repo/shared/api';
import { createRecoverPassword, RecoverySupersededError, requestPasswordResetSchema } from '../index';
const account = { email: 'staff@example.test' };
const input = { code: '000042', password: 'new-password-123' };
function setup(fetcher: typeof fetch) {
  const sessionStore = createSessionStore();
  const client = createHttpClient({
    baseUrl: 'https://example.invalid',
    fetcher,
    getHeaders: () => ({ Authorization: 'Bearer expired' }),
  });
  return { sessionStore, recovery: createRecoverPassword({ client, sessionStore }) };
}
describe('password recovery', () => {
  it('requests recovery with the email alone and never sends an account type or a hotel', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"challengeId":"opaque"}', { status: 202 }));
    const { recovery } = setup(fetcher);
    const input = { email: 'hotel@example.test' };
    await recovery.requestReset(input);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(input);
    // Older hints are dropped before transport, and the only type left is the separate Admin recovery.
    expect(requestPasswordResetSchema.parse({ ...input, accommodationId: 'hotel' })).toEqual(input);
    for (const type of ['HOTEL', 'OWNER', 'AGENCY', 'STAFF']) {
      expect(requestPasswordResetSchema.safeParse({ ...input, type }).success).toBe(false);
    }
  });

  it('accepts anti-enumeration 202 then 204, omits bearer and never auto-authenticates', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"challengeId":"opaque"}', { status: 202 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { recovery, sessionStore } = setup(fetcher);
    await recovery.requestReset(account);
    await recovery.resetPassword(input);
    expect(recovery.store.getState()).toEqual({ status: 'complete', challengeId: null });
    expect(sessionStore.getState().session).toBeNull();
    expect(fetcher.mock.calls.map((call) => new Headers(call[1]?.headers).has('Authorization'))).toEqual([
      false,
      false,
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({ challengeId: 'opaque', ...input });
    await expect(recovery.resetPassword(input)).rejects.toThrow('No pending');
    expect(JSON.stringify(recovery.store.getState())).not.toContain(input.password);
  });
  it('rejects invalid password/code before consuming the challenge and surfaces wrong-code errors', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"challengeId":"opaque"}'))
      .mockResolvedValueOnce(new Response('{"code":"UNAUTHORIZED"}', { status: 401 }));
    const { recovery } = setup(fetcher);
    await recovery.requestReset(account);
    await expect(recovery.resetPassword({ ...input, password: 'short' })).rejects.toThrow();
    for (const code of ['', '123', '0042', '12345', '1234567', '12345678', '12a456', ' 00042', '000042 ']) {
      await expect(recovery.resetPassword({ ...input, code })).rejects.toThrow();
    }
    expect(fetcher).toHaveBeenCalledOnce();
    await expect(recovery.resetPassword(input)).rejects.toMatchObject({ error: { status: 401 } });
    expect(recovery.store.getState().status).toBe('code-required');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('clears challenge on session transition and rejects a late request', async () => {
    let resolve!: (value: Response) => void;
    const fetcher = vi.fn<typeof fetch>(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { recovery, sessionStore } = setup(fetcher);
    const pending = recovery.requestReset(account);
    const rejected = expect(pending).rejects.toBeInstanceOf(RecoverySupersededError);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    sessionStore.getState().clear();
    resolve(new Response('{"challengeId":"old"}'));
    await rejected;
    expect(recovery.store.getState()).toEqual({ status: 'idle', challengeId: null });
    recovery.dispose();
    recovery.connect();
    recovery.dispose();
  });
  it('blocks concurrent reset replay', async () => {
    let resolve!: (value: Response) => void;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"challengeId":"opaque"}'))
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
    const { recovery } = setup(fetcher);
    await recovery.requestReset(account);
    const pending = recovery.resetPassword(input);
    await expect(recovery.resetPassword(input)).rejects.toThrow('No pending');
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    resolve(new Response(null, { status: 204 }));
    await pending;
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

it('does not consume a stale recovery challenge after disconnected session transition', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('{"challengeId":"opaque"}'));
  const { recovery, sessionStore } = setup(fetcher);
  await recovery.requestReset(account);
  recovery.dispose();
  sessionStore.getState().clear();
  await expect(recovery.resetPassword(input)).rejects.toBeInstanceOf(RecoverySupersededError);
  expect(fetcher).toHaveBeenCalledOnce();
});

it('requests the separate Admin recovery by naming it, without a hotel scope', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('{"challengeId":"opaque"}', { status: 202 }));
  const { recovery } = setup(fetcher);
  await recovery.requestReset({ type: 'ADMIN', email: 'account@example.test' });
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
    type: 'ADMIN',
    email: 'account@example.test',
  });
  expect(
    requestPasswordResetSchema.parse({ type: 'ADMIN', email: 'account@example.test', accommodationId: 'hotel' }),
  ).toEqual({ type: 'ADMIN', email: 'account@example.test' });
  expect(fetcher).toHaveBeenCalledOnce();
  recovery.dispose();
});
