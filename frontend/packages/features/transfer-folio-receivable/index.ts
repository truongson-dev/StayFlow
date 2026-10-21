import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { bookingBillingPath, folioBillingPath, folioKeys, paymentRecordSchema } from '@repo/entities/folio';
import { bookingKeys } from '@repo/entities/booking';
import { reservationKeys } from '@repo/entities/reservation';
import { debtKeys } from '@repo/entities/debt';
import { reportKeys } from '@repo/entities/report';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { transferFolioReceivableInputSchema, type TransferFolioReceivableInput } from './model/input';

export { receivableFieldErrors, receivableFieldOrder, receivableServerField } from './model/field-errors';
export type { ReceivableField } from './model/field-errors';
export { noReceivableParty, receivablePartyInput, type ReceivablePartyDraft } from './model/party';

export {
  transferFolioReceivableBodySchema,
  transferFolioReceivableInputSchema,
  type TransferFolioReceivableInput,
} from './model/input';

export interface TransferFolioReceivableDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
  getScope?: () => string | null;
}

export function transferFolioReceivableMutationOptions({
  client,
  queryClient,
  sessionScope,
  accommodationId,
  getScope,
}: TransferFolioReceivableDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (input: TransferFolioReceivableInput) => {
      const { bookingId, folioId, reservationId, idempotencyKey, ...body } =
        transferFolioReceivableInputSchema.parse(input);
      if (getScope && getScope() !== sessionScope) throw new Error('Session changed');
      const path =
        bookingId !== undefined
          ? bookingBillingPath(accommodationId, bookingId, '/receivable-transfers')
          : folioBillingPath(accommodationId, folioId, '/receivable-transfers');
      const result = unwrapApiResult(
        await client.request(path, paymentRecordSchema, {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          query: reservationId === undefined ? undefined : { reservationId },
          json: body,
        }),
      );
      if (getScope && getScope() !== sessionScope) throw new Error('Session changed');
      return result;
    },
    onSuccess: async () => {
      if (getScope && getScope() !== sessionScope) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: folioKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: bookingKeys.all(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: reservationKeys.scope(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: debtKeys.scope(sessionScope, accommodationId) }),
        queryClient.invalidateQueries({ queryKey: reportKeys.all(sessionScope, accommodationId) }),
      ]);
    },
  });
}
