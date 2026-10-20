import { taskCollectionQueryOptions } from '../api/collection-query';
import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { taskListInputSchema, taskSchema, taskAttachmentSchema } from './task.schema';
import { taskAttachmentPath, createTaskApi } from '../api/task-api';

describe('task backend contracts', () => {
  it('preserves nullable references and accepts only backend wire enum values', () => {
    const task = {
      id: 't',
      accommodationId: 'a',
      roomId: null,
      reservationId: null,
      category: 'house-keeping',
      content: 'Clean hallway',
      status: 'broadcasted',
      createdByStaffId: 'staff',
      ownerStaffId: null,
      origin: 'manual',
      canClaim: false,
      createdAt: '2026-09-08T10:00:00Z',
      updatedAt: '2026-09-08T10:00:00Z',
    };
    expect(taskSchema.parse(task)).toEqual(task);
    expect(taskSchema.safeParse({ ...task, canClaim: undefined }).success).toBe(false);
    expect(taskSchema.safeParse({ ...task, canClaim: 'true' }).success).toBe(false);
    expect(taskSchema.safeParse({ ...task, status: 'BROADCASTED' }).success).toBe(false);
    expect(
      taskAttachmentSchema.safeParse({
        id: 'f',
        purpose: 'evidence',
        filename: null,
        mediaType: 'image/png',
        sizeBytes: Number.MAX_SAFE_INTEGER + 1,
        uploadedAt: task.createdAt,
      }).success,
    ).toBe(false);
  });
  it('downloads authenticated attachment bytes without parsing them as JSON', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('image-bytes', { headers: { 'content-type': 'image/png' } }));
    const client = createHttpClient({
      baseUrl: 'https://api.example',
      fetcher,
      getHeaders: () => ({ Authorization: 'Bearer fixture' }),
    });
    const result = await createTaskApi(client).downloadAttachment('a', 't', 'f');
    expect(result.ok).toBe(true);
    if (result.ok) expect(await result.data.text()).toBe('image-bytes');
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer fixture');
  });
});

it('encodes every attachment path segment for native image URLs', () => {
  expect(taskAttachmentPath('h/1', 't/1', 'f/1')).toBe(
    '/api/task/accommodations/h%2F1/tasks/t%2F1/attachments/f%2F1/content',
  );
});

it('preserves every server filter across pages and separates filtered results from staff workload data', async () => {
  const calls: string[] = [];
  const signals: Array<AbortSignal | null | undefined> = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url, options) => {
      calls.push(String(url));
      signals.push(options?.signal);
      const page = Number(new URL(String(url)).searchParams.get('page'));
      return Response.json({
        items: [
          {
            id: `t${page}`,
            accommodationId: 'a',
            roomId: null,
            reservationId: null,
            category: 'supplies',
            content: 'Khăn',
            status: 'broadcasted',
            createdByStaffId: 'staff',
            ownerStaffId: null,
            origin: 'manual',
            canClaim: false,
            createdAt: '2026-09-07T00:00:00Z',
            updatedAt: '2026-09-07T00:00:00Z',
          },
        ],
        page,
        size: 100,
        hasNext: page === 0,
      });
    },
  });
  const d = { client, sessionScope: 's', accommodationId: 'a' };
  const filters = {
    search: ' khăn ',
    source: 'internal' as const,
    status: 'broadcasted' as const,
    createdFrom: '2026-09-06T17:00:00Z',
    createdUntil: '2026-09-07T17:00:00Z',
  };
  const query = taskCollectionQueryOptions(d, filters);
  expect((await new QueryClient().fetchQuery(query)).map((t) => t.id)).toEqual(['t0', 't1']);
  expect(calls).toHaveLength(2);
  for (const url of calls) {
    const params = new URL(url).searchParams;
    expect(params.get('search')).toBe('khăn');
    expect(params.get('source')).toBe('internal');
    expect(params.get('status')).toBe('broadcasted');
    expect(params.get('createdFrom')).toBe(filters.createdFrom);
    expect(params.get('createdUntil')).toBe(filters.createdUntil);
  }
  expect(signals.every((signal) => signal instanceof AbortSignal)).toBe(true);
  expect(query.queryKey).not.toEqual(taskCollectionQueryOptions(d).queryKey);
  expect(taskCollectionQueryOptions(d, { search: ' ' }).queryKey).toEqual(taskCollectionQueryOptions(d).queryKey);
  expect(query.queryKey).not.toEqual(taskCollectionQueryOptions({ ...d, sessionScope: 'other' }, filters).queryKey);
});
it('rejects invalid filter contracts before sending a request', () => {
  expect(taskListInputSchema.safeParse({ source: 'system' }).success).toBe(true);
  expect(taskListInputSchema.safeParse({ status: 'unknown' }).success).toBe(false);
  expect(taskListInputSchema.safeParse({ statuses: [] }).success).toBe(false);
  expect(taskListInputSchema.safeParse({ statuses: ['open'] }).success).toBe(false);
  expect(taskListInputSchema.safeParse({ status: 'open', statuses: ['claimed'] }).success).toBe(false);
  expect(taskListInputSchema.safeParse({ statuses: ['claimed', 'completed'] }).success).toBe(true);
  expect(
    taskListInputSchema.safeParse({ ownerStaffId: 'staff-1', roomId: 'room-1', overdue: true, sort: 'updated_desc' })
      .success,
  ).toBe(true);
  expect(
    taskListInputSchema.safeParse({ createdFrom: '2026-09-08T00:00:00Z', createdUntil: '2026-09-07T00:00:00Z' })
      .success,
  ).toBe(false);
});
