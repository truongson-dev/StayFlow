import { describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import {
  agencyMembershipMutationOptions,
  createAgencyMemberMutationOptions,
  manageAgencyMemberAccountMutationOptions,
} from './membership-actions';

function setup(fetcher: typeof fetch, getScope = () => 'session') {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  return {
    invalidate,
    mutation: agencyMembershipMutationOptions({
      client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
      queryClient,
      sessionScope: 'session',
      getScope,
    }),
  };
}
const change = { id: 'member-one', action: 'CONSULTANT' as const, expectedRole: 'CUSTOMER_CARE' as const };

describe('Agency role changes', () => {
  it('changes role without sending a permission replacement or applying a template', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const { mutation, invalidate } = setup(fetcher);
    await mutation.mutationFn!(change, {} as never);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, request] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe('https://example.test/api/agency/workspace/members/member-one/role');
    expect(JSON.parse(String(request?.body))).toEqual({ role: 'CONSULTANT', expectedRole: 'CUSTOMER_CARE' });
    expect(invalidate).toHaveBeenCalledTimes(2);
  });
  it('keeps stale edits as conflicts instead of retrying and overwriting', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ code: 'AGENCY_MEMBERSHIP_CHANGED' }), { status: 409 }));
    const { mutation, invalidate } = setup(fetcher);
    await expect(mutation.mutationFn!(change, {} as never)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(mutation.retry).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
  });
  it('refuses a stale session before any request', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const { mutation } = setup(fetcher, () => 'another-session');
    await expect(mutation.mutationFn!(change, {} as never)).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('does not invalidate another session when the actor changes during a request', async () => {
    let session = 'session';
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => {
      session = 'another-session';
      return new Response(null, { status: 204 });
    });
    const { mutation, invalidate } = setup(fetcher, () => session);
    await expect(mutation.mutationFn!(change, {} as never)).rejects.toThrow('Session changed');
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe('Direct Agency account creation', () => {
  const input = {
    name: 'New member',
    email: 'new@example.test',
    password: 'valid-password-123',
    role: 'CUSTOMER_CARE' as const,
  };
  it('creates a new account in the current organization without an invite or client-selected organization', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({
        id: 'membership',
        accountId: 'person',
        name: input.name,
        email: input.email,
        administrator: false,
        active: true,
        role: input.role,
        joinedAt: '2026-10-26T00:00:00Z',
        phone: null,
        updatedAt: '2026-10-26T00:00:00Z',
      }),
    );
    const cache = new QueryClient();
    const action = createAgencyMemberMutationOptions({
      client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
      queryClient: cache,
      sessionScope: 's',
      getScope: () => 's',
    });
    await action.mutationFn!({ ...input, organizationId: 'foreign' } as typeof input, {} as never);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, request] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe('https://example.test/api/agency/workspace/members');
    expect(JSON.parse(String(request?.body))).toEqual(input);
    cache.clear();
  });
  it('hands on whether the member joined an email that already signed in', async () => {
    const member = {
      id: 'membership',
      accountId: 'person',
      name: input.name,
      email: input.email,
      administrator: false,
      active: true,
      role: input.role,
      joinedAt: '2026-10-26T00:00:00Z',
      phone: null,
      updatedAt: '2026-10-26T00:00:00Z',
    };
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ ...member, usesExistingLogin: true }));
    const cache = new QueryClient();
    const action = createAgencyMemberMutationOptions({
      client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
      queryClient: cache,
      sessionScope: 's',
      getScope: () => 's',
    });
    expect(await action.mutationFn!(input, {} as never)).toMatchObject({ usesExistingLogin: true });
    cache.clear();
  });
  it('rejects a changed session before sending credentials', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const cache = new QueryClient();
    const action = createAgencyMemberMutationOptions({
      client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
      queryClient: cache,
      sessionScope: 's',
      getScope: () => 'other',
    });
    await expect(action.mutationFn!(input, {} as never)).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
    cache.clear();
  });
});

describe('Agency member account management', () => {
  const version = '2026-10-26T00:00:00Z';
  const response = {
    id: 'm',
    accountId: 'a',
    name: 'Care',
    email: 'care@example.test',
    phone: null,
    administrator: false,
    role: 'CUSTOMER_CARE',
    active: false,
    joinedAt: version,
    updatedAt: version,
  };
  function accountAction(fetcher: typeof fetch, getScope = () => 's') {
    const cache = new QueryClient();
    const invalidate = vi.spyOn(cache, 'invalidateQueries');
    return {
      cache,
      invalidate,
      mutation: manageAgencyMemberAccountMutationOptions({
        client: createHttpClient({ baseUrl: 'https://example.test', fetcher }),
        queryClient: cache,
        sessionScope: 's',
        getScope,
      }),
    };
  }
  it('scopes profile edits to membership and preserves the optimistic version without allowing credential changes', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json(response));
    const { cache, mutation } = accountAction(fetcher);
    await mutation.mutationFn!(
      {
        kind: 'update',
        input: {
          id: 'm',
          name: 'Care',
          email: 'care@example.test',
          phone: null,
          expectedUpdatedAt: version,
          password: 'ignored',
          organizationId: 'foreign',
        } as never,
      },
      {} as never,
    );
    const [url, request] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe('https://example.test/api/agency/workspace/members/m');
    expect(JSON.parse(String(request?.body))).toEqual({
      name: 'Care',
      email: 'care@example.test',
      phone: null,
      expectedUpdatedAt: version,
    });
    cache.clear();
  });
  it('saves the unchanged legacy email without sending its baseline to the server', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ ...response, email: 'legacy@partner.123' }));
    const { cache, mutation } = accountAction(fetcher);
    await cache
      .getMutationCache()
      .build(cache, mutation)
      .execute({
        kind: 'update',
        input: {
          id: 'm',
          name: 'Changed',
          email: ' LEGACY@PARTNER.123 ',
          originalEmail: 'legacy@partner.123',
          phone: null,
          expectedUpdatedAt: version,
        },
      });
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
      name: 'Changed',
      email: 'LEGACY@PARTNER.123',
      phone: null,
      expectedUpdatedAt: version,
    });
    cache.clear();
  });
  it('does not retry a conflicting suspension or overwrite the roster', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ code: 'AGENCY_ACCOUNT_CHANGED' }, { status: 409 }));
    const { cache, mutation, invalidate } = accountAction(fetcher);
    await expect(
      mutation.mutationFn!(
        { kind: 'status', input: { id: 'm', active: false, expectedUpdatedAt: version } },
        {} as never,
      ),
    ).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(invalidate).not.toHaveBeenCalled();
    expect(mutation.retry).toBe(false);
    cache.clear();
  });
  it('rejects session changes before and after an account mutation', async () => {
    let scope = 'other';
    const fetcher = vi.fn<typeof fetch>(async () => {
      scope = 'other';
      return Response.json(response);
    });
    const { cache, mutation, invalidate } = accountAction(fetcher, () => scope);
    const change = { kind: 'status' as const, input: { id: 'm', active: false, expectedUpdatedAt: version } };
    await expect(mutation.mutationFn!(change, {} as never)).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
    scope = 's';
    await expect(mutation.mutationFn!(change, {} as never)).rejects.toThrow('Session changed');
    expect(invalidate).not.toHaveBeenCalled();
    cache.clear();
  });
});
