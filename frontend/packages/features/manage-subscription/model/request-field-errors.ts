import { zodFieldErrors, type FieldErrors } from '@repo/shared/lib';
import { subscriptionRequestActionSchema, type SubscriptionRequestAction } from './request-actions';

/** The step dialog's fields in visual order: the Agency note, a rejection reason, the Admin's agreed amount. */
export const subscriptionRequestFieldOrder = ['note', 'reason', 'agreedAmount'] as const;
export type SubscriptionRequestField = (typeof subscriptionRequestFieldOrder)[number];

/** Problems of a request step. An agreed amount that does not parse is NaN, so it is refused like any other. */
export function subscriptionRequestFieldErrors(
  input: SubscriptionRequestAction,
): FieldErrors<SubscriptionRequestField> {
  return zodFieldErrors(subscriptionRequestActionSchema.safeParse(input).error, subscriptionRequestFieldOrder, {
    note: { key: 'Ghi chú tối đa 500 ký tự.' },
    reason: { key: 'Nhập lý do từ chối, tối đa 500 ký tự.' },
    agreedAmount: { key: 'Nhập số tiền nguyên, không âm (VND).' },
  });
}
