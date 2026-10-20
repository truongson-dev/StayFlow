import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { createHttpClient } from '@repo/shared/api';
import { accommodationSchema, propertyKeys, roomsQueryOptions, roomSchema, createPropertyApi } from '../index';

const room = {
  id: 'room',
  accommodationId: 'hotel',
  code: '101',
  name: null,
  roomTypeId: 'type',
  floorId: 'floor',
  roomStatusId: 'status',
  isActive: true,
  createdAt: '2026-09-08T01:00:00Z',
  updatedAt: '2026-09-08T01:00:00.123456Z',
};
describe('property reads', () => {
  it('reads the Owner contact an Agency list carries and leaves it out elsewhere', () => {
    const hotel = {
      id: 'hotel',
      ownerId: 'owner-1',
      agencyId: 'agency',
      name: 'Hotel',
      code: 'H',
      type: 'hotel',
      address: null,
      hotline: null,
      email: null,
      status: 'active',
      deletedAt: null,
      timeZone: 'Asia/Ho_Chi_Minh',
      pmsProfileId: 'StayFlow',
      createdAt: '2026-09-08T01:00:00Z',
      updatedAt: '2026-09-08T01:00:00Z',
    };
    const owner = { name: 'Mộc Lam', email: 'owner@example.test', phone: null, active: true };
    expect(accommodationSchema.parse({ ...hotel, owner }).owner).toEqual(owner);
    expect(accommodationSchema.parse({ ...hotel, owner: null }).owner).toBeNull();
    expect(accommodationSchema.safeParse({ ...hotel, owner: { name: 'Mộc Lam' } }).success).toBe(false);
    // Every accommodation runs one of two PMS modes (StayFlow by default); a vendor name, a mistyped mode or an empty value is no mode.
    for (const pmsProfileId of [null, '', 'KiotViet', 'stayflow', 'external'])
      expect(accommodationSchema.safeParse({ ...hotel, pmsProfileId }).success).toBe(false);
  });
  it('preserves backend IDs, null names and Instant precision without ceremonial mapping', () => {
    expect(roomSchema.parse(room)).toEqual(room);
    expect(roomSchema.safeParse({ ...room, isActive: undefined, active: true }).success).toBe(false);
  });
  it('normalizes list defaults and isolates session, scope, pagination and inactive filters', () => {
    expect(propertyKeys.rooms('s', 'a')).toEqual(
      propertyKeys.rooms('s', 'a', { page: 0, size: 20, active: true, includeInactive: false }),
    );
    expect(propertyKeys.rooms('s', 'a')).not.toEqual(propertyKeys.rooms('s2', 'a'));
    expect(propertyKeys.rooms('s', 'a')).not.toEqual(propertyKeys.rooms('s', 'b'));
    expect(propertyKeys.rooms('s', 'a')).not.toEqual(propertyKeys.rooms('s', 'a', { includeInactive: true }));
    expect(propertyKeys.rooms('s', 'a')).not.toEqual(propertyKeys.rooms('s', 'a', { page: 1 }));
  });
  it('encodes paths and forwards false filters and cancellation to HTTP', async () => {
    const controller = new AbortController();
    const seen: { url: string; signal: AbortSignal | null | undefined }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        seen.push({ url: String(url), signal: init?.signal });
        return Response.json({ items: [room], page: 1, size: 10, hasNext: true });
      },
    });
    const result = await createPropertyApi(client).listRooms(
      'a/b',
      { active: false, includeInactive: true, page: 1, size: 10 },
      controller.signal,
    );
    expect(result.ok && result.data.hasNext).toBe(true);
    expect(seen[0]?.url).toBe(
      'https://api.test/api/property/accommodations/a%2Fb/rooms?active=false&includeInactive=true&page=1&size=10',
    );
    expect(seen[0]?.signal).toBe(controller.signal);
  });
  it('loads floor, room type and status details through scoped read endpoints', async () => {
    const requests: string[] = [];
    const common = {
      id: 'r/x',
      accommodationId: 'a/b',
      code: 'code',
      name: 'name',
      isActive: true,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    };
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        requests.push(String(url));
        if (String(url).includes('/room-types/'))
          return Response.json({ ...common, standardAdult: 0, standardChildren: 0, maxAdult: 2, maxChildren: 1 });
        return Response.json({ ...common, sortOrder: 0, description: null });
      },
    });
    const api = createPropertyApi(client);
    expect((await api.getFloor('a/b', 'r/x')).ok).toBe(true);
    expect((await api.getRoomType('a/b', 'r/x')).ok).toBe(true);
    expect((await api.getRoomStatus('a/b', 'r/x')).ok).toBe(true);
    expect(requests).toEqual(
      ['floors', 'room-types', 'room-statuses'].map(
        (kind) => `https://api.test/api/property/accommodations/a%2Fb/${kind}/r%2Fx`,
      ),
    );
  });
  it('rejects backend denial instead of caching a successful failure payload', async () => {
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => Response.json({ code: 'FORBIDDEN', message: null }, { status: 403 }),
    });
    const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await expect(cache.fetchQuery(roomsQueryOptions(client, 's', 'hotel'))).rejects.toThrow();
    expect(cache.getQueryData(propertyKeys.rooms('s', 'hotel'))).toBeUndefined();
    cache.clear();
  });
});
