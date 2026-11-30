import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  guestListItemSchema,
  guestSchema,
  identitySchema,
  receptionCheckinGroupSchema,
  usableIdentities,
} from './guest.schema';
import {
  checkinGroupQueryOptions,
  checkinLinkQueryOptions,
  guestListQueryOptions,
  guestQueryOptions,
} from '../api/guest-query';

const identity = {
  id: 'i-1',
  guestId: null,
  checkinGroupId: 'cg-1',
  bookingId: null,
  reservationId: null,
  role: 'REPRESENTATIVE',
  ageGroup: 'ADULT',
  gender: 'female',
  birthYear: 1990,
  nationality: 'VN',
  purged: false,
  anonymised: false,
  purgeAfter: null,
  person: {
    fullName: 'Trần Bình',
    dateOfBirth: '1990-04-02',
    documentType: 'cccd',
    documentNumber: '001190000001',
    phone: '0900000000',
    email: null,
    address: '12 Lý Thường Kiệt, Hà Nội',
    relation: null,
  },
};
const group = {
  id: 'cg-1',
  code: 'AB12CD',
  checkInDate: '2026-09-25',
  checkOutDate: '2026-09-27',
  purpose: 'tourism',
  roomPreference: 'any',
  otaSource: 'direct',
  status: 'SUBMITTED',
  expiresAt: '2026-10-02T00:00:00Z',
  people: [identity],
};

// Shapes of guest/adapter/inbound/web/response/GuestResponses.kt.
const row = {
  id: 'guest/1',
  code: 'G-000123',
  fullName: 'Nguyễn Văn A',
  phone: '0901234567',
  email: null,
  nationality: 'VN',
  source: 'AGODA',
  tags: ['VIP'],
  isActive: true,
  erased: false,
  anonymised: false,
};

describe('overwritten identity', () => {
  const overwritten = {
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
    anonymised: true,
    purgeAfter: null,
    person: {
      fullName: 'Ẩn danh',
      dateOfBirth: null,
      documentType: 'cccd',
      documentNumber: '000000000000',
      phone: '0000000000',
      email: null,
      address: 'Ẩn danh',
      relation: null,
    },
  };

  it('reads the placeholders as stored, with no date of birth, and keeps the marker explicit', () => {
    expect(identitySchema.parse(overwritten)).toMatchObject({ anonymised: true, person: { dateOfBirth: null } });
    expect(identitySchema.safeParse({ ...overwritten, anonymised: undefined }).success).toBe(false);
  });
});

describe('guest directory', () => {
  it('carries the erased and overwritten markers the backend decides, never inferring them from the name', () => {
    expect(
      guestSchema.safeParse({
        ...row,
        note: null,
        createdAt: '2026-09-20T02:00:00Z',
        updatedAt: '2026-09-21T02:00:00Z',
      }).success,
    ).toBe(true);
    expect(guestListItemSchema.safeParse({ ...row, erased: undefined }).success).toBe(false);
    expect(guestListItemSchema.parse({ ...row, fullName: '', erased: true })).toMatchObject({
      erased: true,
      anonymised: false,
    });
  });

  it('parses the full profile and refuses a source outside the contract', () => {
    const profile = guestSchema.parse({
      ...row,
      note: null,
      createdAt: '2026-09-20T02:00:00Z',
      updatedAt: '2026-09-21T02:00:00Z',
    });
    expect(profile.tags).toEqual(['VIP']);
    expect(guestSchema.safeParse({ ...profile, source: 'TIKTOK' }).success).toBe(false);
  });

  it('lists one trimmed server page and reads a profile by encoded id', async () => {
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        urls.push(String(url));
        return Response.json(
          String(url).includes('/guests/')
            ? { ...row, note: 'Thích tầng cao', createdAt: '2026-09-20T02:00:00Z', updatedAt: '2026-09-20T02:00:00Z' }
            : { items: [row], page: 1, size: 20, hasNext: false },
        );
      },
    });
    const cache = new QueryClient();
    const page = await cache.fetchQuery(guestListQueryOptions(client, 's', 'hotel/1', { q: '  0901 ', page: 1 }));
    expect(page.items[0]?.fullName).toBe('Nguyễn Văn A');
    await cache.fetchQuery(guestListQueryOptions(client, 's', 'hotel/1', { q: '   ', page: 0 }));
    expect((await cache.fetchQuery(guestQueryOptions(client, 's', 'hotel/1', 'guest/1'))).note).toBe('Thích tầng cao');
    expect(urls).toEqual([
      'https://api.test/api/guest/accommodations/hotel%2F1/guests?q=0901&page=1&size=20',
      'https://api.test/api/guest/accommodations/hotel%2F1/guests?page=0&size=20',
      'https://api.test/api/guest/accommodations/hotel%2F1/guests/guest%2F1',
    ]);
    cache.clear();
  });
});

describe('guest reception reads', () => {
  it('parses a pre-declared group and keeps only usable people', () => {
    const value = receptionCheckinGroupSchema.parse({
      group: {
        ...group,
        people: [
          identity,
          { ...identity, id: 'purged', purged: true, person: null },
          { ...identity, id: 'assigned', reservationId: 'stay' },
          { ...identity, id: 'booked', bookingId: 'booking' },
        ],
      },
    });
    expect(usableIdentities(value, Date.parse('2026-09-28T00:00:00Z')).map((person) => person.id)).toEqual(['i-1']);
    expect(usableIdentities(value, Date.parse(group.expiresAt))).toEqual([]);
  });

  it('reads a group by its normalized code', async () => {
    const urls: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async (url) => {
        urls.push(String(url));
        return Response.json({ group });
      },
    });
    const queryClient = new QueryClient();
    await queryClient.fetchQuery(checkinGroupQueryOptions(client, 'scope', 'acc-1', ' ab12cd '));
    expect(urls).toEqual(['https://api.example/api/guest/accommodations/acc-1/checkin-groups/AB12CD']);
  });

  it('reads the pre-check-in link and refuses a non-web URL', async () => {
    const urls: string[] = [];
    let body: unknown = { url: 'https://guest.example/checkin?accommodation=acc%2F1' };
    const client = createHttpClient({
      baseUrl: 'https://api.example',
      fetcher: async (url) => {
        urls.push(String(url));
        return Response.json(body);
      },
    });
    const link = await new QueryClient().fetchQuery(checkinLinkQueryOptions(client, 'scope', 'acc/1'));
    expect(link.url).toBe('https://guest.example/checkin?accommodation=acc%2F1');
    expect(urls).toEqual(['https://api.example/api/guest/accommodations/acc%2F1/checkin-link']);
    body = { url: 'javascript:alert(1)' };
    await expect(new QueryClient().fetchQuery(checkinLinkQueryOptions(client, 'scope', 'acc/1'))).rejects.toBeDefined();
  });
});

it('reads how a group declared it pays from the reception lookup, none for one guest', () => {
  expect(receptionCheckinGroupSchema.parse({ group }).group.paymentMode).toBeUndefined();
  expect(receptionCheckinGroupSchema.parse({ group: { ...group, paymentMode: null } }).group.paymentMode).toBeNull();
  expect(receptionCheckinGroupSchema.parse({ group: { ...group, paymentMode: 'SEPARATE' } }).group.paymentMode).toBe(
    'SEPARATE',
  );
  expect(receptionCheckinGroupSchema.safeParse({ group: { ...group, paymentMode: 'MIXED' } }).success).toBe(false);
});

it('reads an omitted booking channel from reception as null without inventing a channel', () => {
  expect(receptionCheckinGroupSchema.parse({ group: { ...group, otaSource: null } }).group.otaSource).toBeNull();
});
