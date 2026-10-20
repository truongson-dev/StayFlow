import { describe, it, expect, vi } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { canHandleTicket, ticketSchema, supportKeys } from '@repo/entities/support';
import { manageSupportMutationOptions, type SupportAction } from './actions';
const ticket = {
  id: 't/1',
  code: 'TK26-0001',
  accommodationId: 'h/1',
  agencyId: null,
  senderType: 'STAFF',
  senderId: 'staff',
  category: 'USAGE',
  content: 'Help',
  status: 'OPEN',
  handlingParty: 'AGENCY',
  createdAt: '2026-09-13T00:00:00Z',
  updatedAt: '2026-09-13T00:00:00Z',
};
describe('Support contract and mutations', () => {
  it.each([
    [
      { kind: 'open', accommodationId: 'h/1', category: 'USAGE', content: ' Help ', senderId: 'spoofed' },
      '',
      'POST',
      { category: 'USAGE', content: 'Help' },
    ],
    [
      { kind: 'reply', accommodationId: 'h/1', id: 't/1', content: 'Reply' },
      '/t%2F1/messages',
      'POST',
      { content: 'Reply' },
    ],
    [
      { kind: 'status', accommodationId: 'h/1', id: 't/1', status: 'ACCEPTED' },
      '/t%2F1/status',
      'PUT',
      { status: 'ACCEPTED' },
    ],
    [
      { kind: 'transfer', accommodationId: 'h/1', id: 't/1', handlingParty: 'ADMIN' },
      '/t%2F1/handling-party',
      'PUT',
      { handlingParty: 'ADMIN' },
    ],
  ] as const)('sends only the approved fields: %j', async (input, suffix, method, body) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData([...supportKeys.all('s'), 'list'], []);
    queryClient.setQueryData([...supportKeys.all('other'), 'list'], []);
    const fetcher = vi.fn(async () =>
      Response.json(
        input.kind === 'reply'
          ? {
              id: 'm',
              ticketId: 't/1',
              senderType: 'OWNER',
              senderId: 'o',
              content: 'Reply',
              createdAt: ticket.createdAt,
            }
          : ticket,
      ),
    );
    const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
    const mutation = new MutationObserver(
      queryClient,
      manageSupportMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => 's' }),
    );
    await mutation.mutate(input as SupportAction);
    const request = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(request[0]).toBe('https://test.example/api/support/accommodations/h%2F1/tickets' + suffix);
    expect(request[1].method).toBe(method);
    expect(JSON.parse(String(request[1].body))).toEqual(body);
    expect(queryClient.getQueryState([...supportKeys.all('s'), 'list'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState([...supportKeys.all('other'), 'list'])?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it('rejects stale sessions, blank replies and denied handoffs without treating them as success', async () => {
    const queryClient = new QueryClient();
    let scope = 'other';
    const fetcher = vi.fn(async () => Response.json({ message: 'Forbidden' }, { status: 403 }));
    const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
    const mutation = new MutationObserver(
      queryClient,
      manageSupportMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => scope }),
    );
    await expect(mutation.mutate({ kind: 'reply', accommodationId: 'h', id: 't', content: 'x' })).rejects.toThrow(
      'Session changed',
    );
    scope = 's';
    await expect(mutation.mutate({ kind: 'reply', accommodationId: 'h', id: 't', content: ' ' })).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
    await expect(
      mutation.mutate({ kind: 'transfer', accommodationId: 'h', id: 't', handlingParty: 'ADMIN' }),
    ).rejects.toThrow('Forbidden');
    queryClient.clear();
  });
  it('sends an Agency ticket and its follow-ups to the Agency ticket API with Agency categories only', async () => {
    const queryClient = new QueryClient();
    const own = {
      ...ticket,
      accommodationId: null,
      agencyId: 'a',
      senderType: 'AGENCY',
      senderId: 'a',
      handlingParty: 'ADMIN',
    };
    const fetcher = vi.fn(async () => Response.json({ ...own, category: 'SUGGESTION' }));
    const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
    const mutation = new MutationObserver(
      queryClient,
      manageSupportMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => 's' }),
    );
    const created = await mutation.mutate({
      kind: 'open',
      accommodationId: null,
      category: 'SUGGESTION',
      content: 'Idea',
    });
    expect(created).toMatchObject({ id: 't/1', accommodationId: null, agencyId: 'a' });
    await mutation.mutate({ kind: 'status', accommodationId: null, id: 't/1', status: 'ACCEPTED' });
    expect(fetcher.mock.calls.map((call) => String((call as unknown as [string])[0]))).toEqual([
      'https://test.example/api/support/agency-tickets',
      'https://test.example/api/support/agency-tickets/t%2F1/status',
    ]);
    await expect(
      mutation.mutate({ kind: 'open', accommodationId: null, category: 'TECHNICAL', content: 'x' }),
    ).rejects.toThrow();
    await expect(
      mutation.mutate({ kind: 'open', accommodationId: 'h', category: 'SUGGESTION', content: 'x' }),
    ).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(2);
    queryClient.clear();
  });
  it('only exposes lifecycle actions to the current handler of an unfinished ticket', () => {
    const parsed = ticketSchema.parse(ticket);
    expect(canHandleTicket(parsed, 'OWNER')).toBe(false);
    expect(canHandleTicket(parsed, 'AGENCY')).toBe(true);
    expect(canHandleTicket({ ...parsed, handlingParty: 'ADMIN' }, 'AGENCY')).toBe(false);
    expect(canHandleTicket({ ...parsed, status: 'COMPLETED' }, 'AGENCY')).toBe(false);
  });
});
