import { expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  businessDayChecklistQueryOptions,
  businessDayHistoryQueryOptions,
  closedBusinessDayQueryOptions,
} from './index';

const receipt = (businessDate: string, change = {}) => ({
  id: businessDate,
  accommodationId: 'hotel',
  businessDate,
  openedAt: '2026-10-10T03:00:00Z',
  closedAt: '2026-10-11T03:00:00Z',
  closedByActorType: 'OWNER',
  closedByActorId: 'owner',
  note: 'Reconciled',
  ...change,
});

it('keeps a strict older-date cursor when a new day closes between history pages', async () => {
  const urls: URL[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (input) => {
      const url = new URL(String(input));
      urls.push(url);
      return Response.json(
        url.searchParams.has('before')
          ? { items: [receipt('2026-10-08')], nextBefore: null }
          : { items: [receipt('2026-10-10'), receipt('2026-10-09')], nextBefore: '2026-10-09' },
      );
    },
  });
  const qc = new QueryClient();
  const data = await qc.fetchInfiniteQuery({ ...businessDayHistoryQueryOptions(client, 'session', 'hotel'), pages: 2 });
  expect(data.pages.flatMap((page) => page.items.map((day) => day.businessDate))).toEqual([
    '2026-10-10',
    '2026-10-09',
    '2026-10-08',
  ]);
  expect(urls[1]!.searchParams.get('before')).toBe('2026-10-09');
  expect(businessDayHistoryQueryOptions(client, 'other', 'hotel').queryKey).not.toEqual(
    businessDayHistoryQueryOptions(client, 'session', 'hotel').queryKey,
  );
  qc.clear();
});

it.each([
  { items: [receipt('2026-10-10', { accommodationId: 'other-hotel' })], nextBefore: null },
  { items: [receipt('2026-10-10', { closedAt: null })], nextBefore: null },
  { items: [receipt('2026-10-10')], nextBefore: '2026-10-09' },
  { items: [receipt('2026-10-09'), receipt('2026-10-10')], nextBefore: null },
])('rejects mismatched scope, unclosed records or a cursor that could repeat/skip history', async (page) => {
  const client = createHttpClient({ baseUrl: 'https://api.test', fetcher: async () => Response.json(page) });
  const qc = new QueryClient();
  await expect(qc.fetchInfiniteQuery(businessDayHistoryQueryOptions(client, 'session', 'hotel'))).rejects.toBeDefined();
  qc.clear();
});

it('does not substitute another date when verifying a retained closing receipt', async () => {
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async () => Response.json(receipt('2026-10-11')),
  });
  const qc = new QueryClient();
  await expect(
    qc.fetchQuery(closedBusinessDayQueryOptions(client, 'session', 'hotel', '2026-10-10')),
  ).rejects.toBeDefined();
  qc.clear();
});

it('reads the instant from which the open day can be closed and rejects a checklist without it', async () => {
  const checklist = { businessDate: '2026-10-10', latestClosableDate: '2026-10-09', native: true, issues: [] };
  const read = async (body: object) => {
    const client = createHttpClient({ baseUrl: 'https://api.test', fetcher: async () => Response.json(body) });
    const qc = new QueryClient();
    try {
      return await qc.fetchQuery(businessDayChecklistQueryOptions(client, 'session', 'hotel'));
    } finally {
      qc.clear();
    }
  };
  expect((await read({ ...checklist, closableFrom: '2026-10-10T23:00:00Z' })).closableFrom).toBe(
    '2026-10-10T23:00:00Z',
  );
  await expect(read(checklist)).rejects.toBeDefined();
});
