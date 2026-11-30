import { beforeEach, expect, it, vi } from 'vitest';
import { emptyPerson, MAX_OCCUPANTS } from '../manual-person';

const hooks = vi.hoisted(() => ({ cursor: 0, slots: [] as unknown[] }));
vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === 'function' ? initial() : initial;
    return [
      hooks.slots[index],
      (next: unknown) => {
        hooks.slots[index] = typeof next === 'function' ? next(hooks.slots[index]) : next;
      },
    ];
  },
}));
import { useManualEntries } from './use-manual-entries';

const today = '2026-10-29';
const render = () => {
  hooks.cursor = 0;
  return useManualEntries(today);
};
beforeEach(() => {
  hooks.cursor = 0;
  hooks.slots = [];
});

it('opens on the primary guest alone, which can not be removed', () => {
  const state = render();
  expect(state.entries).toHaveLength(1);
  expect(state).toMatchObject({ started: false, canAdd: true, canRemove: false });
  state.remove(state.entries[0]!.key);
  expect(render().entries).toHaveLength(1);
});

it('adds, edits, promotes and removes blocks, and starts over for the next guests', () => {
  render().add();
  render().add();
  let state = render();
  expect(state).toMatchObject({ started: true, canRemove: true });
  expect(state.occupants).toHaveLength(3);
  const [first, second, third] = state.entries.map((entry) => entry.key);
  expect(new Set([first, second, third]).size).toBe(3);

  state.change(third!, { ...emptyPerson(), fullName: 'Trần Bình' });
  state.promote(third!);
  state = render();
  expect(state.entries.map((entry) => entry.key)).toEqual([third, first, second]);
  expect(state.entries[0]!.person.fullName).toBe('Trần Bình');

  state.remove(third!);
  expect(render().entries.map((entry) => entry.key)).toEqual([first, second]);

  const before = render().entries.map((entry) => entry.key);
  render().reset();
  state = render();
  expect(state.entries).toHaveLength(1);
  expect(before).not.toContain(state.entries[0]!.key);
  expect(state.started).toBe(false);
});

it('stops offering another block at the limit of a room', () => {
  for (let n = 1; n < MAX_OCCUPANTS; n++) render().add();
  expect(render()).toMatchObject({ canAdd: false });
  render().add();
  expect(render().entries).toHaveLength(MAX_OCCUPANTS);
});

it('opens on the guest of the booking and is not a draft until the desk edits it', () => {
  const opening = {
    ...emptyPerson(),
    fullName: 'Hoàng Quốc Việt',
    profile: { guestId: 'g-1', fullName: 'Hoàng Quốc Việt' },
  };
  const renderBooked = () => {
    hooks.cursor = 0;
    return useManualEntries(today, opening);
  };
  const state = renderBooked();
  expect(state.entries[0]!.person).toEqual(opening);
  expect(state.started).toBe(false);
  state.change(state.entries[0]!.key, { ...opening, address: '12 Lê Lợi, Đà Nẵng' });
  const edited = renderBooked();
  expect(edited.started).toBe(true);
  expect(edited.entries[0]!.person.profile?.guestId).toBe('g-1');
});

it('shows a booking that loads after the first render until the desk edits', () => {
  hooks.cursor = 0;
  const first = useManualEntries(today, null);
  expect(first.entries[0]!.person.fullName).toBe('');
  const opening = {
    ...emptyPerson(),
    fullName: 'Hoàng Quốc Việt',
    profile: { guestId: 'g-1', fullName: 'Hoàng Quốc Việt' },
  };
  hooks.cursor = 0;
  const loaded = useManualEntries(today, opening);
  expect(loaded.entries[0]!.person.fullName).toBe('Hoàng Quốc Việt');
  expect(loaded.entries[0]!.key).toBe(first.entries[0]!.key);
});

it('keeps what the desk typed when the booking changes afterwards', () => {
  const opening = { ...emptyPerson(), fullName: 'Trần Bình', phone: '0901234567' };
  const renderBooked = (person: typeof opening | null) => {
    hooks.cursor = 0;
    return useManualEntries(today, person);
  };
  const state = renderBooked(opening);
  state.change(state.entries[0]!.key, { ...opening, fullName: 'Trần Bình An' });
  expect(renderBooked({ ...opening, fullName: 'Người khác' }).entries[0]!.person.fullName).toBe('Trần Bình An');
  expect(renderBooked(null).entries[0]!.person.fullName).toBe('Trần Bình An');
});

it('keeps the booked primary guest when another block is added first', () => {
  const opening = { ...emptyPerson(), fullName: 'Trần Bình' };
  hooks.cursor = 0;
  useManualEntries(today, opening).add();
  hooks.cursor = 0;
  const { entries } = useManualEntries(today, opening);
  expect(entries.map(({ person }) => person.fullName)).toEqual(['Trần Bình', '']);
});

it('does not carry the first person over to the next room', () => {
  const opening = { ...emptyPerson(), fullName: 'Trần Bình', profile: { guestId: 'g-1', fullName: 'Trần Bình' } };
  hooks.cursor = 0;
  useManualEntries(today, opening).reset();
  hooks.cursor = 0;
  expect(useManualEntries(today, opening).entries[0]!.person).toEqual(emptyPerson());
  hooks.cursor = 0;
  expect(useManualEntries(today, null)).toMatchObject({ started: false });
});
