import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { checkoutChatSchema } from './checkout-chat-query';

/**
 * The guest's own checkout, contract 03-BOOKING §5 (guest ACCESS JWT, the stay taken from the token). `GET` reads the
 * checkout already started for the stay, by the guest or reception (204 if none); `POST` is the
 * `request-guest-checkout` feature.
 */
export const guestCheckoutRequestPath = '/api/booking/guest/checkout-request';

export const guestCheckoutProgressSchema = z.object({
  scope: z.enum(['ROOM', 'BOOKING']),
  inspectionRequired: z.boolean(),
  inspectionCompletedAt: z.iso.datetime({ offset: true }).nullable(),
  chargesRecordedAt: z.iso.datetime({ offset: true }).nullable(),
  invoicePrintedAt: z.iso.datetime({ offset: true }).nullable(),
  keyReturnedAt: z.iso.datetime({ offset: true }).nullable(),
  finalizedAt: z.iso.datetime({ offset: true }).nullable(),
});

export const guestCheckoutStatusSchema = z.object({
  initiatedAt: z.iso.datetime({ offset: true }),
  triggerSource: z.enum(['GUEST', 'RECEPTION']),
  progress: guestCheckoutProgressSchema.nullish(),
  chat: checkoutChatSchema.nullish(),
});
export type GuestCheckoutStatus = z.infer<typeof guestCheckoutStatusSchema>;

export const guestCheckoutKeys = {
  status: (sessionScope: string) => ['guest-checkout', sessionScope] as const,
};

/** Keeps the checkout card's "requested" state across reloads; null until checkout starts. */
export function guestCheckoutStatusQueryOptions({
  client,
  sessionScope,
}: {
  /** The guest operation client, which carries the stay's ACCESS JWT. */
  client: HttpClient;
  sessionScope: string;
}) {
  return queryOptions({
    queryKey: guestCheckoutKeys.status(sessionScope),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await client.request(guestCheckoutRequestPath, guestCheckoutStatusSchema.optional(), {
          signal,
          cache: 'no-store',
        }),
      ) ?? null,
    retry: false,
  });
}
