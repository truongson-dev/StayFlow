import { expect, it } from 'vitest';
import type { RecipeReading } from '../recipe/run';
import { agentProgress } from './progress';

const types: RecipeReading = {
  section: 'ROOM_TYPES',
  records: ['Standard', 'Deluxe', 'Family', 'Suite', 'Villa'].map((name) => ({ name })),
  proof: { kind: 'total', count: 5 },
};
const rooms: RecipeReading = {
  section: 'ROOMS',
  records: [
    { name: '101', floor: 'Tầng 1' },
    { name: '102', floor: 'Tầng 1' },
    { name: '201', floor: 'Tầng 2' },
  ],
  proof: { kind: 'end-of-list', pages: 1 },
};

it('follows the room types, then the rooms, with what each list showed', () => {
  const learning = {
    kind: 'LEARNING' as const,
    sections: ['HOTEL_INFO', 'ROOM_TYPES', 'ROOMS'] as const,
    again: false,
  };
  expect(agentProgress({ ...learning, sections: [...learning.sections], section: 'HOTEL_INFO', readings: [] })).toEqual(
    {
      lists: ['ROOM_TYPES', 'ROOMS'],
      current: 1,
      reading: 'HOTEL_INFO',
      found: [],
      done: 0,
    },
  );
  expect(agentProgress({ ...learning, sections: [...learning.sections], section: 'ROOMS', readings: [types] })).toEqual(
    {
      lists: ['ROOM_TYPES', 'ROOMS'],
      current: 2,
      reading: 'ROOMS',
      found: [{ section: 'ROOM_TYPES', count: 5, names: ['Standard', 'Deluxe', 'Family', 'Suite'] }],
      done: 0.5,
    },
  );
  const read = agentProgress({ kind: 'SYNCING', section: 'ROOMS', readings: [types, rooms] });
  expect(read).toMatchObject({ current: 3, done: 1, found: [{}, { section: 'ROOMS', count: 3, floors: 2 }] });
  expect(read.reading).toBeUndefined();
});

it('covers only the lists learned again', () => {
  const progress = agentProgress({ kind: 'LEARNING', sections: ['ROOMS'], readings: [], again: true });
  expect(progress).toMatchObject({ lists: ['ROOMS'], current: 1, done: 0 });
});

it('counts rooms without floors as rooms only', () => {
  const progress = agentProgress({ kind: 'SYNCING', readings: [{ section: 'ROOMS', records: [{ name: '1' }] }] });
  expect(progress.found).toEqual([{ section: 'ROOMS', count: 1 }]);
});
