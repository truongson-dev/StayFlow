import type { TapeChartSegment } from '@di/ui';
import type { TapeBoard } from './tape';

const searchable = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();

/** A guest/code search selects rooms, retaining their other stays so a filtered row never implies false availability. */
export function filterCalendar(board: TapeBoard, query: string, roomTypeId: string) {
  const text = searchable(query);
  const matches = (segment: TapeChartSegment) => searchable(`${segment.label} ${segment.detail ?? ''}`).includes(text);
  return {
    rooms: board.rooms.filter(
      (room) =>
        (!roomTypeId || room.roomTypeId === roomTypeId) &&
        (!text || searchable(room.code).includes(text) || room.segments.some(matches)),
    ),
    unassigned: board.unassigned.flatMap((segment) => {
      if (text && !matches(segment)) return [];
      const roomTypeIds = segment.roomTypeIds.filter((id) => !roomTypeId || id === roomTypeId);
      return roomTypeIds.length ? [{ ...segment, roomTypeIds }] : [];
    }),
  };
}

export function calendarGroups(rooms: TapeBoard['rooms']) {
  const groups = new Map<string, { id: string; name: string | undefined; roomIds: string[] }>();
  for (const room of rooms) {
    const group = groups.get(room.roomTypeId) ?? { id: room.roomTypeId, name: room.typeLabel, roomIds: [] };
    group.roomIds.push(room.id);
    groups.set(room.roomTypeId, group);
  }
  return [...groups.values()];
}
