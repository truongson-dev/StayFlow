import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import type { FileInput, MultipartPart, MultipartPort } from '@repo/shared/platform';
import {
  agencyConversationKey,
  agencyConversationPath,
  agencyMessageSchema,
  validateMessageFiles,
} from '@repo/entities/conversation';
import { adminAccessKeys } from '@repo/entities/admin-access';

const inputSchema = z.object({
  clientMessageId: z.string().trim().min(1).max(200),
  body: z.string().trim().max(10000).nullable(),
  mentionedMembershipIds: z.array(z.string().min(1)).max(50),
});
export type AgencyMessageInput = z.infer<typeof inputSchema> & { files: readonly FileInput[] };
export interface AgencyConversationDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  multipart: MultipartPort;
}
export function agencyConversationMutationOptions(d: AgencyConversationDependencies) {
  const requireScope = () => {
    if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
  };
  const changed = async () => {
    requireScope();
    await d.queryClient.invalidateQueries({ queryKey: agencyConversationKey(d.sessionScope) });
  };
  const onError = () => {
    if (d.getScope() === d.sessionScope)
      void d.queryClient.invalidateQueries({ queryKey: adminAccessKeys.all(d.sessionScope) });
  };
  return {
    send: mutationOptions({
      retry: false,
      onError,
      mutationFn: async (input: AgencyMessageInput) => {
        requireScope();
        const value = inputSchema.parse(input);
        if (!value.body && !input.files.length) throw new Error('Message is empty');
        let body: BodyInit | undefined;
        if (input.files.length) {
          validateMessageFiles(input.files);
          const parts: MultipartPart[] = [
            { kind: 'json', name: 'message', value },
            ...input.files.map((file) => ({ kind: 'file' as const, name: 'files', file })),
          ];
          body = await d.multipart.build(parts);
          requireScope();
        }
        const result = unwrapApiResult(
          await d.client.request(`${agencyConversationPath}/messages`, agencyMessageSchema, {
            method: 'POST',
            ...(body ? { body } : { json: value }),
          }),
        );
        await changed();
        return result;
      },
    }),
    edit: mutationOptions({
      retry: false,
      onError,
      mutationFn: async (input: { id: string; body: string | null; expectedUpdatedAt: string }) => {
        requireScope();
        const { id, ...json } = z
          .object({
            id: z.string().min(1),
            body: z.string().trim().max(10000).nullable(),
            expectedUpdatedAt: z.iso.datetime(),
          })
          .parse(input);
        const result = unwrapApiResult(
          await d.client.request(`${agencyConversationPath}/messages/${encodeURIComponent(id)}`, agencyMessageSchema, {
            method: 'PATCH',
            json,
          }),
        );
        await changed();
        return result;
      },
    }),
    read: mutationOptions({
      retry: false,
      mutationFn: async (messageId: string) => {
        requireScope();
        unwrapApiResult(
          await d.client.requestVoid(`${agencyConversationPath}/read`, {
            method: 'POST',
            json: { messageId: z.string().min(1).parse(messageId) },
          }),
        );
        requireScope();
      },
    }),
  };
}
