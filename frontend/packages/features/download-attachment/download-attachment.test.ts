import { expect, it, vi } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { downloadAttachment } from './index';

function dependencies(fetcher: typeof fetch) {
  return { client: createHttpClient({ baseUrl: 'https://api.test', fetcher }), accommodationId: 'a/1' };
}

it('reads a message attachment from its channel and message', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('bytes'));
  const blob = await downloadAttachment(dependencies(fetcher), {
    kind: 'message',
    channelId: 'c',
    messageId: 'm',
    attachmentId: 'f',
  });
  expect(await blob.text()).toBe('bytes');
  expect(String(fetcher.mock.calls[0]![0])).toContain('/c/messages/m/attachments/f');
});

it('reads a task attachment from its task', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('evidence'));
  const blob = await downloadAttachment(dependencies(fetcher), { kind: 'task', taskId: 't', attachmentId: 'f' });
  expect(await blob.text()).toBe('evidence');
  expect(String(fetcher.mock.calls[0]![0])).toContain('/tasks/t/attachments/f');
});

it('throws the failed request instead of returning empty bytes', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('', { status: 404 }));
  await expect(
    downloadAttachment(dependencies(fetcher), { kind: 'task', taskId: 't', attachmentId: 'f' }),
  ).rejects.toThrow();
});
