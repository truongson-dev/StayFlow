import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { openTicketCountQueryOptions, ticketCollectionQueryOptions, ticketMessagesQueryOptions } from '..';
const ticket = (id: string) => ({
  id,
  code: id,
  accommodationId: 'hotel',
  agencyId: null,
  senderType: 'OWNER',
  senderId: 'owner',
  category: 'BUG',
  content: id,
  status: 'OPEN',
  handlingParty: 'ADMIN',
  createdAt: '2026-09-14T00:00:00Z',
  updatedAt: '2026-09-14T00:00:00Z',
});
it('collects all authorized ticket pages for accurate feed counts and deduplicates shifted records', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(JSON.stringify({ items: [ticket('a')], page: 0, size: 100, hasNext: true })))
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [ticket('a'), ticket('b')], page: 1, size: 100, hasNext: false })),
    );
  const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
  const queryClient = new QueryClient();
  expect(
    (await queryClient.fetchQuery(ticketCollectionQueryOptions(client, 'scope', 'hotel'))).map((t) => t.id),
  ).toEqual(['a', 'b']);
  expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('page'))).toEqual(['0', '1']);
  expect(String(fetcher.mock.calls[0]?.[0])).toContain('/accommodations/hotel/tickets');
  queryClient.clear();
});
it('does not publish incomplete totals if a later page fails', async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(JSON.stringify({ items: [ticket('a')], page: 0, size: 100, hasNext: true })))
    .mockResolvedValue(new Response('{}', { status: 403 }));
  const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const options = ticketCollectionQueryOptions(client, 'scope');
  await expect(queryClient.fetchQuery(options)).rejects.toThrow();
  expect(queryClient.getQueryData(options.queryKey)).toBeUndefined();
  queryClient.clear();
});

it('loads on native signals without throwIfAborted and stops before requesting a later page after cancellation', async () => {
  const controller = new AbortController();
  Object.defineProperty(controller.signal, 'throwIfAborted', { value: undefined });
  const fetcher = vi.fn<typeof fetch>(async () => {
    const response = new Response(JSON.stringify({ items: [ticket('a')], page: 0, size: 100, hasNext: true }));
    const read = response.json.bind(response);
    response.json = async () => {
      const data = await read();
      controller.abort();
      return data;
    };
    return response;
  });
  const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
  const queryClient = new QueryClient();
  const options = ticketCollectionQueryOptions(client, 'scope');
  if (typeof options.queryFn !== 'function') throw new Error('Expected query function');
  await expect(
    options.queryFn({ client: queryClient, queryKey: options.queryKey, signal: controller.signal, meta: undefined }),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetcher).toHaveBeenCalledTimes(1);
  queryClient.clear();
});

it('lists the Agency own tickets on their own path and cache key', async () => {
  const fetcher = vi.fn<typeof fetch>(
    async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              ...ticket('x'),
              accommodationId: null,
              agencyId: 'agency',
              senderType: 'AGENCY',
              senderId: 'agency',
              category: 'SUGGESTION',
            },
          ],
          page: 0,
          size: 100,
          hasNext: false,
        }),
      ),
  );
  const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
  const queryClient = new QueryClient();
  const own = ticketCollectionQueryOptions(client, 'scope', null);
  expect((await queryClient.fetchQuery(own)).map((t) => t.agencyId)).toEqual(['agency']);
  expect(new URL(String(fetcher.mock.calls[0]?.[0])).pathname).toBe('/api/support/agency-tickets');
  expect(own.queryKey).not.toEqual(ticketCollectionQueryOptions(client, 'scope').queryKey);
  queryClient.clear();
});

it('keeps private notes out of the cached public conversation', async () => {
  const fetcher = vi.fn<typeof fetch>(async (url) => {
    const internal = new URL(String(url)).searchParams.get('internal') === 'true';
    return Response.json({
      items: [
        {
          id: internal ? 'private' : 'public',
          ticketId: 't',
          senderType: 'AGENCY',
          senderId: 'member',
          content: internal ? 'Private handover' : 'Customer reply',
          internal,
          createdAt: '2026-10-26T00:00:00Z',
        },
      ],
      page: 0,
      size: 50,
      hasNext: false,
    });
  });
  const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
  const cache = new QueryClient();
  const publicOptions = ticketMessagesQueryOptions(client, 'scope', 'hotel', 't');
  const noteOptions = ticketMessagesQueryOptions(client, 'scope', 'hotel', 't', true);
  const notes = await cache.fetchInfiniteQuery(noteOptions);
  const replies = await cache.fetchInfiniteQuery(publicOptions);
  expect(notes.pages[0]?.items[0]?.content).toBe('Private handover');
  expect(replies.pages[0]?.items.map((item) => item.id)).toEqual(['public']);
  expect(cache.getQueryData(publicOptions.queryKey)).toEqual(replies);
  expect(fetcher).toHaveBeenCalledTimes(2);
  cache.clear();
});
it('asks for the open ticket count of one queue or hotel and reads only the number', async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(JSON.stringify({ count: 3 })));
  const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
  const queryClient = new QueryClient();
  expect(await queryClient.fetchQuery(openTicketCountQueryOptions(client, 'scope', { handlingParty: 'AGENCY' }))).toBe(
    3,
  );
  expect(await queryClient.fetchQuery(openTicketCountQueryOptions(client, 'scope', { accommodationId: 'h 1' }))).toBe(
    3,
  );
  const [agencyUrl, hotelUrl] = fetcher.mock.calls.map(([url]) => new URL(String(url)));
  expect(agencyUrl?.pathname).toBe('/api/support/tickets/open-count');
  expect(Object.fromEntries(agencyUrl?.searchParams ?? [])).toEqual({ handlingParty: 'AGENCY' });
  expect(Object.fromEntries(hotelUrl?.searchParams ?? [])).toEqual({ accommodationId: 'h 1' });
  expect(openTicketCountQueryOptions(client, 'scope').queryKey.slice(0, 2)).toEqual(['support', 'scope']);
  queryClient.clear();
});
it('rejects a malformed open ticket count', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ count: -1 })));
  const client = createHttpClient({ baseUrl: 'https://example.invalid', fetcher });
  const queryClient = new QueryClient();
  await expect(queryClient.fetchQuery(openTicketCountQueryOptions(client, 'scope'))).rejects.toBeDefined();
  queryClient.clear();
});
