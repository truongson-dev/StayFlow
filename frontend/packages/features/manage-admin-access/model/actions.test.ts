import { it, expect, vi } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { manageAdminAccessMutationOptions } from './actions';
const account = {
  accountId: 'agency:a',
  identityId: 'a',
  type: 'AGENCY',
  email: 'a@example.test',
  active: true,
  revision: 2,
  permissionCodes: [],
};
it('replaces all grants atomically and uses the server snapshot after applying a template', async () => {
  const queryClient = new QueryClient(),
    fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(account));
  const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
  const mutation = new MutationObserver(
    queryClient,
    manageAdminAccessMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => 's' }),
  );
  expect(
    await mutation.mutate({ kind: 'replace', accountId: 'agency:a', expectedRevision: 1, permissionCodes: [] }),
  ).toEqual(account);
  expect(fetcher.mock.calls[0]?.[0]).toBe(
    'https://test.example/api/authorization/admin/accounts/agency%3Aa/permissions',
  );
  expect(fetcher.mock.calls[0]?.[1]?.method).toBe('PUT');
  expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({ expectedRevision: 1, permissionCodes: [] });
  queryClient.clear();
});
it('does not publish or invalidate another session after an in-flight grant', async () => {
  const queryClient = new QueryClient();
  let scope = 's';
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => {
    scope = 'other';
    return Response.json(account);
  });
  const client = createHttpClient({ baseUrl: 'https://test.example', fetcher }),
    invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const mutation = new MutationObserver(
    queryClient,
    manageAdminAccessMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => scope }),
  );
  await expect(
    mutation.mutate({ kind: 'apply', accountId: 'agency:a', expectedRevision: 1, templateCode: 'STANDARD' }),
  ).rejects.toThrow('Session changed');
  expect(invalidate).not.toHaveBeenCalled();
  queryClient.clear();
});
