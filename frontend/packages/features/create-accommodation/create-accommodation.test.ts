import { describe, expect, it } from 'vitest';
import { QueryClient, MutationObserver } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { propertyKeys } from '@repo/entities/property';
import { createAccommodationMutationOptions, createAccommodationInputSchema } from './index';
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
const input = {
  accommodation: { name: 'Hotel', code: 'hotel', type: 'hotel' },
  customer: { name: 'Owner', email: 'owner@example.test', password: 'initial-password-123' },
};

describe('create accommodation', () => {
  it('accepts an existing owner and rejects ambiguous customer selection', () => {
    const existing = { accommodation: input.accommodation, ownerId: 'owner' };
    expect(createAccommodationInputSchema.parse(existing)).toEqual(existing);
    expect(() => createAccommodationInputSchema.parse({ ...input, ownerId: 'owner' })).toThrow();
    expect(() => createAccommodationInputSchema.parse({ accommodation: input.accommodation })).toThrow();
  });
  it('posts the actual DTO without OTP and invalidates only current accommodation lists', async () => {
    const cache = new QueryClient();
    const key = propertyKeys.accommodations('s');
    const other = propertyKeys.accommodations('other');
    cache.setQueryData(key, []);
    cache.setQueryData(other, []);
    const requests: { url: string; init?: RequestInit }[] = [];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async (url, init) => {
        requests.push({ url: String(url), init });
        return Response.json(accommodation, { status: 201 });
      },
    });
    const observer = new MutationObserver(
      cache,
      createAccommodationMutationOptions({ client, queryClient: cache, sessionScope: 's', getScope: () => 's' }),
    );
    expect(await observer.mutate(input)).toEqual(accommodation);
    expect(requests[0]?.url).toBe('https://api.test/api/property/accommodations');
    expect(requests[0]?.init?.method).toBe('POST');
    expect(JSON.parse(String(requests[0]?.init?.body))).toEqual(input);
    expect(cache.getQueryState(key)?.isInvalidated).toBe(true);
    expect(cache.getQueryState(other)?.isInvalidated).toBe(false);
    cache.clear();
  });
  it('hands on whether the new Owner joined an email that already signed in', async () => {
    const cache = new QueryClient();
    const responses = [{ ...accommodation, usesExistingLogin: true }, accommodation];
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => Response.json(responses.shift(), { status: 201 }),
    });
    const observer = new MutationObserver(
      cache,
      createAccommodationMutationOptions({ client, queryClient: cache, sessionScope: 's', getScope: () => 's' }),
    );
    expect(await observer.mutate(input)).toMatchObject({ usesExistingLogin: true });
    // A server that predates the flag, or an existing owner, answers without it.
    expect(await observer.mutate(input)).not.toHaveProperty('usesExistingLogin');
    cache.clear();
  });
  it('rejects blank required fields and stale factories before HTTP', async () => {
    let calls = 0;
    let scope = 's';
    const cache = new QueryClient();
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      fetcher: async () => {
        calls++;
        return Response.json(accommodation);
      },
    });
    const observer = new MutationObserver(
      cache,
      createAccommodationMutationOptions({ client, queryClient: cache, sessionScope: 's', getScope: () => scope }),
    );
    await expect(
      observer.mutate({ ...input, accommodation: { ...input.accommodation, name: '  ' } }),
    ).rejects.toThrow();
    scope = 'other';
    await expect(observer.mutate(input)).rejects.toThrow('Session changed');
    expect(calls).toBe(0);
    cache.clear();
  });
});
