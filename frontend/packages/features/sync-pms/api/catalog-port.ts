import { accommodationPath, pmsSyncCountsSchema } from '@repo/entities/property';
import type { HttpClient } from '@repo/shared/api';
import type { CatalogImportPort } from '../catalog/import';

/**
 * The Property import calls of one hotel: hotel details, then room types, then rooms (they name types). Rooms come
 * last because their import stamps the hotel's catalog sync with the currency the PMS showed.
 */
export function createCatalogImportPort(client: HttpClient, accommodationId: string): CatalogImportPort {
  const base = `${accommodationPath(accommodationId)}/pms-sync`;
  return {
    hotel: (input, signal) =>
      client.request(`${base}/hotel-info`, pmsSyncCountsSchema, { method: 'POST', json: input, signal }),
    roomTypes: (items, signal) =>
      client.request(`${base}/room-types`, pmsSyncCountsSchema, { method: 'POST', json: { items }, signal }),
    rooms: (items, currency, signal) =>
      client.request(`${base}/rooms`, pmsSyncCountsSchema, { method: 'POST', json: { items, currency }, signal }),
  };
}
