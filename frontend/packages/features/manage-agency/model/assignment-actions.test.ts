import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { agencyKeys } from '@repo/entities/agency';
import { propertyKeys } from '@repo/entities/property';
import { agencyAssignmentMutationOptions } from './assignment-actions';

const input = {
  kind: 'ACCOMMODATION' as const,
  targetId: 'hotel',
  responsibility: 'CUSTOMER_CARE' as const,
  membershipId: 'member',
  expectedAssignmentId: 'previous',
};
function setup(fetcher: typeof fetch, getScope = () => 's') {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const mutation = agencyAssignmentMutationOptions({
    client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
    queryClient,
    sessionScope: 's',
    getScope,
  });
  return { queryClient, invalidate, mutation };
}
describe('Client responsibility assignment', () => {
  it('sends the previous assignment revision and refreshes only this actor scope', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([]));
    const { queryClient, mutation } = setup(fetcher);
    const own = [...agencyKeys.all('s'), 'workspace'];
    const foreign = [...agencyKeys.all('other'), 'workspace'];
    const hotel = propertyKeys.accommodation('s', 'hotel');
    [own, foreign, hotel].forEach((key) => queryClient.setQueryData(key, {}));
    await mutation.mutationFn!(input, {} as never);
    const [url, request] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe('https://example.test/api/agency/workspace/assignments');
    expect(request?.method).toBe('PUT');
    expect(JSON.parse(String(request?.body))).toEqual(input);
    expect(queryClient.getQueryState(own)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(hotel)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(foreign)?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it('clears a responsibility explicitly without silently replacing a conflicting assignment', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ code: 'AGENCY_ASSIGNMENT_CHANGED' }, { status: 409 }));
    const { mutation, invalidate } = setup(fetcher);
    await expect(mutation.mutationFn!({ ...input, membershipId: null }, {} as never)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(mutation.retry).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body)).membershipId).toBeNull();
  });
  it('rejects stale sessions before writing and after a session switch in flight', async () => {
    let scope = 'other';
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => {
      scope = 'other';
      return Response.json([]);
    });
    const { mutation, invalidate } = setup(fetcher, () => scope);
    await expect(mutation.mutationFn!(input, {} as never)).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
    scope = 's';
    await expect(mutation.mutationFn!(input, {} as never)).rejects.toThrow('Session changed');
    expect(fetcher).toHaveBeenCalledOnce();
    expect(invalidate).not.toHaveBeenCalled();
  });
});
