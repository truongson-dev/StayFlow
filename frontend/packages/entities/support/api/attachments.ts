import { queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { supportAttachmentSchema } from '../model/support.schema';
import { supportKeys, ticketPath } from './support-query';

export const supportAttachmentPath = (hotel: string | null, ticket: string) =>
  ticketPath(hotel, ticket) + '/attachments';
export function supportAttachmentsQueryOptions(
  client: HttpClient,
  scope: string,
  hotel: string | null,
  ticket: string,
  messageId?: string,
) {
  return queryOptions({
    queryKey: [...supportKeys.all(scope), hotel, ticket, 'attachments', messageId ?? null],
    refetchInterval: 15000,
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(supportAttachmentPath(hotel, ticket), supportAttachmentSchema.array(), {
          query: { messageId },
          signal,
        }),
      ),
  });
}
export function downloadSupportAttachment(
  client: HttpClient,
  hotel: string | null,
  ticket: string,
  id: string,
  signal?: AbortSignal,
) {
  return client.requestBlob(supportAttachmentPath(hotel, ticket) + '/' + encodeURIComponent(id) + '/content', {
    signal,
  });
}
