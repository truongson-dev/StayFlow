import { infiniteQueryOptions } from '@tanstack/react-query';
import { ApiRequestError, unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { agencyConversationSchema } from '../model/agency-conversation';
export const agencyConversationPath = '/api/communication/agency';
export const agencyConversationKey = (scope: string) => ['agency-conversation', scope] as const;
export function agencyConversationQueryOptions(client: HttpClient, scope: string) {
  return infiniteQueryOptions({
    queryKey: agencyConversationKey(scope),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ signal, pageParam }) =>
      unwrapApiResult(
        await client.request(agencyConversationPath, agencyConversationSchema, {
          signal,
          query: { beforeId: pageParam, limit: 50 },
        }),
      ),
    getNextPageParam: (page) => page.nextBeforeId ?? undefined,
    retry: false,
    refetchInterval: (query) =>
      query.state.error instanceof ApiRequestError &&
      query.state.error.error.kind === 'http' &&
      [401, 403, 404].includes(query.state.error.error.status)
        ? false
        : 30000,
    refetchIntervalInBackground: false,
  });
}
export async function downloadAgencyAttachment(
  client: HttpClient,
  messageId: string,
  attachmentId: string,
  signal?: AbortSignal,
) {
  return unwrapApiResult(
    await client.requestBlob(
      `${agencyConversationPath}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
      { signal },
    ),
  );
}
