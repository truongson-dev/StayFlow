import { expect, it } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { guestIdentityQueryOptions, guestKeys, type Identity } from '@repo/entities/guest';
import { personDraftFromIdentity } from '@repo/entities/checkin-group';
import { correctGuestIdentityMutationOptions, correctionFieldErrors, eraseGuestIdentityMutationOptions } from './index';
import { identityDocumentRows } from './model/identity-document-rows';

const identity: Identity = {
  id: 'person',
  guestId: 'profile',
  checkinGroupId: null,
  bookingId: 'booking',
  reservationId: 'stay',
  role: 'MEMBER',
  ageGroup: 'ADULT',
  gender: 'male',
  nationality: 'VN',
  birthYear: 1990,
  purged: false,
  anonymised: false,
  purgeAfter: null,
  person: {
    fullName: 'Nguyễn Minh An',
    dateOfBirth: '1990-01-02',
    documentType: 'cccd',
    documentNumber: '050205003191',
    phone: '0901234567',
    email: 'synthetic@example.test',
    address: '12 Hoa Mai, Đà Nẵng',
    relation: 'Bạn',
    stayPurpose: 'leisure',
  },
};

it('uses the existing document rules and requires a bounded reason without rejecting a valid historical CCCD', () => {
  const draft = personDraftFromIdentity(identity)!;
  expect(correctionFieldErrors(draft, identity.role, '2026-10-31', 'Đối chiếu giấy tờ')).toEqual({});
  expect(correctionFieldErrors(draft, identity.role, '2026-10-31', ' ').reason).toBeDefined();
  expect(correctionFieldErrors(draft, identity.role, '2026-10-31', 'a'.repeat(200)).reason).toBeUndefined();
  expect(correctionFieldErrors(draft, identity.role, '2026-10-31', 'a'.repeat(201)).reason).toBeDefined();
  expect(
    correctionFieldErrors({ ...draft, documentNumber: 'bad' }, identity.role, '2026-10-31', 'Đối chiếu').documentNumber,
  ).toBeDefined();
});

it('sends exactly the eight correction fields and reason, and refreshes name projections without another identity read', async () => {
  let request: { path: string; body: unknown; cache?: RequestCache } | undefined;
  const client = createHttpClient({
    baseUrl: 'https://fixture.example.test',
    fetcher: async (input, init) => {
      request = { path: String(input), body: JSON.parse(String(init?.body)), cache: init?.cache };
      return new Response(JSON.stringify(identity), { status: 200 });
    },
  });
  const queryClient = new QueryClient();
  const keys = [
    guestKeys.detail('session', 'hotel', 'profile'),
    ['reservation', 'session', 'hotel', 'management', 'stay'],
    ['booking', 'session', 'hotel', 'detail', 'booking'],
  ];
  for (const key of keys) queryClient.setQueryData(key, {});
  const privateKey = guestKeys.identity('session', 'hotel', identity.id);
  queryClient.setQueryData(privateKey, identity);
  const observer = new MutationObserver(
    queryClient,
    correctGuestIdentityMutationOptions({ client, queryClient, sessionScope: 'session', accommodationId: 'hotel' }),
  );
  const draft = personDraftFromIdentity(identity)!;
  await observer.mutate({
    identityId: identity.id,
    draft: { ...draft, documentNumber: '040205003191' },
    reason: ' Đối chiếu ',
  });
  expect(request?.body).toEqual({
    person: {
      fullName: identity.person!.fullName,
      dateOfBirth: '1990-01-02',
      gender: 'male',
      nationality: 'VN',
      documentType: 'cccd',
      documentNumber: '040205003191',
      phone: '0901234567',
      address: identity.person!.address,
    },
    reason: 'Đối chiếu',
  });
  expect(request?.cache).toBe('no-store');
  for (const key of keys) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  expect(queryClient.getQueryState(privateKey)?.isInvalidated).toBe(false);
  queryClient.clear();
});

it('never retries or refetches an audited identity on focus/reconnect and retains no inactive cache', () => {
  const client = createHttpClient({ baseUrl: 'https://fixture.example.test' });
  const options = guestIdentityQueryOptions(client, 'session', 'hotel', 'person');
  expect(options).toMatchObject({
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    meta: { persist: false },
  });
  expect(options.queryKey).toEqual(['guest', 'session', 'hotel', 'identity', 'person']);
});

const erasureKeys = () => ({
  profile: guestKeys.detail('session', 'hotel', 'profile'),
  stay: ['reservation', 'session', 'hotel', 'management', 'stay'],
  booking: ['booking', 'session', 'hotel', 'detail', 'booking'],
  identity: guestKeys.identity('session', 'hotel', identity.id),
});

it('asks the server to erase one person, then refreshes every projection and the private identity read', async () => {
  let request: { path: string; method?: string; cache?: RequestCache; body: unknown } | undefined;
  const client = createHttpClient({
    baseUrl: 'https://fixture.example.test',
    fetcher: async (input, init) => {
      request = { path: String(input), method: init?.method, cache: init?.cache, body: init?.body };
      return new Response(null, { status: 204 });
    },
  });
  const queryClient = new QueryClient();
  const keys = erasureKeys();
  for (const key of Object.values(keys)) queryClient.setQueryData(key, {});
  const observer = new MutationObserver(
    queryClient,
    eraseGuestIdentityMutationOptions({ client, queryClient, sessionScope: 'session', accommodationId: 'hotel' }),
  );
  await observer.mutate({ identityId: 'person/1' });
  expect(request?.path).toBe(
    'https://fixture.example.test/api/guest/accommodations/hotel/identities/person%2F1/sensitive',
  );
  expect(request?.method).toBe('DELETE');
  expect(request?.cache).toBe('no-store');
  expect(request?.body).toBeUndefined();
  // The identity read changed too (placeholders or nothing left), so the dialog must show the server's truth.
  for (const key of Object.values(keys)) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
  queryClient.clear();
});

it('leaves every cache untouched and reports the failure when the server refuses the erasure', async () => {
  const client = createHttpClient({
    baseUrl: 'https://fixture.example.test',
    fetcher: async () => Response.json({ code: 'GUEST_FORBIDDEN' }, { status: 403 }),
  });
  const queryClient = new QueryClient();
  const keys = erasureKeys();
  for (const key of Object.values(keys)) queryClient.setQueryData(key, {});
  const observer = new MutationObserver(
    queryClient,
    eraseGuestIdentityMutationOptions({ client, queryClient, sessionScope: 'session', accommodationId: 'hotel' }),
  );
  await expect(observer.mutate({ identityId: identity.id })).rejects.toMatchObject({
    error: { status: 403, code: 'GUEST_FORBIDDEN' },
  });
  for (const key of Object.values(keys)) expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
  queryClient.clear();
});

it('shows an overwritten person without inventing a date of birth', () => {
  const overwritten = {
    ...identity,
    anonymised: true,
    person: { ...identity.person!, fullName: 'Ẩn danh', dateOfBirth: null, documentNumber: '000000000000' },
  };
  const rows = identityDocumentRows(overwritten, 'vi-VN');
  expect(rows.find((row) => row.label === 'Ngày sinh')?.value).toBeNull();
  expect(rows.find((row) => row.label === 'Họ tên')?.value).toBe('Ẩn danh');
  expect(identityDocumentRows({ ...overwritten, purged: true }, 'vi-VN')).toEqual([]);
});
