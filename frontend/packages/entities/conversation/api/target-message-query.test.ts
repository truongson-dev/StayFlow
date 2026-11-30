import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { targetMessageQueryOptions } from './target-message-query';
const message = (id: string) => ({
  id,
  channelId: 'c',
  senderStaffId: 's',
  senderReservationId: null,
  body: 'Hello',
  clientMessageId: id,
  createdAt: '2026-09-11T00:00:00Z',
  updatedAt: '2026-09-11T00:00:00Z',
  attachments: [],
});
it('finds an older target across pages and terminates on repeated cursors', async () => {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json(Array.from({ length: 100 }, (_, i) => message(String(i)))),
  );
  fetcher
    .mockResolvedValueOnce(Response.json(Array.from({ length: 100 }, (_, i) => message(String(i)))))
    .mockResolvedValueOnce(Response.json([message('target')]));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  expect((await queryClient.fetchQuery(targetMessageQueryOptions(client, 's', 'h', 'c', 'target')))?.id).toBe('target');
  expect(new URL(String(fetcher.mock.calls[1]?.[0])).searchParams.get('afterId')).toBe('99');
  await expect(queryClient.fetchQuery(targetMessageQueryOptions(client, 's', 'h', 'c', 'missing'))).rejects.toThrow(
    'pagination',
  );
  queryClient.clear();
});
