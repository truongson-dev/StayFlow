import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  staffRosterCollectionQueryOptions,
  staffRosterPageSchema,
  createStaffApi,
  staffKeys,
  staffSchema,
  onDutyStaffQueryOptions,
  onDutyStaffPageSchema,
  onDutyStaffCollectionQueryOptions,
} from '../index';

describe('staff reads', () => {
  it('retains deliberate active flag and nullable phone', () => {
    const staff = {
      id: 's',
      accommodationId: 'a',
      email: 'staff@example.test',
      name: 'Staff',
      phone: null,
      active: false,
      createdAt: '2026-09-08T00:00:00Z',
      updatedAt: '2026-09-08T00:00:00Z',
    };
    expect(staffSchema.parse(staff)).toEqual(staff);
    expect(staffSchema.safeParse({ ...staff, active: undefined }).success).toBe(false);
  });
  it('preserves opaque cursor and distinguishes own-activity default from explicit staff filter', async () => {
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        urls.push(String(url));
        return Response.json({ items: [], nextCursor: 'opaque+/=' });
      },
    });
    const result = await createStaffApi(client).listActivities('a/b', { cursor: 'opaque+/=', size: 10 });
    expect(result.ok && result.data.nextCursor).toBe('opaque+/=');
    expect(urls[0]).toBe('https://api.test/api/staff/accommodations/a%2Fb/activities?cursor=opaque%2B%2F%3D&size=10');
    expect(staffKeys.activitiesPage('s', 'a')).not.toEqual(staffKeys.activitiesPage('s', 'a', { staffId: 'other' }));
    expect(staffKeys.activitiesPage('s', 'a').slice(0, 4)).toEqual(staffKeys.activities('s', 'a'));
    expect(staffKeys.activities('s', 'a')).not.toEqual(staffKeys.activities('s2', 'a'));
  });
});

describe('on-duty staff directory', () => {
  it('sends the role and page to BE, keeps server pagination and propagates cancellation', async () => {
    const abort = new AbortController();
    let requested = '';
    let signal: AbortSignal | null | undefined;
    const body = { items: [{ id: 's', name: 'Staff', roleCodes: ['housekeeper'] }], page: 2, size: 5, hasNext: true };
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, options) => {
        requested = String(url);
        signal = options?.signal;
        return Response.json(body);
      },
    });
    const result = await createStaffApi(client).listOnDutyStaff(
      'a/b',
      { roleCode: 'housekeeper', page: 2, size: 5 },
      abort.signal,
    );
    expect(result.ok && result.data).toEqual(body);
    expect(requested).toBe(
      'https://api.test/api/staff/accommodations/a%2Fb/staff/on-duty?roleCode=housekeeper&page=2&size=5',
    );
    expect(signal).toBe(abort.signal);
    expect(staffKeys.onDuty('session', 'a')).not.toEqual(staffKeys.list('session', 'a'));
    expect(staffKeys.onDuty('session', 'a')).not.toEqual(staffKeys.onDuty('session', 'a', { roleCode: 'housekeeper' }));
    expect(staffKeys.onDuty('session', 'a')).not.toEqual(staffKeys.onDuty('another', 'a'));
    expect(staffKeys.onDuty('session', 'a').slice(0, 4)).toEqual(staffKeys.lists('session', 'a'));
  });
  it('accepts supervisors but rejects owners and missing operational roles', () => {
    expect(
      onDutyStaffPageSchema.safeParse({
        items: [{ id: 'm', name: 'Manager', roleCodes: ['manager'] }],
        page: 0,
        size: 5,
        hasNext: false,
      }).success,
    ).toBe(true);
    for (const roleCodes of [['owner'], []])
      expect(
        onDutyStaffPageSchema.safeParse({
          items: [{ id: 's', name: 'Staff', roleCodes }],
          page: 0,
          size: 5,
          hasNext: false,
        }).success,
      ).toBe(false);
  });
  it('surfaces denied reads instead of caching an empty successful roster', async () => {
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => Response.json({ code: 'STAFF_ACCESS_DENIED', message: 'Denied' }, { status: 403 }),
    });
    const query = onDutyStaffQueryOptions(client, 'session', 'a');
    await expect(new QueryClient().fetchQuery({ ...query, retry: false })).rejects.toMatchObject({
      error: { kind: 'http', status: 403 },
    });
  });
});

it('loads every on-duty page before UI status filtering, retaining role scope and deduplicating moving rows', async () => {
  const calls: string[] = [];
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url) => {
      calls.push(String(url));
      const page = Number(new URL(String(url)).searchParams.get('page'));
      return Response.json({
        items: (page ? ['s1', 's2'] : ['s1']).map((id) => ({ id, name: id, roleCodes: ['housekeeper'] })),
        page,
        size: 100,
        hasNext: page === 0,
      });
    },
  });
  const query = onDutyStaffCollectionQueryOptions({ client, sessionScope: 's', accommodationId: 'a' }, 'housekeeper');
  expect((await new QueryClient().fetchQuery(query)).map((p) => p.id)).toEqual(['s1', 's2']);
  expect(calls).toHaveLength(2);
  expect(calls.every((url) => url.includes('roleCode=housekeeper'))).toBe(true);
  expect(calls[1]).toContain('page=1');
  expect(query.queryKey).not.toEqual(
    onDutyStaffCollectionQueryOptions({ client, sessionScope: 's', accommodationId: 'a' }, 'receptionist').queryKey,
  );
});

it('reads all roster pages and keeps on-duty first even when rows move during pagination', async () => {
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url) => {
      const page = Number(new URL(String(url)).searchParams.get('page'));
      return Response.json({
        items: [
          {
            id: page ? 'online' : 'offline',
            name: page ? 'Zed' : 'Anh',
            onDuty: Boolean(page),
            roleCodes: ['housekeeper'],
          },
        ],
        page,
        size: 100,
        hasNext: page === 0,
      });
    },
  });
  const query = staffRosterCollectionQueryOptions({ client, sessionScope: 's', accommodationId: 'a' });
  expect((await new QueryClient().fetchQuery(query)).map((p) => p.id)).toEqual(['online', 'offline']);
  expect(query.queryKey).not.toEqual(
    staffRosterCollectionQueryOptions({ client, sessionScope: 'other', accommodationId: 'a' }).queryKey,
  );
  expect(
    staffRosterPageSchema.safeParse({
      items: [{ id: 's', name: 'S', roleCodes: ['housekeeper'] }],
      page: 0,
      size: 1,
      hasNext: false,
    }).success,
  ).toBe(false);
});
it('sends roster name role and duty filters with cancellation', async () => {
  const abort = new AbortController();
  let requested = '';
  let signal: AbortSignal | null | undefined;
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    fetcher: async (url, options) => {
      requested = String(url);
      signal = options?.signal;
      return Response.json({ items: [], page: 0, size: 20, hasNext: false });
    },
  });
  await createStaffApi(client).listRoster('a/b', { name: 'Anh', roleCode: 'housekeeper', onDuty: false }, abort.signal);
  expect(requested).toBe(
    'https://api.test/api/staff/accommodations/a%2Fb/staff/roster?name=Anh&roleCode=housekeeper&onDuty=false',
  );
  expect(signal).toBe(abort.signal);
});
