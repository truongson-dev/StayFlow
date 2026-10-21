import { expect, it, vi } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { ownerAccountStatusQueryOptions } from '@repo/entities/agency';
import { createHttpClient } from '@repo/shared/api';
import { changeOwnerAccountStatusMutationOptions } from './index';

it('targets only the exact Owner status and rejects session changes before writes', async () => {
  const queryClient = new QueryClient();
  const fetcher = vi.fn(async (_url: Parameters<typeof fetch>[0], init?: RequestInit) =>
    init?.method === 'PUT' ? new Response(null, { status: 204 }) : Response.json({ ownerId: 'owner/1', active: false }),
  );
  const client = createHttpClient({ baseUrl: 'https://fixture.example', fetcher });
  let scope = 'admin';
  const observer = new MutationObserver(
    queryClient,
    changeOwnerAccountStatusMutationOptions({ client, sessionScope: scope, getScope: () => scope }),
  );
  await observer.mutate({ ownerId: 'owner/1', active: false });
  expect(fetcher.mock.calls[0]?.[0]).toBe('https://fixture.example/api/authentication/owners/owner%2F1/status');
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({ active: false });
  const result = await queryClient.fetchQuery(ownerAccountStatusQueryOptions(client, scope, 'owner/1'));
  expect(result).toEqual({ ownerId: 'owner/1', active: false });
  scope = 'agency';
  await expect(observer.mutate({ ownerId: 'owner/1', active: true })).rejects.toThrow('Session changed');
  expect(fetcher).toHaveBeenCalledTimes(2);
  queryClient.clear();
});
