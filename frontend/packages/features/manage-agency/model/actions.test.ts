import { describe, it, expect, vi } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { manageAgencyMutationOptions } from './actions';
describe('Agency mutations', () => {
  it('does not send a password on profile updates, even when an editor supplies one', async () => {
    const queryClient = new QueryClient();
    const fetcher = vi.fn(async () =>
      Response.json({
        id: 'a/1',
        name: 'Agency',
        email: 'a@example.test',
        phone: null,
        active: true,
        createdAt: '2026-09-13T00:00:00Z',
        updatedAt: '2026-09-13T00:00:00Z',
      }),
    );
    const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
    const mutation = new MutationObserver(
      queryClient,
      manageAgencyMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => 's' }),
    );
    const input = { name: 'Agency', email: 'a@example.test', phone: null, password: 'do-not-change-password1' };
    await mutation.mutate({ kind: 'update', id: 'a/1', input });
    const request = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(request[0]).toBe('https://test.example/api/agency/organizations/a%2F1');
    expect(JSON.parse(String(request[1].body))).toEqual({ name: 'Agency', email: 'a@example.test', phone: null });
    queryClient.clear();
  });
  it('hands on whether a new Agency joined an email that already signed in', async () => {
    const queryClient = new QueryClient();
    const agency = {
      id: 'a1',
      name: 'Agency',
      email: 'a@example.test',
      phone: null,
      active: true,
      createdAt: '2026-09-13T00:00:00Z',
      updatedAt: '2026-09-13T00:00:00Z',
    };
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...agency, usesExistingLogin: true }, { status: 201 }))
      .mockResolvedValueOnce(Response.json(agency, { status: 201 }));
    const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
    const mutation = new MutationObserver(
      queryClient,
      manageAgencyMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => 's' }),
    );
    const input = { name: 'Agency', email: 'a@example.test', password: 'valid-password-123' };
    expect(await mutation.mutate({ kind: 'create', input })).toMatchObject({ usesExistingLogin: true });
    // A server that predates the flag still creates the Agency.
    expect(await mutation.mutate({ kind: 'create', input })).not.toHaveProperty('usesExistingLogin');
    queryClient.clear();
  });
  it('rejects short passwords and stale sessions before HTTP', async () => {
    const queryClient = new QueryClient();
    const fetcher = vi.fn();
    const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
    let scope = 's';
    const mutation = new MutationObserver(
      queryClient,
      manageAgencyMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => scope }),
    );
    await expect(
      mutation.mutate({ kind: 'create', input: { name: 'Agency', email: 'a@example.test', password: 'short' } }),
    ).rejects.toThrow();
    scope = 'other';
    await expect(mutation.mutate({ kind: 'status', id: 'a', active: false })).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
    queryClient.clear();
  });
});
