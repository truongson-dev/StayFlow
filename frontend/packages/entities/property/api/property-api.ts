import type { HttpClient } from '@repo/shared/api';
import {
  accommodationOwnerSchema,
  accommodationSchema,
  floorSchema,
  roomTypeSchema,
  roomStatusSchema,
  roomSchema,
  propertyPageSchema,
  pmsSyncStatusSchema,
  type PropertyCatalogInput,
  type PropertyPageInput,
} from '../model/property.schema';

const root = '/api/property/accommodations';
/** `/api/property/accommodations/{id}`: the base of every Property endpoint of one hotel. */
export const accommodationPath = (id: string) => `${root}/${encodeURIComponent(id)}`;
export function createPropertyApi(client: HttpClient) {
  return {
    getRoomStatus: (id: string, resourceId: string, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/room-statuses/${encodeURIComponent(resourceId)}`, roomStatusSchema, {
        signal,
      }),
    getRoomType: (id: string, resourceId: string, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/room-types/${encodeURIComponent(resourceId)}`, roomTypeSchema, {
        signal,
      }),
    getFloor: (id: string, resourceId: string, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/floors/${encodeURIComponent(resourceId)}`, floorSchema, { signal }),
    listAccommodations: (input: PropertyPageInput = {}, signal?: AbortSignal) =>
      client.request(root, propertyPageSchema(accommodationSchema), { query: { ...input }, signal }),
    getAccommodation: (id: string, signal?: AbortSignal) =>
      client.request(accommodationPath(id), accommodationSchema, { signal }),
    getAccommodationOwner: (id: string, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/owner`, accommodationOwnerSchema, { signal }),
    listRooms: (id: string, input: PropertyCatalogInput = {}, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/rooms`, propertyPageSchema(roomSchema), { query: { ...input }, signal }),
    getRoom: (id: string, roomId: string, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/rooms/${encodeURIComponent(roomId)}`, roomSchema, { signal }),
    listFloors: (id: string, input: PropertyCatalogInput = {}, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/floors`, propertyPageSchema(floorSchema), {
        query: { ...input },
        signal,
      }),
    listRoomTypes: (id: string, input: PropertyCatalogInput = {}, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/room-types`, propertyPageSchema(roomTypeSchema), {
        query: { ...input },
        signal,
      }),
    listRoomStatuses: (id: string, input: PropertyCatalogInput = {}, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/room-statuses`, propertyPageSchema(roomStatusSchema), {
        query: { ...input },
        signal,
      }),
    pmsSyncStatus: (id: string, signal?: AbortSignal) =>
      client.request(`${accommodationPath(id)}/pms-sync/status`, pmsSyncStatusSchema, { signal }),
  };
}
