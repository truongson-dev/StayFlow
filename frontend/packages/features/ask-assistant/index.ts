import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import {
  ApiRequestError,
  apiErrorCode,
  isApiErrorCode,
  type ApiErrorCode,
  type EventStreamClient,
  unwrapApiResult,
} from '@repo/shared/api';
import {
  assistantPath,
  assistantReplySchema,
  assistantProgressSchema,
  assistantDeltaSchema,
  assistantCancelSchema,
  assistantKeys,
  type AssistantDependencies,
  type AssistantProgress,
  type AssistantReply,
} from '@repo/entities/assistant';
/** Codes this client reports itself when the answer's delivery is uncertain; the backend never sends them. */
const DELIVERY_TIMEOUT = 'CHAT_RESPONSE_TIMEOUT';
const DELIVERY_INTERRUPTED = 'CHAT_STREAM_INTERRUPTED';
// Longer than the provider timeout; bounds silent connections without retrying paid work.
const assistantIdleTimeoutMs = 90_000;

export function askAssistantMutation(
  deps: AssistantDependencies & {
    queryClient: QueryClient;
    streamClient: EventStreamClient;
    onProgress: (stage: AssistantProgress) => void;
    onText: (text: string) => void;
  },
) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async ({
      signal,
      ...input
    }: {
      question: string;
      conversation_id: string | null;
      client_request_id: string;
      /** Aborted when the user stops; the request is then reported as CHAT_CANCELLED. */
      signal?: AbortSignal;
    }) => {
      let result: AssistantReply | undefined;
      let accepted = false;
      let text = '';
      const controller = new AbortController();
      let timedOut = false;
      let idleTimer: ReturnType<typeof setTimeout>;
      const touch = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, assistantIdleTimeoutMs);
      };
      touch();
      signal?.addEventListener('abort', () => controller.abort());
      try {
        await deps.streamClient.subscribe(`${assistantPath(deps.accommodationId)}/stream`, {
          method: 'POST',
          json: input,
          signal: controller.signal,
          onEvent: (event) => {
            if (result) return;
            touch();
            const data: unknown = JSON.parse(event.data);
            if (event.event === 'progress') deps.onProgress(assistantProgressSchema.parse(data).stage);
            else if (event.event === 'answer') {
              assistantReplySchema.parse(data);
              accepted = true;
            } else if (event.event === 'delta') {
              if (!accepted || result) throw new Error('Unexpected answer fragment');
              text += assistantDeltaSchema.parse(data).text;
              if (text.length > 100000) throw new Error('Answer too large');
              deps.onText(text);
            } else if (event.event === 'done') {
              const completed = assistantReplySchema.parse(data);
              if (!accepted || completed.message !== text) throw new Error('Incomplete answer');
              result = completed;
              controller.abort(); // A validated terminal event is sufficient; do not wait for EOF.
            } else if (event.event === 'error') {
              const error = data as { status?: unknown; code?: unknown };
              throw new ApiRequestError({
                kind: 'http',
                status: typeof error.status === 'number' ? error.status : 503,
                code: typeof error.code === 'string' ? error.code : 'CHAT_UNAVAILABLE',
                message: 'Assistant request failed',
              });
            }
          },
        });
      } catch (error) {
        if (!result) {
          if (signal?.aborted)
            throw new ApiRequestError({
              kind: 'http',
              status: 409,
              code: 'CHAT_CANCELLED',
              message: 'Assistant stopped',
            });
          if (!timedOut && error instanceof ApiRequestError && error.error.kind === 'http') throw error;
          throw new ApiRequestError({
            kind: 'http',
            status: timedOut ? 504 : 503,
            code: timedOut ? DELIVERY_TIMEOUT : DELIVERY_INTERRUPTED,
            message: 'Assistant delivery uncertain',
          });
        }
      } finally {
        clearTimeout(idleTimer!);
      }
      if (!result)
        throw new ApiRequestError({
          kind: 'http',
          status: 503,
          code: DELIVERY_INTERRUPTED,
          message: 'Assistant stream interrupted',
        });
      return result;
    },
    // Failed paid calls also change usage. Avoid awaiting history before displaying the completed answer.
    onSettled: () => {
      void deps.queryClient.invalidateQueries({ queryKey: assistantKeys(deps) });
    },
  });
}
/** Stop a question still being answered; the server stops before its next paid call and saves nothing. */
export async function cancelAssistantRequest(deps: AssistantDependencies, clientRequestId: string) {
  return unwrapApiResult(
    await deps.client.request(
      `${assistantPath(deps.accommodationId)}/requests/${encodeURIComponent(clientRequestId)}/cancel`,
      assistantCancelSchema,
      { method: 'POST' },
    ),
  ).cancelled;
}
export async function deleteAssistantConversation(deps: AssistantDependencies, id: string) {
  return unwrapApiResult(
    await deps.client.requestVoid(`${assistantPath(deps.accommodationId)}/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  );
}

/** A field left out is kept as it is; renaming or pinning never moves a conversation by its last message. */
export async function updateAssistantConversation(
  deps: AssistantDependencies,
  id: string,
  change: { title?: string; pinned?: boolean },
) {
  return unwrapApiResult(
    await deps.client.requestVoid(`${assistantPath(deps.accommodationId)}/conversations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      json: change,
    }),
  );
}

/** Answers whose delivery or result is still uncertain: the same intent is reused, never a new paid call. */
const UNCERTAIN_DELIVERY: readonly ApiErrorCode[] = [
  'CHAT_REQUEST_IN_PROGRESS',
  'CHAT_CONVERSATION_BUSY',
  'CHAT_REQUEST_IN_PROGRESS_OR_FAILED',
];
/** Answers that need the input, access or quota to change first, so a paid retry is never offered. */
const NEEDS_CHANGE: readonly ApiErrorCode[] = [
  ...UNCERTAIN_DELIVERY,
  'CHAT_CONVERSATION_CHANGED',
  'CHAT_TOOL_LIMIT',
  'CHAT_INVALID_INPUT',
  'CHAT_SENSITIVE_INPUT',
  'CHAT_INVALID_SCOPE',
  'CHAT_TOOL_DENIED',
  'CHAT_FORBIDDEN',
  'CHAT_QUOTA_EXCEEDED',
  'CHAT_RATE_LIMIT',
];

/** Reuse the intent only while its delivery/result is uncertain. Never auto-resend a paid call. */
export function retainAssistantRequest(error: unknown): boolean {
  if (!(error instanceof ApiRequestError) || error.error.kind !== 'http') return true;
  const code = error.error.code;
  if (!code?.startsWith('CHAT_')) return true;
  if (code === DELIVERY_TIMEOUT || code === DELIVERY_INTERRUPTED) return true;
  return isApiErrorCode(code) && UNCERTAIN_DELIVERY.includes(code);
}

/** Do not offer a paid retry when changing the input, access or quota is required first. */
export function assistantRecoveryAction(error: unknown): 'retry' | 'new_conversation' | 'none' {
  if (!(error instanceof ApiRequestError) || error.error.kind !== 'http') return 'retry';
  const code = apiErrorCode(error);
  if (code === 'CHAT_CONTEXT_LIMIT' || code === 'CHAT_INVALID_CONTEXT') return 'new_conversation';
  if ((code && NEEDS_CHANGE.includes(code)) || [400, 401, 403, 404, 429].includes(error.error.status)) return 'none';
  return 'retry';
}
