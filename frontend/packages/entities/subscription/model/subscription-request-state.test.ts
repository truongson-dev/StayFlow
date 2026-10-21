import { describe, expect, it } from 'vitest';
import { subscriptionRequestSchema, type SubscriptionRequestStatus } from './subscription-request';
import { isOpenSubscriptionRequest, ownerRequestState, subscriptionRequestStep } from './subscription-request-state';

const request = (id: string, status: SubscriptionRequestStatus) =>
  subscriptionRequestSchema.parse({
    id,
    ownerId: 'o',
    agencyId: 'a',
    accommodationIds: ['h'],
    subscriptionId: null,
    operation: 'CHANGE',
    planCode: 'BASE',
    optionCodes: [],
    months: 1,
    quotedAmount: 675000,
    status,
    revision: 'r',
    createdAt: '2026-10-31T08:05:00Z',
    updatedAt: '2026-10-31T08:05:00Z',
    forwardedAt: null,
    forwardNote: null,
    decidedAt: null,
    rejectReason: null,
    agreedAmount: null,
  });

describe('owner request state', () => {
  it('reads each review status as open or decided and its step', () => {
    expect(isOpenSubscriptionRequest(request('1', 'PENDING_AGENCY'))).toBe(true);
    expect(isOpenSubscriptionRequest(request('1', 'FORWARDED_TO_ADMIN'))).toBe(true);
    for (const status of ['ACTIVATED', 'REJECTED', 'CANCELLED'] as const) {
      expect(isOpenSubscriptionRequest(request('1', status))).toBe(false);
      expect(subscriptionRequestStep(status)).toBeNull();
    }
    expect(subscriptionRequestStep('PENDING_AGENCY')).toBe(2);
    expect(subscriptionRequestStep('FORWARDED_TO_ADMIN')).toBe(3);
  });
  it('is open while any request waits for a decision', () => {
    const waiting = request('2', 'PENDING_AGENCY');
    expect(ownerRequestState([waiting, request('1', 'REJECTED')])).toEqual({ kind: 'open', request: waiting });
    expect(ownerRequestState([request('3', 'ACTIVATED'), waiting])).toEqual({ kind: 'open', request: waiting });
  });
  it('shows a rejection until a newer request, an activation or a withdrawal replaces it', () => {
    const rejected = request('2', 'REJECTED');
    expect(ownerRequestState([rejected, request('1', 'ACTIVATED')])).toEqual({ kind: 'rejected', request: rejected });
    expect(ownerRequestState([request('3', 'ACTIVATED'), rejected])).toEqual({ kind: 'none' });
    expect(ownerRequestState([request('3', 'CANCELLED'), rejected])).toEqual({ kind: 'none' });
  });
  it('has nothing to say without requests', () => {
    expect(ownerRequestState([])).toEqual({ kind: 'none' });
  });
});
