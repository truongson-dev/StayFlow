import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  EXTERNAL_PMS_PROFILE_ID,
  NATIVE_PMS_PROFILE_ID,
  propertyKeys,
  type PmsProfileId,
} from '@repo/entities/property';
import { createSelectPmsProfile } from './index';

const accommodation = {
  id: 'a/b',
  ownerId: 'owner',
  name: 'Hotel',
  code: 'hotel',
  type: 'hotel',
  address: null,
  hotline: null,
  email: null,
  status: 'active',
  deletedAt: null,
  timeZone: 'Asia/Ho_Chi_Minh',
  pmsProfileId: 'StayFlow',
  createdAt: '2026-09-08T00:00:00Z',
  updatedAt: '2026-09-08T00:00:00Z',
};

describe('select PMS directly', () => {
  it.each<PmsProfileId>([NATIVE_PMS_PROFILE_ID, EXTERNAL_PMS_PROFILE_ID])(
    'selects %s without OTP and refreshes related views',
    async (profileId) => {
      const cache = new QueryClient();
      const detailKey = propertyKeys.accommodation('s', 'a/b');
      cache.setQueryData(detailKey, accommodation);
      const calls: RequestInit[] = [];
      let scope: string | null = 's';
      const feature = createSelectPmsProfile({
        client: createHttpClient({
          baseUrl: 'https://api.test',
          fetcher: async (url, init) => {
            expect(String(url)).toBe('https://api.test/api/property/accommodations/a%2Fb/pms-profile');
            calls.push(init!);
            return Response.json({ ...accommodation, pmsProfileId: profileId });
          },
        }),
        queryClient: cache,
        sessionScope: 's',
        accommodationId: 'a/b',
        getScope: () => scope,
      });
      await feature.select(profileId);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.method).toBe('PUT');
      expect(JSON.parse(String(calls[0]?.body))).toEqual({ profileId });
      expect(cache.getQueryState(detailKey)?.isInvalidated).toBe(true);
      scope = null;
      await expect(feature.select(profileId)).rejects.toThrow();
      expect(calls).toHaveLength(1);
    },
  );
  it('conflict invalidates accommodation without replaying selection', async () => {
    const cache = new QueryClient();
    const key = propertyKeys.accommodation('s', 'a');
    cache.setQueryData(key, accommodation);
    let calls = 0;
    const feature = createSelectPmsProfile({
      client: createHttpClient({
        baseUrl: 'https://api.test',
        fetcher: async () => {
          calls++;
          return Response.json({ code: 'PROPERTY_CONFLICT' }, { status: 409 });
        },
      }),
      queryClient: cache,
      sessionScope: 's',
      accommodationId: 'a',
      getScope: () => 's',
    });
    await expect(feature.select(EXTERNAL_PMS_PROFILE_ID)).rejects.toMatchObject({ error: { status: 409 } });
    expect(calls).toBe(1);
    expect(cache.getQueryState(key)?.isInvalidated).toBe(true);
  });
  describe('holds read', () => {
    const holds = {
      inHouse: [],
      awaitingBookings: [{ bookingId: 'b1', bookingCode: 'BK-1' }],
      deposits: [],
      balances: [],
      openCashShift: null,
      debts: [],
    };
    const make = (fetcher: (url: URL | RequestInfo, init?: RequestInit) => Promise<Response>, scope = 's') =>
      createSelectPmsProfile({
        client: createHttpClient({ baseUrl: 'https://api.test', fetcher }),
        queryClient: new QueryClient(),
        sessionScope: 's',
        accommodationId: 'a/b',
        getScope: () => scope,
      });
    it('reads the live items of this hotel and never caches them', async () => {
      const urls: string[] = [];
      const feature = make(async (url, init) => {
        urls.push(`${init?.method ?? 'GET'} ${String(url)}`);
        return Response.json(holds);
      });
      expect(await feature.readHolds()).toEqual(holds);
      await feature.readHolds();
      expect(urls).toEqual([
        'GET https://api.test/api/property/accommodations/a%2Fb/pms-profile/holds',
        'GET https://api.test/api/property/accommodations/a%2Fb/pms-profile/holds',
      ]);
    });
    it('throws a failed read instead of reading it as nothing left', async () => {
      const feature = make(async () => Response.json({ code: 'PROPERTY_FORBIDDEN' }, { status: 403 }));
      await expect(feature.readHolds()).rejects.toMatchObject({ error: { status: 403 } });
    });
    it('does not read for a session that has ended', async () => {
      let calls = 0;
      const feature = make(async () => {
        calls++;
        return Response.json(holds);
      }, 'other');
      await expect(feature.readHolds()).rejects.toThrow();
      expect(calls).toBe(0);
    });
  });
});
