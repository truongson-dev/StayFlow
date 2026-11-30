import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { agencyKeys, agencyOrganizationMembersQueryOptions } from './agency-query';

const member = {
  id: 'membership/a',
  accountId: 'person-1',
  administrator: false,
  role: 'CUSTOMER_CARE',
  name: 'Đối tác A',
  email: 'a@example.test',
  active: true,
  phone: null,
  updatedAt: '2026-01-01T00:00:00Z',
  joinedAt: '2026-01-01T00:00:00Z',
};

it('reads personal members under the encoded organization and session scope', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json([member]));
  const query = agencyOrganizationMembersQueryOptions(
    createHttpClient({ baseUrl: 'https://api.test', fetcher }),
    's',
    'agency/a',
  );
  expect(query.queryKey.slice(0, 2)).toEqual([...agencyKeys.all('s')]);
  const cache = new QueryClient();
  expect((await cache.fetchQuery(query))[0]?.name).toBe('Đối tác A');
  expect(String(fetcher.mock.calls[0]?.[0])).toBe('https://api.test/api/agency/organizations/agency%2Fa/members');
  cache.clear();
});
