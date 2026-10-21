import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { createConfigureSystemFlagFeature, systemFlagInputSchema } from './configure';

const input = { enabled: false };
const entry = {
  key: 'task.sla.reminder_enabled',
  id: null,
  accommodationId: 'hotel',
  stored: false,
  source: 'DEFAULT',
  value: null,
  enabled: false,
  createdAt: null,
  updatedAt: null,
};
function setup(status = 200) {
  let scope: string | null = 's1';
  const requests: { url: string; method?: string; body: unknown }[] = [];
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const client = createHttpClient({
    baseUrl: 'https://test.invalid',
    fetcher: async (url, init) => {
      requests.push({ url: String(url), method: init?.method, body: JSON.parse(String(init?.body)) as unknown });
      return status === 200 ? Response.json(entry) : Response.json({ code: 'REJECTED' }, { status });
    },
  });
  const feature = createConfigureSystemFlagFeature({
    client,
    queryClient,
    accommodationId: 'hotel',
    sessionScope: 's1',
    getSessionScope: () => scope,
  });
  return {
    feature,
    queryClient,
    requests,
    invalidate,
    changeScope: () => {
      scope = null;
    },
  };
}
describe('system-flag direct writes', () => {
  it('creates with key and refreshes the affected list and detail', async () => {
    const { feature, queryClient, requests, invalidate } = setup();
    await queryClient.getMutationCache().build(queryClient, feature.createMutationOptions).execute(input);
    expect(requests).toEqual([
      {
        url: 'https://test.invalid/api/configuration/accommodations/hotel/system-flags',
        method: 'POST',
        body: { ...input, key: 'task.sla.reminder_enabled' },
      },
    ]);
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
      ['configuration', 's1', 'hotel', 'system-flags', 'list'],
      ['configuration', 's1', 'hotel', 'system-flags', 'detail', 'task.sla.reminder_enabled'],
    ]);
  });
  it('updates without proof or create-only key', async () => {
    const { feature, queryClient, requests } = setup();
    await queryClient.getMutationCache().build(queryClient, feature.updateMutationOptions).execute(input);
    expect(requests).toEqual([
      {
        url: 'https://test.invalid/api/configuration/accommodations/hotel/system-flags/task.sla.reminder_enabled',
        method: 'PUT',
        body: input,
      },
    ]);
  });
  it('resets to default with one DELETE and no OTP fields', async () => {
    const { feature, queryClient, requests } = setup();
    const result = await queryClient
      .getMutationCache()
      .build(queryClient, feature.deleteMutationOptions)
      .execute(undefined);
    expect(result.source).toBe('DEFAULT');
    expect(requests).toEqual([
      {
        url: 'https://test.invalid/api/configuration/accommodations/hotel/system-flags/task.sla.reminder_enabled',
        method: 'DELETE',
        body: {},
      },
    ]);
  });
  it('blocks a stale session before transport', async () => {
    const { feature, queryClient, requests, changeScope } = setup();
    changeScope();
    await expect(
      queryClient.getMutationCache().build(queryClient, feature.updateMutationOptions).execute(input),
    ).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });
  it.each([401, 403, 409, 422, 429])('HTTP %s never retries or invalidates', async (status) => {
    const { feature, queryClient, requests, invalidate } = setup(status);
    await expect(
      queryClient.getMutationCache().build(queryClient, feature.updateMutationOptions).execute(input),
    ).rejects.toMatchObject({ error: { status } });
    expect(requests).toHaveLength(1);
    expect(invalidate).not.toHaveBeenCalled();
  });
  it('requires boolean and rejects unknown fields', () => {
    expect(systemFlagInputSchema.safeParse({ enabled: 'false' }).success).toBe(false);
    expect(systemFlagInputSchema.safeParse({ enabled: false, value: {} }).success).toBe(false);
  });
});
