import { expect, it } from 'vitest';
import { isTaskRoomMatchPending, matchesTaskSearch, needsTaskRooms } from './task-search';

const task = { content: 'Thêm 2 khăn tắm' };
const room = { code: '101', name: 'Phòng Hướng Biển' };

it('finds a task by the room code or name the card shows', () => {
  expect(matchesTaskSearch(task, room, '101')).toBe(true);
  expect(matchesTaskSearch(task, room, ' 10 ')).toBe(true);
  expect(matchesTaskSearch(task, room, 'hướng biển')).toBe(true);
  expect(matchesTaskSearch(task, { code: '205', name: null }, '205')).toBe(true);
});

it('still finds a task by its content and keeps the room id out of the match', () => {
  expect(matchesTaskSearch(task, room, 'KHĂN')).toBe(true);
  expect(matchesTaskSearch(task, undefined, 'khăn')).toBe(true);
  expect(matchesTaskSearch(task, undefined, '101')).toBe(false);
  expect(matchesTaskSearch(task, room, '305')).toBe(false);
});

it('matches everything for an empty search', () => {
  expect(matchesTaskSearch(task, undefined, '  ')).toBe(true);
});

it('looks up rooms only for a floor filter or a search staff may match by room', () => {
  expect(needsTaskRooms('101', null, true)).toBe(true);
  expect(needsTaskRooms('  ', 'floor-1', true)).toBe(true);
  expect(needsTaskRooms('  ', null, true)).toBe(false);
  expect(needsTaskRooms('101', 'floor-1', false)).toBe(false);
});

it('keeps the search result pending until every room it matches by has loaded', () => {
  expect(isTaskRoomMatchPending(true, [{ isPending: false }, { isPending: true }])).toBe(true);
  expect(isTaskRoomMatchPending(true, [{ isPending: false }, { isPending: false }])).toBe(false);
  expect(isTaskRoomMatchPending(true, [])).toBe(false);
  // Disabled lookups stay pending without loading anything; they never hold the result back.
  expect(isTaskRoomMatchPending(false, [{ isPending: true }])).toBe(false);
});
