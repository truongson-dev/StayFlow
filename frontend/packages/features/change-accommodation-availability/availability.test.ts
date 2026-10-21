import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { propertyKeys } from '@repo/entities/property';
import { createChangeAccommodationAvailability } from './index';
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

describe('accommodation availability proof', () => {
  it('binds the challenged action, posts proof, and invokes accommodation gate without logging out owner', async () => {
    const cache = new QueryClient();
    const seen: { url: string; init?: RequestInit }[] = [];
    const callbacks: string[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        seen.push({ url: String(url), init });
        return Response.json(
          String(url).endsWith('/challenge') ? { challengeId: 'p' } : { ...accommodation, status: 'suspended' },
        );
      },
    });
    const workflow = createChangeAccommodationAvailability({
      client,
      queryClient: cache,
      sessionScope: 's',
      accommodationId: 'a/b',
      getScope: () => 's',
      onAvailabilityChanged: (value) => {
        callbacks.push(value.status);
      },
    });
    await workflow.requestSuspend();
    for (const code of ['0042', '12345', '1234567']) await expect(workflow.suspend(code)).rejects.toThrow();
    expect(workflow.hasProof()).toBe(true);
    await workflow.suspend('000042');
    expect(seen.map((r) => r.url)).toEqual([
      'https://api.test/api/property/accommodations/a%2Fb/suspend/challenge',
      'https://api.test/api/property/accommodations/a%2Fb/suspend',
    ]);
    expect(JSON.parse(String(seen[1]?.init?.body))).toEqual({ challengeId: 'p', code: '000042' });
    expect(callbacks).toEqual(['suspended']);
    await expect(workflow.suspend('000042')).rejects.toThrow();
    cache.clear();
  });
  it('requires a fresh challenge after backend conflict and rejects changed session before dispatch', async () => {
    let scope = 's';
    let calls = 0;
    const cache = new QueryClient();
    const detailKey = propertyKeys.accommodation('s', 'a');
    cache.setQueryData(detailKey, accommodation);
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url) => {
        calls++;
        return String(url).endsWith('/challenge')
          ? Response.json({ challengeId: 'p' })
          : Response.json({ code: 'CONFLICT', message: 'changed' }, { status: 409 });
      },
    });
    const workflow = createChangeAccommodationAvailability({
      client,
      queryClient: cache,
      sessionScope: 's',
      accommodationId: 'a',
      getScope: () => scope,
      onAvailabilityChanged: () => {
        throw new Error('must not run');
      },
    });
    await workflow.requestSuspend();
    await expect(workflow.suspend('000042')).rejects.toThrow('changed');
    expect(workflow.hasProof()).toBe(false);
    expect(cache.getQueryState(detailKey)?.isInvalidated).toBe(true);
    scope = 'new';
    await expect(workflow.requestSuspend()).rejects.toThrow();
    expect(calls).toBe(2);
    cache.clear();
  });
});

it('resumes directly without OTP and notifies the accommodation gate', async () => {
  const calls: RequestInit[] = [];
  let scope: string | null = 's';
  const statuses: string[] = [];
  const feature = createChangeAccommodationAvailability({
    client: createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        expect(String(url)).toContain('/resume');
        calls.push(init!);
        return Response.json(accommodation);
      },
    }),
    queryClient: new QueryClient(),
    sessionScope: 's',
    accommodationId: 'a/b',
    getScope: () => scope,
    onAvailabilityChanged: (result) => {
      statuses.push(result.status);
    },
  });
  await feature.resume();
  expect(calls).toHaveLength(1);
  expect(calls[0]?.body).toBeUndefined();
  expect(statuses).toEqual(['active']);
  scope = null;
  await expect(feature.resume()).rejects.toThrow();
  expect(calls).toHaveLength(1);
});
