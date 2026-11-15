import { isTaskCancelled, type TaskOffer } from '@repo/entities/task';
import { ApiRequestError } from '@repo/shared/api';
import type { Message } from '@repo/shared/i18n';

/** A task this staff member may no longer read: an offer someone else took, finished or that was withdrawn. */
export function isTaskForbidden(error: unknown) {
  return error instanceof ApiRequestError && error.error.kind === 'http' && error.error.status === 403;
}

/** How the offer ended, in one sentence: who took it, that it is done, or that it was withdrawn (R6-01). */
export function taskOfferOutcome(offer: TaskOffer): Message {
  if (isTaskCancelled(offer)) return { key: 'Công việc này đã bị hủy.' };
  if (offer.status === 'completed')
    return offer.ownerName
      ? { key: 'Công việc này đã được {0} hoàn thành.', values: [offer.ownerName] }
      : { key: 'Công việc này đã hoàn thành.' };
  if (offer.status === 'claimed' || offer.status === 'force_assigned')
    return offer.ownerName
      ? { key: 'Công việc này đã được {0} nhận.', values: [offer.ownerName] }
      : { key: 'Công việc này đã có người nhận.' };
  return { key: 'Công việc này không còn dành cho bạn.' };
}
