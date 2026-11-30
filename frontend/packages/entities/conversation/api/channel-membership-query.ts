import { z } from 'zod';
import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { conversationPath } from './conversation-api';
import { conversationKeys } from './conversation-query';
export const channelMembershipSchema = z.object({ joined: z.boolean() });
export function channelMembershipPath(accommodationId: string, channelId: string) {
  return `${conversationPath(accommodationId, channelId)}/membership`;
}
export function channelMembershipQueryOptions(
  client: HttpClient,
  scope: string,
  accommodationId: string,
  channelId: string,
) {
  return queryOptions({
    queryKey: [...conversationKeys.detail(scope, accommodationId, channelId), 'membership'],
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(channelMembershipPath(accommodationId, channelId), channelMembershipSchema, {
          signal,
          cache: 'no-store',
        }),
      ),
  });
}
