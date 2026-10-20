import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { conversationKeys } from '@repo/entities/conversation';
import { staffKeys } from '@repo/entities/staff';
import { updateChannelMutationOptions } from './channel-mutation';
it('update channel uses real route and invalidates channel plus recorded staff activity only in actor scope', async () => {
  const channel = {
    id: 'c',
    accommodationId: 'h',
    taskId: null,
    name: 'Internal',
    description: null,
    sortOrder: -1,
    active: true,
    voiceOpen: false,
    createdAt: '2026-09-08T00:00:00Z',
    updatedAt: '2026-09-08T00:00:00Z',
  };
  const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(channel)));
  const client = createHttpClient({ baseUrl: 'https://example.test', fetcher });
  const queryClient = new QueryClient();
  const keys = [
    conversationKeys.list('s', 'h'),
    conversationKeys.detail('s', 'h', 'c'),
    staffKeys.activities('s', 'h'),
  ];
  for (const key of keys) queryClient.setQueryData(key, {});
  const other = conversationKeys.list('other', 'h');
  queryClient.setQueryData(other, {});
  const options = updateChannelMutationOptions({
    client,
    queryClient,
    sessionScope: 's',
    accommodationId: 'h',
    channelId: 'c',
  });
  await queryClient
    .getMutationCache()
    .build(queryClient, options)
    .execute({ name: ' Internal ', description: null, sortOrder: -1 });
  expect(String(fetcher.mock.calls[0]?.[0])).toBe('https://example.test/api/communication/accommodations/h/channels/c');
  expect(fetcher.mock.calls[0]?.[1]?.method).toBe('PATCH');
  for (const key of keys) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
  queryClient.clear();
});
