import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiRequestError, createHttpClient, type EventStreamClient } from '@repo/shared/api';
import { askAssistantMutation, assistantRecoveryAction, retainAssistantRequest } from './index';

const input = {
  question: 'Thu chi hôm nay?',
  conversation_id: 'conversation',
  client_request_id: 'request-1234567890',
};
const reply = {
  conversationId: 'conversation',
  status: 'SUCCESS',
  message: 'Đã kiểm tra.',
  messageId: 'message',
  citations: [],
  createdAt: '2026-10-27T02:00:00Z',
  accommodationId: 'hotel',
};
const clients: QueryClient[] = [];
function run(subscribe: EventStreamClient['subscribe']) {
  const queryClient = new QueryClient();
  clients.push(queryClient);
  const onText = vi.fn();
  const options = askAssistantMutation({
    client: createHttpClient({ baseUrl: 'https://example.invalid' }),
    accommodationId: 'hotel',
    sessionScope: 'session',
    queryClient,
    streamClient: { subscribe },
    onProgress: vi.fn(),
    onText,
  });
  const pending = new MutationObserver(queryClient, options).mutate(input);
  return { pending, onText };
}
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
  vi.useRealTimers();
});
const failure = (code: string, status = 422) =>
  new ApiRequestError({ kind: 'http', status, code, message: 'untrusted server text' });

it('keeps the same request key when delivery is uncertain', () => {
  for (const code of ['CHAT_STREAM_INTERRUPTED', 'CHAT_RESPONSE_TIMEOUT', 'CHAT_REQUEST_IN_PROGRESS']) {
    expect(retainAssistantRequest(failure(code))).toBe(true);
  }
  expect(retainAssistantRequest(failure('CHAT_MODEL_UNAVAILABLE', 503))).toBe(false);
});
it('does not offer futile paid retries for quota permission or input failures', () => {
  for (const [code, status] of [
    ['CHAT_QUOTA_EXCEEDED', 429],
    ['CHAT_FORBIDDEN', 403],
    ['CHAT_TOOL_LIMIT', 422],
    ['CHAT_SENSITIVE_INPUT', 400],
    ['CHAT_RATE_LIMIT', 429],
    ['CHAT_REQUEST_IN_PROGRESS', 409],
  ] as const) {
    expect(assistantRecoveryAction(failure(code, status))).toBe('none');
  }
  expect(assistantRecoveryAction(failure('CHAT_CONTEXT_LIMIT'))).toBe('new_conversation');
  expect(assistantRecoveryAction(failure('CHAT_MODEL_UNAVAILABLE', 503))).toBe('retry');
});
it('preserves a known SSE failure and never automatically retries', async () => {
  const subscribe = vi.fn<EventStreamClient['subscribe']>(async (_path, options) => {
    options.onEvent({
      event: 'error',
      data: JSON.stringify({ code: 'CHAT_TOOL_LIMIT', status: 422, message: 'untrusted private text' }),
    });
  });
  const { pending, onText } = run(subscribe);
  await expect(pending).rejects.toMatchObject({ error: { code: 'CHAT_TOOL_LIMIT', status: 422 } });
  expect(subscribe).toHaveBeenCalledTimes(1);
  expect(onText).not.toHaveBeenCalled();
});
it('rejects EOF without a terminal result as uncertain delivery', async () => {
  await expect(run(async () => {}).pending).rejects.toMatchObject({ error: { code: 'CHAT_STREAM_INTERRUPTED' } });
});
it('does not accept a terminal result that differs from streamed content', async () => {
  const { pending } = run(async (_path, { onEvent }) => {
    onEvent({ event: 'answer', data: JSON.stringify({ ...reply, message: '' }) });
    onEvent({ event: 'delta', data: JSON.stringify({ text: 'incomplete' }) });
    onEvent({ event: 'done', data: JSON.stringify(reply) });
  });
  await expect(pending).rejects.toMatchObject({ error: { code: 'CHAT_STREAM_INTERRUPTED' } });
});
it('accepts a validated terminal answer without waiting for connection close', async () => {
  const { pending } = run(async (_path, { onEvent, signal }) => {
    onEvent({ event: 'answer', data: JSON.stringify({ ...reply, message: '' }) });
    onEvent({ event: 'delta', data: JSON.stringify({ text: reply.message }) });
    onEvent({ event: 'done', data: JSON.stringify(reply) });
    expect(signal?.aborted).toBe(true);
    throw new ApiRequestError({ kind: 'aborted', message: 'closed' });
  });
  await expect(pending).resolves.toEqual(reply);
});
it('ends a silent connection after the idle deadline without resending', async () => {
  vi.useFakeTimers();
  const subscribe = vi.fn<EventStreamClient['subscribe']>(
    async (_path, { signal }) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
      }),
  );
  const { pending } = run(subscribe);
  const rejected = expect(pending).rejects.toMatchObject({ error: { code: 'CHAT_RESPONSE_TIMEOUT' } });
  await vi.advanceTimersByTimeAsync(90_000);
  await rejected;
  expect(subscribe).toHaveBeenCalledTimes(1);
});
