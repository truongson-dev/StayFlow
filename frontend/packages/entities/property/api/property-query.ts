import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { unwrapApiResult, type HttpClient } from '@repo/shared/api';
import { createPropertyApi } from './property-api';
import type { PropertyCatalogInput, PropertyPageInput } from '../model/property.schema';

const page = (input: PropertyPageInput) => ({ page: input.page ?? 0, size: input.size ?? 20 });
const catalog = (input: PropertyCatalogInput) => ({
  ...page(input),
  active: input.active ?? (input.includeInactive ? null : true),
  includeInactive: input.includeInactive ?? false,
});
export const propertyKeys = {
  roomLists: (scope: string, id: string) => ['property', scope, id, 'rooms'] as const,
  roomStatus: (scope: string, id: string, resourceId: string) =>
    ['property', scope, id, 'roomStatus', resourceId] as const,
  roomStatusLists: (scope: string, id: string) => ['property', scope, id, 'room-statuses'] as const,
  roomType: (scope: string, id: string, resourceId: string) => ['property', scope, id, 'roomType', resourceId] as const,
  roomTypeLists: (scope: string, id: string) => ['property', scope, id, 'room-types'] as const,
  floor: (scope: string, id: string, resourceId: string) => ['property', scope, id, 'floor', resourceId] as const,
  floorLists: (scope: string, id: string) => ['property', scope, id, 'floors'] as const,
  floorFeed: (scope: string, id: string, includeInactive: boolean) =>
    [...propertyKeys.floorLists(scope, id), 'feed', includeInactive] as const,
  all: ['property'] as const,
  accommodationLists: (scope: string) => ['property', scope, 'accommodations'] as const,
  accommodations: (scope: string, input: PropertyPageInput = {}) =>
    ['property', scope, 'accommodations', page(input)] as const,
  accommodation: (scope: string, id: string) => ['property', scope, id, 'detail'] as const,
  accommodationOwner: (scope: string, id: string) => ['property', scope, id, 'owner'] as const,
  rooms: (scope: string, id: string, input: PropertyCatalogInput = {}) =>
    ['property', scope, id, 'rooms', catalog(input)] as const,
  room: (scope: string, id: string, roomId: string) => ['property', scope, id, 'room', roomId] as const,
  floors: (scope: string, id: string, input: PropertyCatalogInput = {}) =>
    ['property', scope, id, 'floors', catalog(input)] as const,
  roomTypes: (scope: string, id: string, input: PropertyCatalogInput = {}) =>
    ['property', scope, id, 'room-types', catalog(input)] as const,
  roomStatuses: (scope: string, id: string, input: PropertyCatalogInput = {}) =>
    ['property', scope, id, 'room-statuses', catalog(input)] as const,
};
export function floorFeedQueryOptions(client: HttpClient, scope: string, id: string, includeInactive = false) {
  return infiniteQueryOptions({
    queryKey: propertyKeys.floorFeed(scope, id, includeInactive),
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) =>
      unwrapApiResult(
        await createPropertyApi(client).listFloors(id, { page: pageParam, size: 30, includeInactive }, signal),
      ),
    getNextPageParam: (page) => (page.hasNext ? page.page + 1 : undefined),
  });
}
export function accommodationsQueryOptions(client: HttpClient, scope: string, input: PropertyPageInput = {}) {
  return queryOptions({
    queryKey: propertyKeys.accommodations(scope, input),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).listAccommodations(input, signal)),
  });
}
export function accommodationQueryOptions(client: HttpClient, scope: string, id: string) {
  return queryOptions({
    queryKey: propertyKeys.accommodation(scope, id),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).getAccommodation(id, signal)),
  });
}
export function roomsQueryOptions(client: HttpClient, scope: string, id: string, input: PropertyCatalogInput = {}) {
  return queryOptions({
    queryKey: propertyKeys.rooms(scope, id, input),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).listRooms(id, input, signal)),
  });
}
export function roomQueryOptions(client: HttpClient, scope: string, id: string, roomId: string) {
  return queryOptions({
    queryKey: propertyKeys.room(scope, id, roomId),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).getRoom(id, roomId, signal)),
  });
}
export function floorsQueryOptions(client: HttpClient, scope: string, id: string, input: PropertyCatalogInput = {}) {
  return queryOptions({
    queryKey: propertyKeys.floors(scope, id, input),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).listFloors(id, input, signal)),
  });
}
export function roomTypesQueryOptions(client: HttpClient, scope: string, id: string, input: PropertyCatalogInput = {}) {
  return queryOptions({
    queryKey: propertyKeys.roomTypes(scope, id, input),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).listRoomTypes(id, input, signal)),
  });
}
export function roomStatusesQueryOptions(
  client: HttpClient,
  scope: string,
  id: string,
  input: PropertyCatalogInput = {},
) {
  return queryOptions({
    queryKey: propertyKeys.roomStatuses(scope, id, input),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).listRoomStatuses(id, input, signal)),
  });
}

export function floorQueryOptions(client: HttpClient, scope: string, id: string, resourceId: string) {
  return queryOptions({
    queryKey: propertyKeys.floor(scope, id, resourceId),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).getFloor(id, resourceId, signal)),
  });
}

export function roomTypeQueryOptions(client: HttpClient, scope: string, id: string, resourceId: string) {
  return queryOptions({
    queryKey: propertyKeys.roomType(scope, id, resourceId),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).getRoomType(id, resourceId, signal)),
  });
}

export function roomStatusQueryOptions(client: HttpClient, scope: string, id: string, resourceId: string) {
  return queryOptions({
    queryKey: propertyKeys.roomStatus(scope, id, resourceId),
    queryFn: async ({ signal }) =>
      unwrapApiResult(await createPropertyApi(client).getRoomStatus(id, resourceId, signal)),
  });
}
/** The hotel's Owner (name, email, phone) for the member directory; the server decides who may read it. */
export function accommodationOwnerQueryOptions(client: HttpClient, scope: string, id: string) {
  return queryOptions({
    queryKey: propertyKeys.accommodationOwner(scope, id),
    queryFn: async ({ signal }) => unwrapApiResult(await createPropertyApi(client).getAccommodationOwner(id, signal)),
  });
}
