import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { auditListQueryOptions, auditDetailQueryOptions } from './audit-query';

const event = {
  id: 'event-a',
  actionCode: 'service.cash_received',
  actorType: 'STAFF',
  actorId: 'staff-a',
  actorName: 'Lễ tân',
  targetType: 'service_order',
  targetId: 'order-a',
  occurredAt: '2026-10-18T01:00:00Z',
  recordedAt: '2026-10-18T01:00:00Z',
  changes: {},
  details: { amount: 30000 },
  links: [],
  reason: null,
  correlationId: null,
};
const filters = { from: '2026-10-17T00:00:00Z', to: '2026-10-19T00:00:00Z' };
describe('audit read contract', () => {
  it('isolates cached pages by hotel and session and canonicalizes action selection', () => {
    const client = createHttpClient({ baseUrl: 'https://example.test' });
    const key = (session: string, hotel: string, actions: string[]) =>
      auditListQueryOptions(client, session, hotel, { ...filters, actions }).queryKey;
    expect(key('s', 'a', ['b', 'a'])).toEqual(key('s', 'a', ['a', 'b']));
    expect(key('s', 'a', [])).not.toEqual(key('s', 'b', []));
    expect(key('s', 'a', [])).not.toEqual(key('other', 'a', []));
  });
  it('separates page sizes in cache and sends the selected server page size', async () => {
    let requested = '';
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input) => {
        requested = String(input);
        return Response.json({ items: [event], nextBeforeTime: null, nextBeforeId: null });
      },
    });
    expect(auditListQueryOptions(client, 's', 'hotel', filters, 10).queryKey).not.toEqual(
      auditListQueryOptions(client, 's', 'hotel', filters, 20).queryKey,
    );
    const cache = new QueryClient();
    try {
      await cache.fetchInfiniteQuery(
        auditListQueryOptions(
          client,
          's',
          'hotel',
          { ...filters, search: 'nhan tien', searchActions: ['service.cash_received'] },
          20,
        ),
      );
      expect(new URL(requested).searchParams.get('searchActions')).toBe('service.cash_received');
      expect(new URL(requested).searchParams.get('search')).toBe('nhan tien');
      expect(new URL(requested).searchParams.get('size')).toBe('20');
    } finally {
      cache.clear();
    }
  });
  it('sends hotel and action filters and rejects a cursor unrelated to the returned rows', async () => {
    let requested = '';
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input) => {
        requested = String(input);
        return Response.json({ items: [event], nextBeforeTime: event.occurredAt, nextBeforeId: 'wrong' });
      },
    });
    const cache = new QueryClient();
    try {
      await expect(
        cache.fetchInfiniteQuery(
          auditListQueryOptions(client, 's', 'hotel a', {
            ...filters,
            actions: ['service.cash_received'],
            search: 'nhan tien',
            searchActions: ['service.cash_received'],
          }),
        ),
      ).rejects.toThrow('Invalid audit cursor');
      const url = new URL(requested);
      expect(url.pathname).toContain('hotel%20a');
      expect(url.searchParams.get('actions')).toBe('service.cash_received');
    } finally {
      cache.clear();
    }
  });
  it('does not accept another event as the requested detail', async () => {
    const client = createHttpClient({ baseUrl: 'https://example.test', fetcher: async () => Response.json(event) });
    const cache = new QueryClient();
    try {
      await expect(cache.fetchQuery(auditDetailQueryOptions(client, 's', 'hotel', 'other-event'))).rejects.toThrow();
    } finally {
      cache.clear();
    }
  });
  it('keeps an empty history distinct from failed requests', async () => {
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async () => Response.json({ items: [], nextBeforeTime: null, nextBeforeId: null }),
    });
    const cache = new QueryClient();
    try {
      const data = await cache.fetchInfiniteQuery(auditListQueryOptions(client, 's', 'hotel', filters));
      expect(data.pages[0]?.items).toEqual([]);
    } finally {
      cache.clear();
    }
  });
});
