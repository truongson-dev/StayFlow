import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { propertyKeys } from '@repo/entities/property';
import { staffKeys } from '@repo/entities/staff';
import { createConfigureRoom, roomInputSchema } from '../index';

const input = { code: '101', name: null, roomTypeId: 'type', floorId: 'floor', roomStatusId: 'status' };
const response = {
  ...input,
  id: 'resource/1',
  accommodationId: 'hotel/1',
  isActive: true,
  createdAt: '2026-09-08T00:00:00Z',
  updatedAt: '2026-09-08T00:00:00Z',
};
function setup(fetcher?: typeof fetch) {
  let scope: string | null = 'session';
  const seen: { url: string; init?: RequestInit }[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher:
      fetcher ??
      (async (url, init) => {
        seen.push({ url: String(url), init });
        return Response.json(
          String(url).endsWith('/challenge')
            ? { challengeId: 'proof' }
            : { ...response, isActive: init?.method !== 'DELETE' },
        );
      }),
  });
  const queryClient = new QueryClient();
  const flow = createConfigureRoom({
    client,
    queryClient,
    accommodationId: 'hotel/1',
    sessionScope: 'session',
    getScope: () => scope,
  });
  return {
    flow,
    seen,
    queryClient,
    changeSession: () => {
      scope = 'next-session';
    },
  };
}

describe('configure room', () => {
  it('sends full create/PUT DTOs and encoded routes without inventing active fields', async () => {
    const { flow, seen } = setup();
    await flow.create(input);
    await flow.update({ id: 'resource/1', input });
    expect(seen.map((request) => [request.url, request.init?.method])).toEqual([
      ['https://api.test/api/property/accommodations/hotel%2F1/rooms', 'POST'],
      ['https://api.test/api/property/accommodations/hotel%2F1/rooms/resource%2F1', 'PUT'],
    ]);
    expect(JSON.parse(String(seen[1]?.init?.body))).toEqual(input);
    expect(roomInputSchema.safeParse({ ...input, code: ' ' }).success).toBe(false);
  });
  it('deletes the selected resource with one bodyless request', async () => {
    const { flow, seen } = setup();
    const deleted = await flow.delete('resource/1');
    expect(deleted.isActive).toBe(false);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toContain('/resource%2F1');
    expect(seen[0]?.init?.method).toBe('DELETE');
    expect(seen[0]?.init?.body).toBeUndefined();
  });
  it('invalidates captured catalog and activity only', async () => {
    const { flow, queryClient } = setup();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await flow.delete('resource/1');
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
      propertyKeys.roomLists('session', 'hotel/1'),
      propertyKeys.room('session', 'hotel/1', 'resource/1'),
      staffKeys.activities('session', 'hotel/1'),
    ]);
  });
  it('conflict refreshes the resource without replaying deletion', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ code: 'PROPERTY_CONFLICT' }, { status: 409 }));
    const { flow, queryClient } = setup(fetcher);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await expect(flow.delete('resource/1')).rejects.toMatchObject({ error: { status: 409 } });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: propertyKeys.room('session', 'hotel/1', 'resource/1') });
  });
  it('blocks retained commands after scope change', async () => {
    const { flow, changeSession, seen } = setup();
    changeSession();
    await expect(flow.delete('resource/1')).rejects.toThrow();
    await expect(flow.create(input)).rejects.toThrow();
    expect(seen).toHaveLength(0);
  });
  it('late create result after scope change never invalidates caches', async () => {
    let finish: ((value: Response) => void) | undefined;
    const { flow, changeSession, queryClient } = setup(
      async () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    );
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const pending = flow.create(input);
    await vi.waitFor(() => expect(finish).toBeDefined());
    changeSession();
    finish?.(Response.json(response));
    await expect(pending).rejects.toThrow();
    expect(invalidate).not.toHaveBeenCalled();
  });
  it('reactivates without an OTP challenge', async () => {
    const { flow, seen } = setup();
    await flow.activate('resource/1');
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toContain('/resource%2F1/activate');
    expect(seen[0]?.init?.method).toBe('POST');
    expect(seen[0]?.init?.body).toBeUndefined();
  });
});
