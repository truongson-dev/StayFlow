import { z } from 'zod';
import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  paymentQrEnvelopeSchema,
  paymentQrPath,
  subscriptionKeys,
  type PaymentQrTarget,
} from '@repo/entities/subscription';
export const paymentQrActionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('save'),
    label: z.string().trim().min(1).max(120),
    imageBase64: z
      .string()
      .min(1)
      .max(1398104)
      .regex(/^[A-Za-z0-9+/=]+$/),
    expectedRevision: z.string().uuid().nullable(),
  }),
  z.object({ kind: z.literal('delete'), expectedRevision: z.string().uuid() }),
]);
export type PaymentQrAction = z.infer<typeof paymentQrActionSchema>;

/** The save the QR editor sends: `image` is the picked image's data URL, sent as its base64 payload. */
export function paymentQrSaveAction(input: {
  label: string;
  image: string;
  expectedRevision: string | null;
}): PaymentQrAction {
  return {
    kind: 'save',
    label: input.label,
    imageBase64: input.image.split(',')[1] ?? '',
    expectedRevision: input.expectedRevision,
  };
}
export function paymentQrMutationOptions({
  client,
  queryClient,
  sessionScope,
  getScope,
  target,
}: {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  target: Exclude<PaymentQrTarget, { kind: 'property' }>;
}) {
  return mutationOptions({
    retry: false,
    mutationFn: async (input: PaymentQrAction) => {
      if (getScope() !== sessionScope) throw new Error('Session changed');
      const action = paymentQrActionSchema.parse(input);
      const path = paymentQrPath(target);
      if (action.kind === 'delete')
        unwrapApiResult(
          await client.requestVoid(path, { method: 'DELETE', query: { expectedRevision: action.expectedRevision } }),
        );
      else
        unwrapApiResult(
          await client.request(path, paymentQrEnvelopeSchema, {
            method: 'PUT',
            json: { label: action.label, imageBase64: action.imageBase64, expectedRevision: action.expectedRevision },
          }),
        );
      if (getScope() !== sessionScope) throw new Error('Session changed');
      await queryClient.invalidateQueries({ queryKey: subscriptionKeys.all(sessionScope) });
    },
  });
}
