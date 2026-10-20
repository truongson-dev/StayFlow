import { afterEach, describe, expect, it, vi } from 'vitest';
import { focusManager, QueryClient, QueryObserver } from '@tanstack/react-query';
import { createHttpClient, createQueryClient } from '@repo/shared/api';
import {
  accessKeys,
  hasPermission,
  myAccessQueryOptions,
  retryFailedAccessRead,
  myAccessSchema,
  createAccessApi,
  staffAccessSchema,
  accessChangePageSchema,
  accessHistoryFilterSchema,
} from '../index';

const access = {
  type: 'OWNER',
  id: 'account',
  accommodationId: 'hotel',
  revision: null,
  roleCodes: ['OWNER'],
  permissionCodes: ['task.read'],
  delegatablePermissionCodes: [],
};

describe('access entity', () => {
  it('preserves backend permission codes and denies missing capabilities', () => {
    expect(myAccessSchema.parse(access).revision).toBeNull();
    expect(hasPermission(access, 'task.read')).toBe(true);
    expect(hasPermission(access, 'TASK.READ')).toBe(false);
    expect(hasPermission(null, 'task.read')).toBe(false);
  });
  it('rejects unsafe revisions and missing permission arrays', () => {
    expect(myAccessSchema.safeParse({ ...access, revision: Number.MAX_SAFE_INTEGER + 1 }).success).toBe(false);
    expect(myAccessSchema.safeParse({ ...access, permissionCodes: null }).success).toBe(false);
  });
  it('partitions cache by identity lifecycle and accommodation', () => {
    expect(accessKeys.mine('s1', 'a')).not.toEqual(accessKeys.mine('s2', 'a'));
    expect(accessKeys.mine('s1', 'a')).not.toEqual(accessKeys.mine('s1', 'b'));
  });
  it('encodes accommodation path and rejects failed queries rather than caching error results', async () => {
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input) => {
        urls.push(String(input));
        return Response.json({ code: 'FORBIDDEN' }, { status: 403 });
      },
    });
    const query = new QueryClient();
    await expect(query.fetchQuery(myAccessQueryOptions(client, 's1', 'a/b'))).rejects.toThrow();
    expect(urls).toEqual(['https://example.test/api/authorization/accommodations/a%2Fb/me']);
    expect(query.getQueryData(accessKeys.mine('s1', 'a/b'))).toBeUndefined();
    query.clear();
  });
});

describe('my access read', () => {
  afterEach(() => {
    vi.useRealTimers();
    focusManager.setFocused(undefined);
  });
  function reads(...answers: Array<{ status: number }>) {
    const requests: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input) => {
        requests.push(String(input));
        const answer = answers[Math.min(requests.length, answers.length) - 1]!;
        return Response.json(answer.status === 200 ? access : { code: 'UNAVAILABLE' }, { status: answer.status });
      },
    });
    return { client, requests };
  }

  it('takes the shared retry: one transient failure, never an explicit refusal', async () => {
    const transient = reads({ status: 503 }, { status: 200 });
    const query = createQueryClient();
    const options = (client: typeof transient.client) => ({
      ...myAccessQueryOptions(client, 's1', 'a'),
      retryDelay: 0,
    });
    await expect(query.fetchQuery(options(transient.client))).resolves.toMatchObject({ id: 'account' });
    expect(transient.requests).toHaveLength(2);
    query.clear();
    const outage = reads({ status: 503 });
    await expect(query.fetchQuery(options(outage.client))).rejects.toThrow();
    expect(outage.requests).toHaveLength(2);
    query.clear();
    const refusal = reads({ status: 403 });
    await expect(query.fetchQuery(options(refusal.client))).rejects.toThrow();
    expect(refusal.requests).toHaveLength(1);
    query.clear();
  });

  it('is read again when the window or app is focused, never on a timer', async () => {
    vi.useFakeTimers();
    const { client, requests } = reads({ status: 200 });
    const query = createQueryClient();
    // The provider mounts the client, which is what listens for the focus.
    query.mount();
    const observer = new QueryObserver(query, myAccessQueryOptions(client, 's1', 'a'));
    const stop = observer.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(requests).toHaveLength(1);
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(2);
    stop();
    query.unmount();
    query.clear();
  });

  it('keeps the last rights when a re-read fails, which is what the apps show instead of an error', async () => {
    vi.useFakeTimers();
    const { client, requests } = reads({ status: 200 }, { status: 503 });
    const query = createQueryClient();
    query.mount();
    const observer = new QueryObserver(query, { ...myAccessQueryOptions(client, 's1', 'a'), retryDelay: 0 });
    const stop = observer.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(requests).toHaveLength(3);
    const result = observer.getCurrentResult();
    expect(result.isError).toBe(true);
    expect(result.isSuccess).toBe(false);
    expect(result.data).toMatchObject({ id: 'account', permissionCodes: ['task.read'] });
    stop();
    query.unmount();
    query.clear();
  });
});

describe('authorization read contracts', () => {
  it('reads catalog arrays, scoped target and cursor history via exact controller routes', async () => {
    const requests: string[] = [];
    const target = {
      staffId: 'staff',
      accommodationId: 'hotel',
      revision: 2,
      roleCodes: [],
      permissionCodes: [],
      delegatablePermissionCodes: [],
    };
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      fetcher: async (input) => {
        const url = String(input);
        requests.push(url);
        return Response.json(
          url.includes('/changes') ? { items: [], nextCursor: 'next' } : url.includes('/staff/') ? target : [],
        );
      },
    });
    const api = createAccessApi(client);
    expect((await api.getPermissions()).ok).toBe(true);
    expect((await api.getRoleTemplates()).ok).toBe(true);
    expect((await api.getStaffAccess('a/b', 's/t')).ok).toBe(true);
    expect(await api.getChanges('a/b', { staffId: 's/t', cursor: 'opaque=', size: 20 })).toEqual({
      ok: true,
      data: { items: [], nextCursor: 'next' },
    });
    expect(requests).toEqual([
      'https://example.test/api/authorization/permissions',
      'https://example.test/api/authorization/role-templates',
      'https://example.test/api/authorization/accommodations/a%2Fb/staff/s%2Ft',
      'https://example.test/api/authorization/accommodations/a%2Fb/changes?staffId=s%2Ft&cursor=opaque%3D&size=20',
    ]);
  });
  it('keeps map-of-array change snapshots, nullable cursor and safe Long contract', () => {
    expect(
      accessChangePageSchema.safeParse({
        items: [
          {
            id: 'id',
            accommodationId: 'a',
            targetStaffId: 's',
            actorType: 'OWNER',
            actorId: 'o',
            action: 'GRANT_PERMISSIONS',
            beforeState: { roleCodes: [] },
            afterState: { permissionCodes: ['task.read'] },
            revision: 1,
            occurredAt: '2026-09-08T00:00:00Z',
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true);
    expect(
      staffAccessSchema.safeParse({
        staffId: 's',
        accommodationId: 'a',
        revision: null,
        roleCodes: [],
        permissionCodes: [],
        delegatablePermissionCodes: [],
      }).success,
    ).toBe(false);
    expect(accessHistoryFilterSchema.safeParse({ size: 101 }).success).toBe(false);
    expect(accessKeys.permissions('s1')).not.toEqual(accessKeys.permissions('s2'));
  });
});

it('tries a failed read of the rights again and stops once a read succeeded', () => {
  expect(retryFailedAccessRead({ state: { status: 'error' } })).toBe(30_000);
  expect(retryFailedAccessRead({ state: { status: 'success' } })).toBe(false);
  expect(retryFailedAccessRead({ state: { status: 'pending' } })).toBe(false);
});
