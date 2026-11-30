import { expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { channelMembershipQueryOptions, conversationKeys } from '@repo/entities/conversation';
import { joinChannelMutationOptions, leaveChannelMutationOptions } from './index';
it('joins and leaves durable chat membership using independent routes and scoped invalidation', async () => {
  const fetcher = vi.fn<typeof fetch>(async (url) => Response.json({ joined: !String(url).endsWith('/leave') }));
  const client = createHttpClient({ baseUrl: 'https://test.invalid', fetcher });
  const queryClient = new QueryClient();
  const deps = { client, queryClient, sessionScope: 's', accommodationId: 'h', channelId: 'c/x' };
  const query = channelMembershipQueryOptions(client, 's', 'h', 'c/x');
  expect(await queryClient.fetchQuery(query)).toEqual({ joined: true });
  queryClient.setQueryData(conversationKeys.detail('other', 'h', 'c/x'), {});
  await queryClient.getMutationCache().build(queryClient, joinChannelMutationOptions(deps)).execute(undefined);
  expect(queryClient.getQueryState(query.queryKey)?.isInvalidated).toBe(true);
  expect(
    await queryClient.getMutationCache().build(queryClient, leaveChannelMutationOptions(deps)).execute(undefined),
  ).toEqual({ joined: false });
  expect(String(fetcher.mock.calls[1]?.[0])).toContain('/channels/c%2Fx/membership/join');
  expect(String(fetcher.mock.calls[2]?.[0])).toContain('/channels/c%2Fx/membership/leave');
  expect(queryClient.getQueryState(conversationKeys.detail('other', 'h', 'c/x'))?.isInvalidated).toBe(false);
  queryClient.clear();
});
