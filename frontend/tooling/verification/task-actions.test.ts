import { describe, expect, it, vi } from 'vitest';
import { createHttpClient, createQueryClient } from '../../packages/shared/api/index';
import { taskKeys } from '../../packages/entities/task/index';
import { conversationKeys } from '../../packages/entities/conversation/index';
import {
  createTaskInputSchema,
  createTaskMutationOptions as createTaskOptions,
  type CreateTaskDependencies,
} from '../../packages/features/create-task/index';
import { claimTaskMutationOptions } from '../../packages/features/claim-task/index';
import { assignTaskMutationOptions } from '../../packages/features/assign-task/index';
import { completeTaskMutationOptions } from '../../packages/features/complete-task/index';
import { cancelTaskMutationOptions } from '../../packages/features/cancel-task/index';
import { uploadTaskAttachmentMutationOptions } from '../../packages/features/upload-task-attachment/index';
import { startServiceRequestCaseMutationOptions } from '../../packages/features/start-service-request-case/index';
import type { MultipartPort } from '../../packages/shared/platform/index';

// This integration fixture composes independent public action slices, never production features.
function createTaskMutationOptions(
  deps: CreateTaskDependencies,
  multipart: MultipartPort = { build: async () => new FormData() },
) {
  return {
    create: createTaskOptions(deps),
    claim: claimTaskMutationOptions(deps),
    assign: assignTaskMutationOptions(deps),
    complete: completeTaskMutationOptions(deps),
    cancel: cancelTaskMutationOptions(deps),
    uploadAttachment: uploadTaskAttachmentMutationOptions({ ...deps, multipart }),
  };
}

const task = {
  id: 't',
  accommodationId: 'a',
  roomId: 'r',
  reservationId: 'reservation',
  category: 'supplies',
  content: 'Towels',
  status: 'completed',
  createdByStaffId: null,
  ownerStaffId: 'staff',
  origin: 'manual',
  canClaim: false,
  createdAt: '2026-09-08T10:00:00Z',
  updatedAt: '2026-09-08T10:01:00Z',
};

describe('manage task headless behavior', () => {
  it('mirrors backend content trimming and rejects blank/oversize input before transport', () => {
    expect(createTaskInputSchema.parse({ category: 'other', content: '  Check hall  ' }).content).toBe('Check hall');
    expect(createTaskInputSchema.safeParse({ category: 'other', content: '   ' }).success).toBe(false);
    expect(createTaskInputSchema.safeParse({ category: 'other', content: 'a'.repeat(10001) }).success).toBe(false);
  });
  it('the guest process case is optional, never blank, and names no process or version', () => {
    const link = { caseId: 'case' };
    expect(createTaskInputSchema.parse({ category: 'supplies', content: 'Towels', ...link })).toMatchObject(link);
    expect(createTaskInputSchema.parse({ category: 'supplies', content: 'Towels' })).not.toHaveProperty('caseId');
    expect(
      createTaskInputSchema.parse({
        category: 'supplies',
        content: 'Towels',
        ...link,
        processId: 'Process_GuestServiceRequest',
        processVersion: 1,
      }),
    ).toEqual({ category: 'supplies', content: 'Towels', caseId: 'case' });
    expect(
      createTaskInputSchema.safeParse({ category: 'supplies', content: 'Towels', ...link, caseId: '' }).success,
    ).toBe(false);
  });
  it('starting a service request case posts to the accommodation, validates the case and touches no cache', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ processId: 'Process_GuestServiceRequest', processVersion: 1, caseId: 'case' }, { status: 201 }),
      )
      .mockResolvedValueOnce(
        Response.json({ processId: 'Process_GuestServiceRequest', processVersion: 1, caseId: '' }, { status: 201 }),
      );
    const queryClient = createQueryClient();
    const key = taskKeys.lists('s', 'a b');
    queryClient.setQueryData(key, {});
    const options = startServiceRequestCaseMutationOptions({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      accommodationId: 'a b',
    });
    expect(await queryClient.getMutationCache().build(queryClient, options).execute(undefined)).toEqual({
      caseId: 'case',
    });
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      'https://api.example/api/analytic/accommodations/a%20b/guest-service-requests',
    );
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe('POST');
    await expect(queryClient.getMutationCache().build(queryClient, options).execute(undefined)).rejects.toMatchObject({
      error: { kind: 'validation' },
    });
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it('completion invalidates the affected task and archived chat scope without leaking across sessions', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(task)));
    const queryClient = createQueryClient();
    const list = taskKeys.lists('s', 'a');
    const detail = taskKeys.detail('s', 'a', 't');
    const activities = taskKeys.activityPage('s', 'a', 't');
    const other = taskKeys.detail('s', 'a', 'other');
    const anotherSession = taskKeys.lists('new-session', 'a');
    const channels = conversationKeys.scope('s', 'a');
    for (const key of [list, detail, activities, other, anotherSession, channels]) queryClient.setQueryData(key, {});
    const options = createTaskMutationOptions({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      queryClient,
      sessionScope: 's',
      accommodationId: 'a',
    });
    await queryClient.getMutationCache().build(queryClient, options.complete).execute('t');
    for (const key of [list, detail, activities, channels])
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    for (const key of [other, anotherSession]) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.example/api/task/accommodations/a/tasks/t/complete');
    queryClient.clear();
  });
  it('a server conflict is not retried and does not optimistically alter task state', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(JSON.stringify({ code: 'TASK_NOT_IN_PROGRESS', message: 'Task is not in progress' }), {
          status: 409,
        }),
    );
    const queryClient = createQueryClient();
    const key = taskKeys.detail('s', 'a', 't');
    queryClient.setQueryData(key, { status: 'claimed' });
    const options = createTaskMutationOptions({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      queryClient,
      sessionScope: 's',
      accommodationId: 'a',
    });
    await expect(
      queryClient.getMutationCache().build(queryClient, options.complete).execute('t'),
    ).rejects.toMatchObject({ error: { status: 409 } });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(key)).toEqual({ status: 'claimed' });
    expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it.each(['claim', 'assign'] as const)('%s refreshes guest task chat visibility', async (action) => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ ...task, status: action === 'claim' ? 'claimed' : 'force_assigned' })),
      );
    const queryClient = createQueryClient();
    const channels = [...conversationKeys.scope('s', 'a'), 'lists'];
    const channel = [...conversationKeys.scope('s', 'a'), 'channel', 'c'];
    const otherHotel = conversationKeys.scope('s', 'other');
    for (const key of [channels, channel, otherHotel]) queryClient.setQueryData(key, {});
    const options = createTaskMutationOptions({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      queryClient,
      sessionScope: 's',
      accommodationId: 'a',
    });
    if (action === 'claim') await queryClient.getMutationCache().build(queryClient, options.claim).execute('t');
    else await queryClient.getMutationCache().build(queryClient, options.assign).execute({ id: 't', staffId: 'staff' });
    expect(queryClient.getQueryState(channels)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(channel)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(otherHotel)?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it('evidence upload preserves multipart boundary generation and only refreshes attachments', async () => {
    const attachment = {
      id: 'f',
      purpose: 'evidence',
      filename: 'photo.png',
      mediaType: 'image/png',
      sizeBytes: 10,
      uploadedAt: task.updatedAt,
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(attachment), { status: 201 }));
    const queryClient = createQueryClient();
    const attachments = taskKeys.attachments('s', 'a', 't');
    const list = taskKeys.lists('s', 'a');
    queryClient.setQueryData(attachments, []);
    queryClient.setQueryData(list, []);
    const formData = new FormData();
    formData.append('file', new Blob(['bytes'], { type: 'image/png' }), 'photo.png');
    const options = createTaskMutationOptions(
      {
        client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
        queryClient,
        sessionScope: 's',
        accommodationId: 'a',
      },
      {
        build: async (parts) => {
          expect(parts[0]).toMatchObject({ kind: 'file', name: 'file', file: { name: 'photo.png' } });
          return formData;
        },
      },
    );
    await queryClient
      .getMutationCache()
      .build(queryClient, options.uploadAttachment)
      .execute({
        id: 't',
        purpose: 'evidence',
        file: { kind: 'blob', name: 'photo.png', mediaType: 'image/png', size: 5, blob: new Blob(['bytes']) },
      });
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      'https://api.example/api/task/accommodations/a/tasks/t/attachments?purpose=evidence',
    );
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe(formData);
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).has('content-type')).toBe(false);
    expect(queryClient.getQueryState(attachments)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(list)?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it('guest creation refreshes the newly created task chat while retaining the exact create payload', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ...task, status: 'broadcasted', ownerStaffId: null }));
    const queryClient = createQueryClient();
    const conversations = conversationKeys.scope('guest-session', 'a');
    queryClient.setQueryData(conversations, []);
    const options = createTaskOptions({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      queryClient,
      sessionScope: 'guest-session',
      accommodationId: 'a',
    });
    await queryClient
      .getMutationCache()
      .build(queryClient, options)
      .execute({ category: 'supplies', content: '  Towels  ' });
    expect(fetcher.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ category: 'supplies', content: 'Towels' }));
    expect(queryClient.getQueryState(conversations)?.isInvalidated).toBe(true);
    queryClient.clear();
  });
  it('guest cancellation uses the real endpoint and refreshes archived conversation state', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ...task, status: 'cancelled_by_guest', ownerStaffId: null }));
    const queryClient = createQueryClient();
    const conversations = conversationKeys.scope('guest-session', 'a');
    const detail = taskKeys.detail('guest-session', 'a', 't');
    queryClient.setQueryData(conversations, []);
    queryClient.setQueryData(detail, {});
    const options = cancelTaskMutationOptions({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      queryClient,
      sessionScope: 'guest-session',
      accommodationId: 'a',
    });
    await queryClient.getMutationCache().build(queryClient, options).execute('t');
    expect(fetcher.mock.calls[0]?.[0]).toBe('https://api.example/api/task/accommodations/a/tasks/t/cancel');
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(queryClient.getQueryState(conversations)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detail)?.isInvalidated).toBe(true);
    queryClient.clear();
  });
  it('late cancellation does not repopulate cleared cache or invalidate a newer session', async () => {
    let resolveResponse: ((response: Response) => void) | undefined;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveResponse = resolve;
        }),
    );
    const queryClient = createQueryClient();
    const options = cancelTaskMutationOptions({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      queryClient,
      sessionScope: 'old',
      accommodationId: 'a',
    });
    const pending = queryClient.getMutationCache().build(queryClient, options).execute('t');
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    queryClient.clear();
    const newer = taskKeys.detail('new', 'a', 't');
    queryClient.setQueryData(newer, { status: 'broadcasted' });
    resolveResponse?.(Response.json({ ...task, status: 'cancelled_by_guest', ownerStaffId: null }));
    await pending;
    expect(queryClient.getQueryData(taskKeys.detail('old', 'a', 't'))).toBeUndefined();
    expect(queryClient.getQueryState(newer)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryData(newer)).toEqual({ status: 'broadcasted' });
    queryClient.clear();
  });
  it('rejects unsupported task attachment metadata before platform conversion or HTTP', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const build = vi.fn<MultipartPort['build']>();
    const queryClient = createQueryClient();
    const options = uploadTaskAttachmentMutationOptions({
      client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
      queryClient,
      sessionScope: 's',
      accommodationId: 'a',
      multipart: { build },
    });
    await expect(
      queryClient
        .getMutationCache()
        .build(queryClient, options)
        .execute({
          id: 't',
          purpose: 'evidence',
          file: {
            kind: 'uri',
            uri: 'file:///recording.mp3',
            name: 'recording.mp3',
            mediaType: 'audio/mpeg',
            size: 100,
          },
        }),
    ).rejects.toThrow();
    expect(build).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
    queryClient.clear();
  });
});
