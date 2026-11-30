import { queryOptions } from '@tanstack/react-query';
import type { z } from 'zod';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import {
  configurationCatalogSchema,
  configurationEntrySchema,
  type BookingDeposit,
  type StayCheckInOut,
  type ConfigurationCollection,
  type ConfigurationEntryOf,
  type ConfigurationKey,
} from '../model/configuration.schema';

// The discriminated union already parses the value by key; this only pins the answer to the requested key.
const entrySchemaFor = <K extends ConfigurationKey>(key: K) =>
  configurationEntrySchema.refine((entry) => entry.key === key, 'Configuration key mismatch') as unknown as z.ZodType<
    ConfigurationEntryOf<K>
  >;

export const configurationKeys = {
  collection: (scope: string, accommodationId: string, collection: ConfigurationCollection) =>
    ['configuration', scope, accommodationId, collection] as const,
  list: (scope: string, accommodationId: string, collection: ConfigurationCollection) =>
    [...configurationKeys.collection(scope, accommodationId, collection), 'list'] as const,
  catalog: (scope: string, accommodationId: string, collection: ConfigurationCollection) =>
    [...configurationKeys.collection(scope, accommodationId, collection), 'catalog'] as const,
  detail: (scope: string, accommodationId: string, collection: ConfigurationCollection, key: ConfigurationKey) =>
    [...configurationKeys.collection(scope, accommodationId, collection), 'detail', key] as const,
};
export function createConfigurationApi(
  client: HttpClient,
  accommodationId: string,
  collection: ConfigurationCollection,
) {
  const base = `/api/configuration/accommodations/${encodeURIComponent(accommodationId)}/${collection}`;
  return {
    list: (signal?: AbortSignal) => client.request(base, configurationEntrySchema.array(), { signal }),
    catalog: (signal?: AbortSignal) => client.request(`${base}/catalog`, configurationCatalogSchema, { signal }),
    detail: <K extends ConfigurationKey>(key: K, signal?: AbortSignal) =>
      client.request(`${base}/${encodeURIComponent(key)}`, entrySchemaFor(key), { signal }),
  };
}
export function configurationListQueryOptions(
  client: HttpClient,
  scope: string,
  id: string,
  collection: ConfigurationCollection,
) {
  return queryOptions({
    queryKey: configurationKeys.list(scope, id, collection),
    queryFn: async ({ signal }) => unwrapApiResult(await createConfigurationApi(client, id, collection).list(signal)),
  });
}
export function configurationCatalogQueryOptions(
  client: HttpClient,
  scope: string,
  id: string,
  collection: ConfigurationCollection,
) {
  return queryOptions({
    queryKey: configurationKeys.catalog(scope, id, collection),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createConfigurationApi(client, id, collection).catalog(signal)),
  });
}
export function configurationDetailQueryOptions<K extends ConfigurationKey>(
  client: HttpClient,
  scope: string,
  id: string,
  collection: ConfigurationCollection,
  key: K,
) {
  return queryOptions({
    queryKey: configurationKeys.detail(scope, id, collection, key),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createConfigurationApi(client, id, collection).detail(key, signal)),
  });
}

/**
 * Backend `StayCheckInOutValue.DEFAULT`: a form shows it only while the hotel's own times load, or to a desk that may
 * not read business policies. Quotes and surcharges always use the stored policy on the server.
 */
export const STAY_CHECK_IN_OUT_DEFAULT: StayCheckInOut = { checkIn: '14:00', checkOut: '12:00' };

/**
 * The hotel's standard check-in and check-out times (`stay.check_in_out`, B35): the one source booking forms start
 * from, the same times the backend quotes early check-in and late check-out surcharges against.
 */
export function stayCheckInOutQueryOptions(client: HttpClient, scope: string, id: string) {
  return queryOptions({
    queryKey: configurationKeys.detail(scope, id, 'business-policies', 'stay.check_in_out'),
    queryFn: async ({ signal }) =>
      unwrapApiResult(
        await createConfigurationApi(client, id, 'business-policies').detail('stay.check_in_out', signal),
      ),
    select: (entry): StayCheckInOut => entry.value ?? STAY_CHECK_IN_OUT_DEFAULT,
    staleTime: 5 * 60_000,
  });
}

/**
 * The hotel's deposit policy (`booking.deposit`): whether the desk is asked for one and at what percent. The backend
 * answers the stored value or its own default, so no percent is written here.
 */
export function bookingDepositQueryOptions(client: HttpClient, scope: string, id: string) {
  return queryOptions({
    queryKey: configurationKeys.detail(scope, id, 'business-policies', 'booking.deposit'),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createConfigurationApi(client, id, 'business-policies').detail('booking.deposit', signal)),
    select: (entry): BookingDeposit | null => entry.value,
    staleTime: 5 * 60_000,
  });
}
