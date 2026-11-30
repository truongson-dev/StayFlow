import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { createCheckinGroupMutationOptions } from './declare-checkin-group';
import { emptyPersonDraft } from '@repo/entities/checkin-group';

const root = 'https://example.test/api/guest/public/accommodations/hotel-1/checkin-groups';
const person = {
  ...emptyPersonDraft(),
  fullName: 'Nguyễn An',
  dateOfBirth: '1990-05-12',
  documentNumber: '001190012345',
  address: '12 Lý Thường Kiệt, Hà Nội',
};

type Call = {
  url: string;
  method: string;
  body: unknown;
  token: string | null;
  authorization: string | null;
  key: string | null;
};
const recordingClient = (reply: (call: Call) => Response) => {
  const calls: Call[] = [];
  const client = createHttpClient({
    baseUrl: 'https://example.test',
    getHeaders: () => ({ 'x-group-token': 'token-1', authorization: 'Bearer stay' }),
    fetcher: async (input, init) => {
      const headers = new Headers(init?.headers);
      const call = {
        url: String(input),
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        token: headers.get('x-group-token'),
        authorization: headers.get('authorization'),
        key: headers.get('idempotency-key'),
      };
      calls.push(call);
      return reply(call);
    },
  });
  return { calls, client };
};

describe('declare check-in group', () => {
  it('creates a group publicly with the strict whitelisted body', async () => {
    const { calls, client } = recordingClient(() =>
      Response.json({ groupId: 'group-1', code: 'AB12CD', groupToken: 'secret' }, { status: 201 }),
    );
    const options = createCheckinGroupMutationOptions({ client, accommodationId: 'hotel-1' });
    const created = await options.mutationFn!(
      {
        checkInDate: '2026-09-28',
        checkOutDate: '2026-09-30',
        purpose: 'leisure',
        roomPreference: 'standard',
        otaSource: 'agoda',
        representative: person,
        members: [{ ...person, fullName: 'Trần Bình', documentNumber: '001190012346' }],
        extra: 'dropped',
      } as never,
      undefined as never,
    );
    expect(created.groupToken).toBe('secret');
    expect(calls[0]).toMatchObject({ url: root, method: 'POST', authorization: null });
    expect(Object.keys(calls[0]!.body as object).sort()).toEqual(
      ['checkInDate', 'checkOutDate', 'otaSource', 'purpose', 'members', 'representative', 'roomPreference'].sort(),
    );
    expect((calls[0]!.body as { members: { fullName: string }[] }).members[0]!.fullName).toBe('Trần Bình');
    expect(calls).toHaveLength(1);
    expect(options.gcTime).toBe(0);
  });
});

it('rejects dates that became stale after the hotel day or declaration window changed', async () => {
  const { isDeclarationStayValid } = await import('./declare-checkin-group');
  expect(isDeclarationStayValid({ start: '2026-09-29', end: '2026-10-01' }, '2026-09-30', '2026-10-10')).toBe(false);
  expect(isDeclarationStayValid({ start: '2026-10-11', end: '2026-10-12' }, '2026-09-30', '2026-10-10')).toBe(false);
  expect(isDeclarationStayValid({ start: '2026-09-30', end: '2026-09-30' }, '2026-09-30', '2026-10-10')).toBe(false);
  expect(isDeclarationStayValid({ start: '2026-09-30', end: '2026-10-01' }, '2026-09-30', '2026-10-10')).toBe(true);
});

it('sends how the group pays only with companions, and a new choice is a new submission', async () => {
  const { calls, client } = recordingClient(() =>
    Response.json({ groupId: 'group-1', code: 'AB12CD', groupToken: 'fixture' }, { status: 201 }),
  );
  let serial = 0;
  const options = createCheckinGroupMutationOptions({
    client,
    accommodationId: 'hotel-1',
    newRequestKey: () => String(++serial).padStart(64, '0'),
  });
  const trip = {
    checkInDate: '2026-10-08',
    checkOutDate: '2026-10-09',
    purpose: 'leisure' as const,
    otaSource: 'not_online' as const,
    representative: person,
  };
  const companion = { ...person, fullName: 'Trần Bình', documentNumber: '001190012346' };
  await options.mutationFn!({ ...trip, members: [companion], paymentMode: 'SEPARATE' }, undefined as never);
  await options.mutationFn!({ ...trip, members: [companion], paymentMode: 'SHARED_ALL' }, undefined as never);
  // The guest chose, then removed the last companion: the backend refuses the field for one person.
  await options.mutationFn!({ ...trip, paymentMode: 'SEPARATE' }, undefined as never);
  await options.mutationFn!(trip, undefined as never);
  expect((calls[0]!.body as { paymentMode?: string }).paymentMode).toBe('SEPARATE');
  expect(calls[1]!.key).not.toBe(calls[0]!.key);
  expect(calls[2]!.body).not.toHaveProperty('paymentMode');
  expect(calls[3]!.body).toEqual(calls[2]!.body);
});

it('reuses a submission key after a lost response and rotates it only when the declaration changes', async () => {
  let attempt = 0;
  const { calls, client } = recordingClient(() => {
    if (++attempt === 1) throw new TypeError('Network interrupted after POST');
    return Response.json({ groupId: 'group-1', code: 'AB12CD', groupToken: 'fixture' }, { status: 201 });
  });
  let serial = 0;
  const options = createCheckinGroupMutationOptions({
    client,
    accommodationId: 'hotel-1',
    newRequestKey: () => String(++serial).padStart(64, '0'),
  });
  const input = {
    checkInDate: '2026-10-08',
    checkOutDate: '2026-10-09',
    purpose: 'leisure' as const,
    otaSource: 'not_online' as const,
    representative: person,
  };
  await expect(options.mutationFn!(input, undefined as never)).rejects.toThrow();
  await options.mutationFn!(input, undefined as never);
  expect(calls[0]!.key).toBe(calls[1]!.key);
  await options.mutationFn!({ ...input, checkOutDate: '2026-10-10' }, undefined as never);
  expect(calls[2]!.key).not.toBe(calls[1]!.key);
  expect(options.retry).toBe(false);
});

it('requires other-purpose detail before POST and includes it in the replay identity', async () => {
  const { calls, client } = recordingClient(() =>
    Response.json({ groupId: 'group-1', code: 'AB12CD', groupToken: 'fixture' }, { status: 201 }),
  );
  let serial = 0;
  const options = createCheckinGroupMutationOptions({
    client,
    accommodationId: 'hotel-1',
    newRequestKey: () => String(++serial).padStart(64, '0'),
  });
  const input = {
    checkInDate: '2026-10-11',
    checkOutDate: '2026-10-12',
    purpose: 'other' as const,
    otaSource: 'not_online' as const,
    representative: person,
  };
  for (const detail of [undefined, '  ', 'a'.repeat(501)]) {
    await expect(options.mutationFn!({ ...input, purposeDetail: detail }, undefined as never)).rejects.toThrow();
  }
  expect(calls).toHaveLength(0);
  await options.mutationFn!({ ...input, purposeDetail: '  Tham gia sự kiện  ' }, undefined as never);
  await options.mutationFn!({ ...input, purposeDetail: 'Tham gia sự kiện' }, undefined as never);
  expect(calls[0]!.body).toMatchObject({ purpose: 'other', purposeDetail: 'Tham gia sự kiện' });
  expect(calls[0]!.key).toBe(calls[1]!.key);
  await options.mutationFn!({ ...input, purposeDetail: 'Lý do đã thay đổi' }, undefined as never);
  expect(calls[2]!.key).not.toBe(calls[1]!.key);
});

it('sends a skipped booking channel as null and keeps omitted/null retries on the same submission key', async () => {
  const { calls, client } = recordingClient(() =>
    Response.json({ groupId: 'group-1', code: 'AB12CD', groupToken: 'fixture' }, { status: 201 }),
  );
  let serial = 0;
  const options = createCheckinGroupMutationOptions({
    client,
    accommodationId: 'hotel-1',
    newRequestKey: () => String(++serial).padStart(64, '0'),
  });
  const input = {
    checkInDate: '2026-10-13',
    checkOutDate: '2026-10-14',
    purpose: 'leisure' as const,
    representative: person,
  };
  await options.mutationFn!({ ...input, otaSource: null }, undefined as never);
  await options.mutationFn!(input, undefined as never);
  expect(calls[0]!.body).toMatchObject({ otaSource: null });
  expect(calls[0]!.key).toBe(calls[1]!.key);
  expect(calls[0]!.body).not.toHaveProperty('preferredRoomTypeId');
  await options.mutationFn!({ ...input, otaSource: 'not_online' }, undefined as never);
  expect(calls[2]!.body).toMatchObject({ otaSource: 'not_online' });
  expect(calls[2]!.key).not.toBe(calls[1]!.key);
  for (const invalid of ['', 'skipped', 'unknown'])
    await expect(options.mutationFn!({ ...input, otaSource: invalid as never }, undefined as never)).rejects.toThrow();
  expect(calls).toHaveLength(3);
});
