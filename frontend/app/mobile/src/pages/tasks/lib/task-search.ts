import type { Room } from '@repo/entities/property';
import type { Task } from '@repo/entities/task';

const fold = (value: string) => value.toLocaleLowerCase('vi-VN');

/**
 * Whether a task matches the staff's search: the request content, or the room code or name the card shows
 * ("Phòng 101"), never the room's internal id (B67). An empty search matches everything.
 */
export function matchesTaskSearch(
  task: Pick<Task, 'content'>,
  room: Pick<Room, 'code' | 'name'> | undefined,
  search: string,
): boolean {
  const needle = fold(search.trim());
  if (!needle) return true;
  return [task.content, room?.code, room?.name].some((text) => text && fold(text).includes(needle));
}

/**
 * Whether the page must look up the rooms of its tasks: a floor filter or a search can match a task only by the room
 * its card shows, so both wait for those rooms. Staff without room access search the content alone.
 */
export function needsTaskRooms(search: string, floorId: string | null, canReadRooms: boolean): boolean {
  return canReadRooms && (Boolean(floorId) || Boolean(search.trim()));
}

/**
 * Whether those room lookups are still loading (B92). Until every room has loaded the page cannot tell how many tasks
 * match, so it shows a loading state instead of a result count, an empty message or a partial list.
 */
export function isTaskRoomMatchPending(needsRooms: boolean, rooms: readonly { isPending: boolean }[]): boolean {
  return needsRooms && rooms.some((room) => room.isPending);
}
