import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { staffKeys } from '@repo/entities/staff';
import { accessKeys } from '@repo/entities/access';
import { createCreateStaffFeature } from './create-staff';
import { createStaffInputSchema } from './create-staff.schema';

const input = { email: 'staff@example.com', name: 'Staff', password: 'a secure password1', roleCode: 'manager' };
const staff = {
  id: 'staff',
  accommodationId: 'a',
  email: input.email,
  name: input.name,
  phone: null,
  active: true,
  createdAt: '2026-09-08T00:00:00Z',
  updatedAt: '2026-09-08T00:00:00Z',
};
function setup() {
  let scope: string | null = 's';
  const fetcher = vi.fn<typeof fetch>();
  const queryClient = new QueryClient();
  const feature = createCreateStaffFeature({
    client: createHttpClient({ baseUrl: 'https://api.example', fetcher }),
    queryClient,
    sessionScope: 's',
    accommodationId: 'a',
    getSessionScope: () => scope,
  });
  return {
    feature,
    fetcher,
    queryClient,
    scope: (next: string | null) => {
      scope = next;
    },
  };
}
describe('create staff', () => {
  it('rejects invalid lengths and blank names before HTTP', () => {
    expect(createStaffInputSchema.safeParse({ ...input, password: 'short' }).success).toBe(false);
    expect(createStaffInputSchema.safeParse({ ...input, name: ' ' }).success).toBe(false);
  });
  it('confirms frozen manager payload and invalidates staff lists/access history only', async () => {
    const { feature, fetcher, queryClient } = setup();
    fetcher
      .mockResolvedValueOnce(new Response('{"challengeId":"proof"}'))
      .mockResolvedValueOnce(new Response(JSON.stringify(staff), { status: 201 }));
    const draft = { ...input };
    await feature.requestChallenge(draft);
    draft.name = 'Edited';
    const lists = staffKeys.list('s', 'a');
    const history = accessKeys.history('s', 'a');
    const other = staffKeys.list('other', 'a');
    for (const key of [lists, history, other]) queryClient.setQueryData(key, []);
    await queryClient.getMutationCache().build(queryClient, feature.confirmMutationOptions).execute('000042');
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({
      ...input,
      challengeId: 'proof',
      code: '000042',
    });
    expect(queryClient.getQueryState(lists)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(history)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
    expect(feature.hasProof()).toBe(false);
    queryClient.clear();
  });
  it.each([401, 409, 422, 429])('does not reuse proof or retry after HTTP %i', async (status) => {
    const { feature, fetcher, queryClient } = setup();
    fetcher
      .mockResolvedValueOnce(new Response('{"challengeId":"proof"}'))
      .mockResolvedValueOnce(new Response('{"code":"ACTION_VERIFICATION_FAILED","message":"Rejected"}', { status }));
    await feature.requestChallenge(input);
    await expect(
      queryClient.getMutationCache().build(queryClient, feature.confirmMutationOptions).execute('000042'),
    ).rejects.toMatchObject({ error: { status } });
    expect(feature.hasProof()).toBe(false);
    await expect(
      queryClient.getMutationCache().build(queryClient, feature.confirmMutationOptions).execute('000042'),
    ).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
    queryClient.clear();
  });
  it('reset on edit and session replacement both prevent proof submission', async () => {
    const { feature, fetcher, queryClient, scope } = setup();
    fetcher.mockImplementation(async () => new Response('{"challengeId":"proof"}'));
    await feature.requestChallenge(input);
    expect(() => feature.requestChallenge({ ...input, name: ' ' })).toThrow();
    expect(feature.hasProof()).toBe(false);
    await expect(
      queryClient.getMutationCache().build(queryClient, feature.confirmMutationOptions).execute('000042'),
    ).rejects.toThrow();
    await feature.requestChallenge(input);
    scope('new');
    await expect(
      queryClient.getMutationCache().build(queryClient, feature.confirmMutationOptions).execute('000042'),
    ).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
    queryClient.clear();
  });
  it('hands on whether the email already signed in, on ordinary creation and on manager confirmation', async () => {
    const { feature, fetcher, queryClient } = setup();
    fetcher
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...staff, usesExistingLogin: true }), { status: 201 }))
      .mockResolvedValueOnce(new Response('{"challengeId":"proof"}'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...staff, usesExistingLogin: false }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(staff), { status: 201 }));
    const cache = queryClient.getMutationCache();
    const created = { ...input, roleCode: 'housekeeper' };
    expect(await cache.build(queryClient, feature.createMutationOptions).execute(created)).toMatchObject({
      usesExistingLogin: true,
    });
    await feature.requestChallenge(input);
    expect(await cache.build(queryClient, feature.confirmMutationOptions).execute('000042')).toMatchObject({
      usesExistingLogin: false,
    });
    // A server that predates the flag still creates the member.
    expect(await cache.build(queryClient, feature.createMutationOptions).execute(created)).not.toHaveProperty(
      'usesExistingLogin',
    );
    queryClient.clear();
  });
  it('ordinary staff creation has no OTP and manager cannot bypass challenge', async () => {
    const { feature, fetcher, queryClient } = setup();
    fetcher.mockResolvedValue(new Response(JSON.stringify(staff)));
    await expect(
      queryClient.getMutationCache().build(queryClient, feature.createMutationOptions).execute(input),
    ).rejects.toThrow('challenge');
    await queryClient
      .getMutationCache()
      .build(queryClient, feature.createMutationOptions)
      .execute({ ...input, roleCode: 'housekeeper' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).not.toHaveProperty('challengeId');
    queryClient.clear();
  });
});
