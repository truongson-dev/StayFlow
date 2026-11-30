import { describe, expect, it, vi } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { sendMessageMutationOptions } from './message-mutations';
import { createHttpClient } from '@repo/shared/api';
import type { FileInput, MultipartPart, MultipartPort } from '@repo/shared/platform';
import { createSendMessageActions } from '../api/message-action';
import { validateMessageFiles } from '@repo/entities/conversation';
const file: FileInput = { kind: 'blob', blob: new Blob(['x']), name: 'x.png', mediaType: 'image/png', size: 1 };
const message = {
  id: 'm',
  channelId: 'c',
  senderStaffId: 's',
  senderReservationId: null,
  body: null,
  clientMessageId: 'stable',
  createdAt: '2026-09-08T00:00:00Z',
  updatedAt: '2026-09-08T00:00:00Z',
  attachments: [],
};
describe('message multipart contract', () => {
  it('sends typed JSON message part and repeated files, preserving key for caller retry', async () => {
    let received: readonly MultipartPart[] = [];
    const body = new FormData();
    const multipart: MultipartPort = {
      build: async (parts) => {
        received = parts;
        return body;
      },
    };
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(message)));
    const client = createHttpClient({ baseUrl: 'https://example.test', fetcher });
    await createSendMessageActions(client, 'h', 'c', multipart).media({
      clientMessageId: 'stable',
      body: null,
      files: [file, file],
    });
    expect(received).toEqual([
      { kind: 'json', name: 'message', value: { clientMessageId: 'stable', body: null } },
      { kind: 'file', name: 'files', file },
      { kind: 'file', name: 'files', file },
    ]);
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe(body);
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).has('content-type')).toBe(false);
  });
  it('rejects empty/excess count, oversized or unsupported media before platform IO', async () => {
    const build = vi.fn(async () => new FormData());
    const fetcher = vi.fn<typeof fetch>();
    const action = createSendMessageActions(createHttpClient({ baseUrl: 'https://example.test', fetcher }), 'h', 'c', {
      build,
    });
    for (const files of [
      [],
      Array.from({ length: 11 }, () => file),
      [{ ...file, size: 25 * 1024 * 1024 + 1 }],
      [{ ...file, mediaType: 'audio/mpeg' }],
    ]) {
      await expect(action.media({ clientMessageId: 'stable', body: null, files })).rejects.toThrow();
    }
    expect(build).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
    expect(() =>
      validateMessageFiles([{ ...file, size: 25 * 1024 * 1024, mediaType: 'video/quicktime' }]),
    ).not.toThrow();
  });
});

it('retries the whole set with the same identity after preparation fails on the second file', async () => {
  const files = [file, { ...file, name: 'second.png' }, { ...file, name: 'third.png' }];
  const prepared: string[][] = [];
  const build = vi.fn<MultipartPort['build']>(async (parts) => {
    const names: string[] = [];
    prepared.push(names);
    for (const part of parts) {
      if (part.kind !== 'file') continue;
      names.push(part.file.name);
      if (prepared.length === 1 && names.length === 2) throw new Error('Second file unavailable');
    }
    return new FormData();
  });
  const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(message)));
  const action = createSendMessageActions(createHttpClient({ baseUrl: 'https://example.test', fetcher }), 'h', 'c', {
    build,
  });
  const input = { clientMessageId: 'stable', body: null, files };
  await expect(action.media(input)).rejects.toThrow('Second file unavailable');
  expect(fetcher).not.toHaveBeenCalled();
  await expect(action.media(input)).resolves.toMatchObject({ clientMessageId: 'stable' });
  expect(prepared).toEqual([
    ['x.png', 'second.png'],
    ['x.png', 'second.png', 'third.png'],
  ]);
  expect(build.mock.calls[0]?.[0]).toEqual(build.mock.calls[1]?.[0]);
  expect(fetcher).toHaveBeenCalledOnce();
});

it('ends a stalled multipart preparation at the caller deadline and permits a whole-message retry', async () => {
  vi.useFakeTimers();
  const queryClient = new QueryClient();
  try {
    let aborted = false;
    const build = vi
      .fn<MultipartPort['build']>()
      .mockImplementationOnce(
        (_parts, signal) =>
          new Promise(() => {
            signal?.addEventListener('abort', () => {
              aborted = true;
            });
          }),
      )
      .mockResolvedValue(new FormData());
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(message)));
    const options = sendMessageMutationOptions({
      client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      channelId: 'c',
      multipart: { build },
      timeoutMs: 100,
    });
    const observer = new MutationObserver(queryClient, options.media);
    const input = { clientMessageId: 'stable', body: null, files: [file, file] };
    const failure = expect(observer.mutate(input)).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(100);
    await failure;
    expect(aborted).toBe(true);
    expect(observer.getCurrentResult().isPending).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    await expect(observer.mutate(input)).resolves.toMatchObject({ clientMessageId: 'stable' });
    expect(build.mock.calls[0]?.[0]).toEqual(build.mock.calls[1]?.[0]);
  } finally {
    queryClient.clear();
    vi.useRealTimers();
  }
});

it.each(['text', 'media'] as const)(
  'finishes acknowledged %s sends even when history refresh hangs or rejects',
  async (kind) => {
    vi.useFakeTimers();
    const queryClient = new QueryClient();
    try {
      const refresh = vi
        .spyOn(queryClient, 'invalidateQueries')
        .mockImplementationOnce(() => new Promise(() => {}))
        .mockRejectedValueOnce(new Error('History unavailable'));
      const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(message)));
      const options = sendMessageMutationOptions({
        client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
        queryClient,
        sessionScope: 's',
        accommodationId: 'h',
        channelId: 'c',
        multipart: { build: async () => new FormData() },
        timeoutMs: 100,
      });
      const observer =
        kind === 'text'
          ? new MutationObserver(queryClient, options.text)
          : new MutationObserver(queryClient, options.media);
      const input = { clientMessageId: 'stable', body: 'hello', files: [file] };
      for (let attempt = 0; attempt < 2; attempt++) {
        const sent = vi.fn();
        const pending = observer.mutate(input).then(sent);
        await vi.advanceTimersByTimeAsync(1);
        expect(sent).toHaveBeenCalledWith(expect.objectContaining({ id: 'm' }));
        expect(observer.getCurrentResult().isSuccess).toBe(true);
        await vi.advanceTimersByTimeAsync(200);
        expect(observer.getCurrentResult().isError).toBe(false);
        await pending;
      }
      expect(refresh).toHaveBeenCalledTimes(2);
    } finally {
      queryClient.clear();
      vi.useRealTimers();
    }
  },
);
it('preserves awaited refresh for callers without a deadline', async () => {
  const queryClient = new QueryClient();
  let finishRefresh: () => void = () => {};
  const refreshed = new Promise<void>((resolve) => {
    finishRefresh = resolve;
  });
  vi.spyOn(queryClient, 'invalidateQueries').mockReturnValue(refreshed);
  const options = sendMessageMutationOptions({
    client: createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async () => new Response(JSON.stringify(message)),
    }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'h',
    channelId: 'c',
    multipart: { build: async () => new FormData() },
  });
  try {
    expect(
      options.text.onSuccess?.(message, { clientMessageId: 'stable', body: 'hello' }, undefined, {
        client: queryClient,
        meta: undefined,
        mutationKey: undefined,
      }),
    ).toBe(refreshed);
    finishRefresh();
    await refreshed;
  } finally {
    queryClient.clear();
  }
});

it('shares one deadline between multipart preparation and the POST', async () => {
  vi.useFakeTimers();
  const queryClient = new QueryClient();
  try {
    const refresh = vi.spyOn(queryClient, 'invalidateQueries');
    const fetcher = vi.fn<typeof fetch>(
      () => new Promise((resolve) => setTimeout(() => resolve(new Response(JSON.stringify(message))), 30)),
    );
    const options = sendMessageMutationOptions({
      client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
      queryClient,
      sessionScope: 's',
      accommodationId: 'h',
      channelId: 'c',
      timeoutMs: 100,
      multipart: { build: () => new Promise((resolve) => setTimeout(() => resolve(new FormData()), 80)) },
    });
    const observer = new MutationObserver(queryClient, options.media);
    const failed = expect(
      observer.mutate({ clientMessageId: 'stable', body: null, files: [file] }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(99);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(observer.getCurrentResult().isPending).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    await failed;
    expect(observer.getCurrentResult().isError).toBe(true);
    await vi.advanceTimersByTimeAsync(20);
    expect(refresh).not.toHaveBeenCalled();
  } finally {
    queryClient.clear();
    vi.useRealTimers();
  }
});
