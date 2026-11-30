import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { serviceOrderKeys, serviceOrderPath, serviceOrderSchema } from '@repo/entities/service-order';
import { bookingKeys } from '@repo/entities/booking';
import { folioKeys } from '@repo/entities/folio';
import { cashBookKeys } from '@repo/entities/cash-book';
import { cashShiftKeys } from '@repo/entities/cash-shift';
import { reservationKeys } from '@repo/entities/reservation';
import { reportKeys } from '@repo/entities/report';

export interface ReceiveGuestCashDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  getScope: () => string | null;
  accommodationId: string;
}

/**
 * Reception received the cash a housekeeper collected for a guest order: the backend records one folio CASH payment
 * in the open cash shift (FINANCE_SHIFT_REQUIRED otherwise) and a repeat is INVENTORY_ORDER_CASH_NOT_PENDING.
 */
export function receiveGuestCashMutationOptions(d: ReceiveGuestCashDependencies) {
  return mutationOptions({
    retry: false,
    gcTime: 0,
    mutationFn: async (orderId: string) => {
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      const order = unwrapApiResult(
        await d.client.request(`${serviceOrderPath(d.accommodationId, orderId)}/cash-received`, serviceOrderSchema, {
          method: 'POST',
        }),
      );
      if (d.getScope() !== d.sessionScope) throw new Error('Session changed');
      await Promise.all([
        d.queryClient.invalidateQueries({ queryKey: serviceOrderKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashBookKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: cashShiftKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: folioKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: bookingKeys.all(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: reservationKeys.scope(d.sessionScope, d.accommodationId) }),
        d.queryClient.invalidateQueries({ queryKey: reportKeys.all(d.sessionScope, d.accommodationId) }),
      ]);
      return order;
    },
  });
}
