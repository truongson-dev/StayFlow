import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { assistantRecordKeys, assistantRecordQueryOptions } from './assistant-record-query';

function dependencies(fetcher: typeof fetch) {
  const queryClient = new QueryClient();
  return {
    queryClient,
    client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
    sessionScope: 's',
    accommodationId: 'a',
    canReadInventoryItems: true,
  };
}

it('keys one cited record by session, hotel, kind and id', () => {
  const d = dependencies(vi.fn<typeof fetch>());
  const source = { type: 'DEBT', id: 'd1', accommodationId: 'a' };
  expect(assistantRecordQueryOptions(d, source).queryKey).toEqual(assistantRecordKeys.record('s', 'a', source));
  expect(assistantRecordKeys.record('s', 'a', source)).toEqual(['assistant-record', 's', 'a', 'DEBT', 'd1']);
});

it('fails a staff record the hotel list does not hold', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items: [], page: 0, size: 100, hasNext: false }));
  const d = dependencies(fetcher);
  await expect(
    d.queryClient.fetchQuery(assistantRecordQueryOptions(d, { type: 'STAFF', id: 'missing', accommodationId: 'a' })),
  ).rejects.toThrow('Record unavailable');
});

it('fails a debt the hotel list does not hold', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items: [], page: 0, size: 100, hasNext: false }));
  const d = dependencies(fetcher);
  await expect(
    d.queryClient.fetchQuery(assistantRecordQueryOptions(d, { type: 'DEBT', id: 'missing', accommodationId: 'a' })),
  ).rejects.toThrow('Record unavailable');
});

it('refuses a kind that has no drawer', async () => {
  const d = dependencies(vi.fn<typeof fetch>());
  await expect(
    d.queryClient.fetchQuery(assistantRecordQueryOptions(d, { type: 'GUEST', id: 'g', accommodationId: 'a' })),
  ).rejects.toThrow('Unsupported record');
});
