import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import type { MultipartPort } from '@repo/shared/platform';
import { agencyConversationMutationOptions } from './actions';

const time = '2026-10-26T00:00:00Z';
const message = {
  id: 'message',
  senderMembershipId: 'member',
  senderName: 'Member',
  body: 'Hello',
  clientMessageId: 'retry-id',
  mentionedMembershipIds: [],
  attachments: [],
  createdAt: time,
  updatedAt: time,
};
const input = { clientMessageId: 'retry-id', body: ' Hello ', mentionedMembershipIds: [], files: [] };
function setup(
  fetcher: typeof fetch,
  getScope = () => 'session',
  multipart: MultipartPort = { build: async () => new FormData() },
) {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  return {
    invalidate,
    actions: agencyConversationMutationOptions({
      client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
      queryClient,
      sessionScope: 'session',
      getScope,
      multipart,
    }),
  };
}
describe('Agency conversation actions', () => {
  it('sends an explicit retry key and never accepts client supplied organization or sender', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(message));
    const { actions, invalidate } = setup(fetcher);
    await actions.send.mutationFn!(
      { ...input, organizationId: 'foreign', senderMembershipId: 'foreign' } as typeof input,
      {} as never,
    );
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({
      clientMessageId: 'retry-id',
      body: 'Hello',
      mentionedMembershipIds: [],
    });
    expect(invalidate).toHaveBeenCalledOnce();
    expect(actions.send.retry).toBe(false);
  });
  it('does not dispatch under another session after asynchronous multipart conversion', async () => {
    let scope = 'session';
    const fetcher = vi.fn<typeof fetch>();
    const { actions } = setup(fetcher, () => scope, {
      build: async () => {
        scope = 'other';
        return new FormData();
      },
    });
    await expect(
      actions.send.mutationFn!(
        { ...input, files: [{ kind: 'blob', blob: new Blob(['x']), name: 'a.png', size: 1, mediaType: 'image/png' }] },
        {} as never,
      ),
    ).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('does not refresh another session when the response arrives after sign out', async () => {
    let scope = 'session';
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => {
      scope = 'other';
      return Response.json(message);
    });
    const { actions, invalidate } = setup(fetcher, () => scope);
    await expect(actions.send.mutationFn!(input, {} as never)).rejects.toThrow('Session changed');
    expect(invalidate).not.toHaveBeenCalled();
  });
  it('refuses empty and oversized input without network requests', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const { actions } = setup(fetcher);
    await expect(actions.send.mutationFn!({ ...input, body: ' ' }, {} as never)).rejects.toThrow();
    await expect(actions.send.mutationFn!({ ...input, body: 'x'.repeat(10001) }, {} as never)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('preserves stale-edit conflicts and submits the exact version', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ code: 'COMMUNICATION_MESSAGE_CHANGED' }, { status: 409 }));
    const { actions, invalidate } = setup(fetcher);
    await expect(
      actions.edit.mutationFn!({ id: 'message/1', body: 'Changed', expectedUpdatedAt: time }, {} as never),
    ).rejects.toThrow();
    expect(String(fetcher.mock.calls[0]![0])).toContain('message%2F1');
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ body: 'Changed', expectedUpdatedAt: time });
    expect(invalidate).not.toHaveBeenCalled();
    expect(actions.edit.retry).toBe(false);
  });
  it('refuses read acknowledgement before any request when scope changed', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const { actions } = setup(fetcher, () => 'different');
    await expect(actions.read.mutationFn!('message', {} as never)).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
