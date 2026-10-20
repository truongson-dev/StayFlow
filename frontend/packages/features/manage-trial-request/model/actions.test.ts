import { describe, it, expect, vi } from 'vitest';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { createHttpClient } from '@repo/shared/api';
import { trialRequestKeys, trialRequestSchema } from '@repo/entities/trial-request';
import { manageTrialRequestMutationOptions, type TrialRequestAction } from './actions';
import {
  canCancelTrialRequest,
  canClaimTrialRequest,
  canCompleteTrialRequest,
  canReleaseTrialRequest,
  trialRequestTransition,
} from './eligibility';
const request = {
  id: 'r/1',
  code: 'TR-1',
  fullName: 'Nguyễn Văn An',
  phone: '0901000001',
  email: 'an@example.test',
  need: 'Demo',
  note: null,
  status: 'OPEN',
  claimedByAgencyId: null,
  claimedByAgencyName: null,
  claimedAt: null,
  cancelReason: null,
  cancelNote: null,
  createdAt: '2026-09-13T00:00:00Z',
  updatedAt: '2026-09-13T00:00:00Z',
};
const agencyA = { type: 'AGENCY', id: 'agency-a', permissionCodes: ['admin.trial.claim', 'admin.trial.status'] };
const admin = { type: 'ADMIN', id: 'admin', permissionCodes: ['admin.trial.claim', 'admin.trial.status'] };
describe('Trial request mutations and eligibility', () => {
  it('uses current member scope independently of the organization identity and still requires personal rights', () => {
    const assigned = {
      ...trialRequestSchema.parse(request),
      status: 'CLAIMED' as const,
      claimedByAgencyId: 'organization',
      canHandle: true,
    };
    expect(canCompleteTrialRequest(agencyA, assigned)).toBe(true);
    expect(canCompleteTrialRequest({ ...agencyA, permissionCodes: [] }, assigned)).toBe(false);
    expect(canCompleteTrialRequest(agencyA, { ...assigned, claimedByAgencyId: agencyA.id, canHandle: false })).toBe(
      false,
    );
    expect(canCancelTrialRequest(agencyA, { ...assigned, canHandle: false })).toBe(false);
  });
  it('permits Agency board drops only for claim and its own active requests', () => {
    const open = trialRequestSchema.parse(request);
    const mine = { ...open, status: 'CLAIMED' as const, claimedByAgencyId: agencyA.id };
    expect(trialRequestTransition(agencyA, open, 'CLAIMED')).toBe('claim');
    expect(trialRequestTransition(agencyA, open, 'COMPLETED')).toBeNull();
    expect(trialRequestTransition(agencyA, mine, 'COMPLETED')).toBe('complete');
    expect(trialRequestTransition(agencyA, mine, 'CANCELLED')).toBe('cancel');
    expect(trialRequestTransition(agencyA, mine, 'OPEN')).toBeNull();
    expect(trialRequestTransition(agencyA, { ...mine, claimedByAgencyId: 'other' }, 'COMPLETED')).toBeNull();
    expect(trialRequestTransition({ ...agencyA, permissionCodes: [] }, mine, 'COMPLETED')).toBeNull();
    expect(trialRequestTransition(agencyA, { ...mine, status: 'COMPLETED' }, 'CLAIMED')).toBeNull();
  });
  it.each([
    [{ kind: 'claim', id: 'r/1' }, '/claim', 'POST', undefined],
    [{ kind: 'status', id: 'r/1', status: 'COMPLETED' }, '/status', 'PUT', { status: 'COMPLETED' }],
    [
      { kind: 'status', id: 'r/1', status: 'CANCELLED', cancelReason: 'UNREACHABLE', cancelNote: null },
      '/status',
      'PUT',
      { status: 'CANCELLED', cancelReason: 'UNREACHABLE', cancelNote: null },
    ],
    [
      { kind: 'status', id: 'r/1', status: 'CANCELLED', cancelReason: 'OTHER', cancelNote: ' Khách hẹn quý sau ' },
      '/status',
      'PUT',
      { status: 'CANCELLED', cancelReason: 'OTHER', cancelNote: 'Khách hẹn quý sau' },
    ],
    [{ kind: 'release', id: 'r/1' }, '/release', 'PUT', undefined],
  ] as const)('sends only the approved fields: %j', async (input, suffix, method, body) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData([...trialRequestKeys.all('s'), 'collection'], []);
    queryClient.setQueryData([...trialRequestKeys.all('other'), 'collection'], []);
    const fetcher = vi.fn(async () => Response.json({ ...request, status: 'CLAIMED', claimedByAgencyId: 'agency-a' }));
    const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
    const mutation = new MutationObserver(
      queryClient,
      manageTrialRequestMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => 's' }),
    );
    await mutation.mutate(input as TrialRequestAction);
    const call = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(call[0]).toBe('https://test.example/api/support/trial-requests/r%2F1' + suffix);
    expect(call[1].method).toBe(method);
    expect(call[1].body ? JSON.parse(String(call[1].body)) : undefined).toEqual(body);
    expect(queryClient.getQueryState([...trialRequestKeys.all('s'), 'collection'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState([...trialRequestKeys.all('other'), 'collection'])?.isInvalidated).toBe(false);
    queryClient.clear();
  });
  it('refreshes the list after a lost claim race and rejects stale sessions or reopening', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData([...trialRequestKeys.all('s'), 'collection'], []);
    let scope = 'other';
    const fetcher = vi.fn(async () =>
      Response.json({ code: 'SUPPORT_CONFLICT', message: 'Trial request is already claimed' }, { status: 409 }),
    );
    const client = createHttpClient({ baseUrl: 'https://test.example', fetcher });
    const mutation = new MutationObserver(
      queryClient,
      manageTrialRequestMutationOptions({ client, queryClient, sessionScope: 's', getScope: () => scope }),
    );
    await expect(mutation.mutate({ kind: 'claim', id: 'r' })).rejects.toThrow('Session changed');
    expect(fetcher).not.toHaveBeenCalled();
    scope = 's';
    await expect(
      mutation.mutate({ kind: 'status', id: 'r', status: 'OPEN' as unknown as 'COMPLETED' }),
    ).rejects.toThrow();
    for (const [cancelReason, cancelNote] of [
      ['SPAM', null],
      ['OTHER', null],
      ['OTHER', '  '],
      ['INVALID', 'n'.repeat(501)],
    ] as const) {
      await expect(
        mutation.mutate({
          kind: 'status',
          id: 'r',
          status: 'CANCELLED',
          cancelReason: cancelReason as 'OTHER',
          cancelNote,
        }),
      ).rejects.toThrow();
    }
    expect(fetcher).not.toHaveBeenCalled();
    await expect(mutation.mutate({ kind: 'claim', id: 'r' })).rejects.toThrow('already claimed');
    expect(queryClient.getQueryState([...trialRequestKeys.all('s'), 'collection'])?.isInvalidated).toBe(true);
    queryClient.clear();
  });
  it('mirrors first-claim-wins, handler-only closing and Admin-only release', () => {
    const open = trialRequestSchema.parse(request);
    const mine = { ...open, status: 'CLAIMED' as const, claimedByAgencyId: 'agency-a' };
    const theirs = { ...mine, claimedByAgencyId: 'agency-b' };
    expect(canClaimTrialRequest(agencyA, open)).toBe(true);
    expect(canClaimTrialRequest(admin, open)).toBe(false);
    expect(canClaimTrialRequest(agencyA, mine)).toBe(false);
    expect(canClaimTrialRequest({ ...agencyA, permissionCodes: [] }, open)).toBe(false);
    expect(canCompleteTrialRequest(agencyA, mine)).toBe(true);
    expect(canCompleteTrialRequest(agencyA, theirs)).toBe(false);
    expect(canCompleteTrialRequest(agencyA, open)).toBe(false);
    expect(canCompleteTrialRequest(admin, theirs)).toBe(true);
    expect(canCancelTrialRequest(agencyA, open)).toBe(false);
    expect(canCancelTrialRequest(admin, open)).toBe(true);
    expect(canCancelTrialRequest(agencyA, mine)).toBe(true);
    expect(canCancelTrialRequest(agencyA, { ...mine, status: 'COMPLETED' })).toBe(false);
    expect(canReleaseTrialRequest(admin, mine)).toBe(true);
    expect(canReleaseTrialRequest(agencyA, mine)).toBe(false);
    expect(canReleaseTrialRequest(admin, open)).toBe(false);
  });
});
