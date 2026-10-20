import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import {
  currentStayPurposes,
  stayPurposeSchema,
  checkinGroupKeys,
  checkinGroupQrPayload,
  checkinGroupSchema,
  createdCheckinGroupSchema,
  ownCheckinGroupQueryOptions,
} from '../index';

const representative = {
  id: 'identity-1',
  checkinGroupId: 'group-1',
  role: 'REPRESENTATIVE',
  ageGroup: 'ADULT',
  gender: 'female',
  birthYear: 1990,
  nationality: 'VN',
  purged: false,
  purgeAfter: null,
  person: {
    fullName: 'Nguyễn Thị An',
    dateOfBirth: '1990-05-12',
    documentType: 'cccd',
    documentNumber: '001190012345',
    phone: '0901234567',
    email: null,
    address: '12 Lý Thường Kiệt, Hà Nội',
    relation: null,
  },
};
const group = {
  id: 'group-1',
  code: 'AB12CD',
  checkInDate: '2026-09-28',
  checkOutDate: '2026-09-30',
  purpose: 'leisure',
  roomPreference: 'family',
  otaSource: 'not_online',
  status: 'SUBMITTED',
  expiresAt: '2026-10-01T17:00:00Z',
  people: [
    representative,
    { ...representative, id: 'identity-2', role: 'MEMBER', ageGroup: 'CHILD', person: null, purged: true },
  ],
};

describe('check-in group reads', () => {
  it('parses the backend group, the one-time token, and refuses unknown enums', () => {
    expect(checkinGroupSchema.parse(group)).toEqual(group);
    expect(checkinGroupSchema.safeParse({ ...group, status: 'CLOSED' }).success).toBe(false);
    expect(checkinGroupSchema.safeParse({ ...group, purpose: 'holiday' }).success).toBe(false);
    expect(checkinGroupSchema.safeParse({ ...group, code: 'ab12cd' }).success).toBe(false);
    expect(
      createdCheckinGroupSchema.safeParse({ groupId: 'g', code: 'AB12CD', groupToken: 'x'.repeat(129) }).success,
    ).toBe(false);
  });

  it('reads an explicitly skipped channel as null without inventing a source enum', () => {
    expect(checkinGroupSchema.parse({ ...group, otaSource: null }).otaSource).toBeNull();
    expect(checkinGroupSchema.safeParse({ ...group, otaSource: 'skipped' }).success).toBe(false);
  });

  it('rejects remote draft status', () => {
    expect(checkinGroupSchema.safeParse({ ...group, status: 'OPEN' }).success).toBe(false);
  });

  it('puts only the accommodation and code into the reception QR', () => {
    expect(JSON.parse(checkinGroupQrPayload('hotel-1', 'AB12CD'))).toEqual({
      accommodationId: 'hotel-1',
      code: 'AB12CD',
    });
    expect(() => checkinGroupQrPayload('hotel-1', 'bad')).toThrow();
  });

  it('reads the own group per token scope without any authorization header', async () => {
    const calls: { url: string; authorization: string | null }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://example.test',
      getHeaders: () => ({ authorization: 'Bearer stale' }),
      fetcher: async (input, init) => {
        calls.push({ url: String(input), authorization: new Headers(init?.headers).get('authorization') });
        return Response.json(String(input).endsWith('/incoming') ? [] : group);
      },
    });
    const cache = new QueryClient();
    const dependencies = { client, scope: 'token-1', accommodationId: 'hotel/a' };
    expect(await cache.fetchQuery(ownCheckinGroupQueryOptions(dependencies))).toEqual(group);
    expect(calls).toEqual([
      { url: 'https://example.test/api/guest/public/accommodations/hotel%2Fa/checkin-groups/me', authorization: null },
    ]);
    expect(cache.getQueryData(checkinGroupKeys.own('token-2', 'hotel/a'))).toBeUndefined();
    cache.clear();
  });
});

it('supports twenty current stay purposes while preserving legacy declarations', () => {
  expect(currentStayPurposes).toHaveLength(20);
  expect(new Set(currentStayPurposes).size).toBe(20);
  for (const purpose of currentStayPurposes) expect(stayPurposeSchema.parse(purpose)).toBe(purpose);
  expect(stayPurposeSchema.parse('family_event')).toBe('family_event');
  expect(stayPurposeSchema.parse('tour_group')).toBe('tour_group');
  expect(stayPurposeSchema.safeParse('invented-purpose').success).toBe(false);
});
