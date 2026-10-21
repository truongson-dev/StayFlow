import { expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { messageAttachmentPath, createConversationApi } from './conversation-api';
it('downloads scoped message media with Bearer and cancellation via shared binary transport', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('bytes', { headers: { 'content-type': 'image/png' } }));
  const client = createHttpClient({
    baseUrl: 'https://example.test',
    fetcher,
    getHeaders: () => ({ Authorization: 'Bearer test-token' }),
  });
  const controller = new AbortController();
  const result = await createConversationApi(client).downloadAttachment('h/1', 'c/1', 'm/1', 'a/1', controller.signal);
  expect(await result.text()).toBe('bytes');
  expect(String(fetcher.mock.calls[0]?.[0])).toBe(
    'https://example.test/api/communication/accommodations/h%2F1/channels/c%2F1/messages/m%2F1/attachments/a%2F1',
  );
  expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer test-token');
  expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
});

it('exposes the same encoded attachment endpoint for direct native image loading', () => {
  expect(messageAttachmentPath('h/1', 'c/1', 'm/1', 'a/1')).toBe(
    '/api/communication/accommodations/h%2F1/channels/c%2F1/messages/m%2F1/attachments/a%2F1',
  );
});
