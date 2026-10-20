import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { voucherKeys, voucherPath, voucherSchema, type Voucher } from '@repo/entities/pricing';
import { voucherCodeSchema, voucherTermsSchema, type VoucherTerms } from './model/voucher-input';

export { voucherCodeSchema, voucherTermsSchema } from './model/voucher-input';
export type { VoucherTerms } from './model/voucher-input';
export { voucherFieldErrors, voucherFieldOrder, voucherServerField } from './model/field-errors';
export type { VoucherField } from './model/field-errors';

export interface ManageVoucherDependencies {
  client: HttpClient;
  queryClient: QueryClient;
  sessionScope: string;
  accommodationId: string;
}

/** Voucher writes. There is no delete: a voucher is switched off. Every edit carries the version it was read at. */
export function manageVoucherMutations({
  client,
  queryClient,
  sessionScope,
  accommodationId,
}: ManageVoucherDependencies) {
  const refresh = () => queryClient.invalidateQueries({ queryKey: voucherKeys.all(sessionScope, accommodationId) });
  const update = async (voucher: Pick<Voucher, 'id' | 'version'>, terms: VoucherTerms) =>
    unwrapApiResult(
      await client.request(voucherPath(accommodationId, voucher.id), voucherSchema, {
        method: 'PATCH',
        json: { version: voucher.version, ...voucherTermsSchema.parse(terms) },
      }),
    );
  return {
    create: mutationOptions({
      retry: false,
      mutationFn: async ({ code, terms }: { code: string; terms: VoucherTerms }) => {
        const normalized = voucherCodeSchema.parse(code);
        return unwrapApiResult(
          await client.request(voucherPath(accommodationId), voucherSchema, {
            method: 'POST',
            json: { ...(normalized ? { code: normalized } : {}), ...voucherTermsSchema.parse(terms) },
          }),
        );
      },
      onSuccess: refresh,
    }),
    update: mutationOptions({
      retry: false,
      mutationFn: ({ voucher, terms }: { voucher: Pick<Voucher, 'id' | 'version'>; terms: VoucherTerms }) =>
        update(voucher, terms),
      // A stale version (409) also needs the fresh row before the next attempt.
      onSettled: refresh,
    }),
    /** Switches a voucher on or off, keeping its other terms. */
    setActive: mutationOptions({
      retry: false,
      mutationFn: ({ voucher, active }: { voucher: Voucher; active: boolean }) =>
        update(voucher, {
          type: voucher.type,
          value: voucher.value,
          maxDiscount: voucher.maxDiscount,
          minSpend: voucher.minSpend,
          validFrom: voucher.validFrom,
          validTo: voucher.validTo,
          quota: voucher.quota,
          isActive: active,
        }),
      onSettled: refresh,
    }),
  };
}
