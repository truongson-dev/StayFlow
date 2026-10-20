import type { Message } from '@repo/shared/i18n';
import type { SubscriptionRequest, SubscriptionRequestStatus } from './subscription-request';

/** A request still moving through review: the Agency has not decided, or StayFlow has not activated it yet. */
export function isOpenSubscriptionRequest(request: Pick<SubscriptionRequest, 'status'>) {
  return request.status === 'PENDING_AGENCY' || request.status === 'FORWARDED_TO_ADMIN';
}

/** The review step an open request waits at (1 = sent, 2 = Agency review, 3 = StayFlow activation); none once decided. */
export function subscriptionRequestStep(status: SubscriptionRequestStatus): 2 | 3 | null {
  return status === 'PENDING_AGENCY' ? 2 : status === 'FORWARDED_TO_ADMIN' ? 3 : null;
}

export type OwnerRequestState =
  | { kind: 'none' }
  | { kind: 'open'; request: SubscriptionRequest }
  | { kind: 'rejected'; request: SubscriptionRequest };

/**
 * What the Owner's plan screens say about requests, read from the Owner's requests newest first. An open request
 * blocks a new "Chốt gói". Otherwise a newest request that was rejected is still shown with its reason until a newer
 * request, an activation or a withdrawal replaces it as the newest; the server keeps no separate "seen" flag.
 */
export function ownerRequestState(newestFirst: readonly SubscriptionRequest[]): OwnerRequestState {
  const open = newestFirst.find(isOpenSubscriptionRequest);
  if (open) return { kind: 'open', request: open };
  const latest = newestFirst[0];
  return latest?.status === 'REJECTED' ? { kind: 'rejected', request: latest } : { kind: 'none' };
}

/** The review a request goes through, in order; `subscriptionRequestStep` says which of these it waits at. */
export const subscriptionRequestStepLabels: readonly Message[] = [
  { key: 'Đã gửi' },
  { key: 'Agency duyệt' },
  { key: 'StayFlow kích hoạt' },
];
