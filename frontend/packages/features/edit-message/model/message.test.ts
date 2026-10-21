import { expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { editMessage } from '../api/message-action';
it('allows clearing text on existing media and leaves sender authorization to backend', async () => {
  const payload = {
    id: 'm',
    channelId: 'c',
    senderStaffId: null,
    senderReservationId: 'guest',
    body: null,
    clientMessageId: 'stable',
    createdAt: '2026-09-08T00:00:00Z',
    updatedAt: '2026-09-08T00:00:00Z',
    attachments: [{ id: 'a', mediaType: 'image/png', originalFilename: null, sizeBytes: 1 }],
  };
  const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(payload)));
  await editMessage(createHttpClient({ baseUrl: 'https://example.test', fetcher }), 'h', 'c', 'm/1', { body: null });
  expect(String(fetcher.mock.calls[0]?.[0])).toContain('/messages/m%2F1');
  expect(fetcher.mock.calls[0]?.[1]?.body).toBe('{"body":null}');
});
