import { describe, expect, it, vi } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { ApiRequestError, createHttpClient } from '@repo/shared/api';
import {
  requestOwnerPasswordResetMutationOptions,
  resetPasswordByLink,
  resetPasswordFieldErrors,
  resetPasswordServerField,
} from './index';

it('sends an Owner id without an email or password and refuses a stale session', async () => {
  const queryClient = new QueryClient();
  const fetcher = vi.fn(async () => new Response(null, { status: 202 }));
  const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
  let scope = 'admin';
  const observer = new MutationObserver(
    queryClient,
    requestOwnerPasswordResetMutationOptions({ client, sessionScope: 'admin', getScope: () => scope }),
  );
  await observer.mutate('owner/1');
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://test.example/api/authentication/owners/owner%2F1/password-reset-link');
  expect(init.method).toBe('POST');
  expect(init.body).toBeUndefined();
  scope = 'agency';
  await expect(observer.mutate('owner/1')).rejects.toThrow('Session changed');
  expect(fetcher).toHaveBeenCalledTimes(1);
  queryClient.clear();
});

it('sends a link secret only in the POST body and validates the new password before HTTP', async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
  const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
  const input = { token: 'a'.repeat(43), password: 'Owner123' };
  await expect(resetPasswordByLink(client, { ...input, password: 'short' })).rejects.toThrow();
  await expect(resetPasswordByLink(client, { ...input, token: '123456' })).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  await resetPasswordByLink(client, input);
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://test.example/api/authentication/reset-password-by-link');
  expect(init.method).toBe('POST');
  expect(init.cache).toBe('no-store');
  expect(JSON.parse(String(init.body))).toEqual(input);
  expect(new Headers(init.headers).has('Authorization')).toBe(false);
});

describe('reset password field errors', () => {
  it('names a refused password and a missing or different confirmation', () => {
    expect(resetPasswordFieldErrors({ password: 'abcdef', confirmation: '' })).toEqual({
      password: { key: 'Mật khẩu cần 6–128 ký tự, có cả chữ và số.' },
      confirmation: { key: 'Nhập lại mật khẩu mới để xác nhận.' },
    });
    expect(resetPasswordFieldErrors({ password: 'Owner123', confirmation: 'Other123' })).toEqual({
      confirmation: { key: 'Mật khẩu xác nhận chưa khớp. Nhập lại đúng mật khẩu mới.' },
    });
    expect(resetPasswordFieldErrors({ password: 'Owner123', confirmation: 'Owner123' })).toEqual({});
  });

  it('puts the password policy on the password field', () => {
    const failure = new ApiRequestError({ kind: 'http', status: 400, message: 'x', code: 'INVALID_PASSWORD' });
    expect(resetPasswordServerField(failure)).toBe('password');
  });
});
