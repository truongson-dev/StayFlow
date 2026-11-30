import type { ZodError } from 'zod';
import type { FieldErrors } from '@repo/shared/lib';
import { textFieldCopy, zodFieldErrors } from '@repo/shared/lib';
import { placeGuestOrderInputSchema, type GuestOrderIntent } from './place-guest-order';

/** The checkout's answers, in visual order: the cart to review, the payment and the note for staff. */
export const placeGuestOrderFieldOrder = ['cart', 'settlement', 'note'] as const;
export type PlaceGuestOrderField = (typeof placeGuestOrderFieldOrder)[number];

// Shown under the notice that already says the cart changed, so it tells the guest how to fix it.
const cartCopy = { key: 'Xem và điều chỉnh các món đã thay đổi để đặt hàng.' };

/** What the guest would order; the Idempotency-Key is made at sending, so it is never the guest's to fix. */
const intentSchema = placeGuestOrderInputSchema.omit({ idempotencyKey: true });

/** The checkout field that shows a refusal of the order intent at `path`. */
function fieldAt(path: readonly PropertyKey[]): PlaceGuestOrderField | undefined {
  const [key] = path;
  if (key === 'items' || key === 'expectedTotal') return 'cart';
  if (key === 'settlement' || key === 'note') return key;
  return undefined;
}

/** Why the order intent refuses (`placeGuestOrderInputSchema` without its key); a missing payment is still unchosen. */
export function guestOrderIntentError(intent: Partial<GuestOrderIntent>): ZodError | undefined {
  return intentSchema.safeParse(intent).error;
}

/**
 * Why the guest cannot order yet. `error` is the order intent's refusal (`guestOrderIntentError`); `cartChanged`
 * means items changed or ran out since they were chosen (`guestCartIssues`), and a price to re-check
 * (`priceReviewRequired`) is reviewed before the payment is asked again.
 */
export function placeGuestOrderFieldErrors(input: {
  error: ZodError | null | undefined;
  cartChanged: boolean;
  priceReviewRequired: boolean;
}): FieldErrors<PlaceGuestOrderField> {
  const errors = zodFieldErrors(
    input.error,
    placeGuestOrderFieldOrder,
    {
      cart: cartCopy,
      settlement: { key: 'Chọn cách thanh toán để đặt hàng.' },
      note: textFieldCopy({ key: 'Nhập ghi chú.' }),
    },
    fieldAt,
  );
  if (input.cartChanged) errors.cart = cartCopy;
  if (input.priceReviewRequired) delete errors.settlement;
  return errors;
}
