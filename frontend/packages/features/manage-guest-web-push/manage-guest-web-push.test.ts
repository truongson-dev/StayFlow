import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import { acknowledgeGuestMessagesMutationOptions, subscribeGuestPushMutationOptions } from './index';

function acknowledge(requestVoid: unknown, ids: readonly string[]) {
  const queryClient = new QueryClient();
  return queryClient
    .getMutationCache()
    .build(queryClient, acknowledgeGuestMessagesMutationOptions({ requestVoid } as unknown as HttpClient))
    .execute(ids);
}

it('deduplicates observed identifiers and respects the device acknowledgement batch limit', async () => {
  const requestVoid = vi.fn(async () => ({ ok: true, data: undefined }));
  await acknowledge(requestVoid, [...Array.from({ length: 205 }, (_, index) => `id-${index}`), 'id-1']);
  expect(requestVoid.mock.calls).toHaveLength(3);
  const calls = requestVoid.mock.calls as unknown as Array<[string, { json: { messageIds: string[] } }]>;
  expect(calls.map(([, options]) => options.json.messageIds.length)).toEqual([100, 100, 5]);
  expect(calls.every(([path]) => path.endsWith('/acknowledgements'))).toBe(true);
});

it('does not send an empty acknowledgement request', async () => {
  const requestVoid = vi.fn();
  await acknowledge(requestVoid, []);
  expect(requestVoid).not.toHaveBeenCalled();
});

it('registers the subscription with the guest language and is never retried', async () => {
  const requestVoid = vi.fn(async () => ({ ok: true, data: undefined }));
  const options = subscribeGuestPushMutationOptions({ requestVoid } as unknown as HttpClient);
  const subscription = { endpoint: 'https://push.test/e', keys: { p256dh: 'p', auth: 'a' } };
  const queryClient = new QueryClient();
  await queryClient.getMutationCache().build(queryClient, options).execute({ subscription, language: 'vi' });
  expect(requestVoid).toHaveBeenCalledWith(expect.stringMatching(/\/subscription$/), {
    method: 'PUT',
    json: { ...subscription, language: 'vi' },
  });
  expect(options.retry).toBe(false);
});
