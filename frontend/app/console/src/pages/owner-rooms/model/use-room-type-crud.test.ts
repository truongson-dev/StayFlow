import { beforeEach, expect, it, vi } from 'vitest';
import type { RoomType } from '@repo/entities/property';
import type { HttpClient } from '@repo/shared/api';
import type { RoomTypeWorkflow } from './room-type-workflow';

const state = vi.hoisted(() => {
  const mutation = () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null as unknown });
  return {
    cursor: 0,
    hooks: [] as unknown[],
    opened: [] as unknown[],
    mutations: [mutation(), mutation(), mutation()],
    mutation,
  };
});
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useEffect: () => undefined,
  useMemo: (factory: () => unknown) => factory(),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = initial;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = next;
      },
    ];
  },
}));
vi.mock('@tanstack/react-query', () => ({
  useMutation: (options: unknown) => {
    state.opened.push(options);
    return state.mutations[(state.opened.length - 1) % 3];
  },
}));
import { useRoomTypeCrud } from './use-room-type-crud';

const input = { code: 'DLX', name: 'Deluxe', standardAdult: 2, standardChildren: 0, maxAdult: 3, maxChildren: 1 };
const rate = { priceDay: 800_000, priceOvernight: 450_000, priceFirstHour: 150_000, priceExtraHour: 50_000 };
const saved = { ...input, id: 'type-1' } as RoomType;
const dependencies = {
  client: {} as HttpClient,
  sessionScope: 'scope',
  accommodationId: 'hotel',
  getScope: () => 'scope',
};
const feature = { reset: vi.fn(), mutations: { create: 'create', update: 'update', delete: 'delete' } };
const workflow = vi.fn(() => feature) as unknown as RoomTypeWorkflow & ReturnType<typeof vi.fn>;
const render = () => {
  state.cursor = 0;
  state.opened = [];
  return useRoomTypeCrud(workflow, dependencies);
};

beforeEach(() => {
  state.hooks = [];
  state.mutations = [state.mutation(), state.mutation(), state.mutation()];
  workflow.mockClear();
});

it('opens the workflow for the hotel and runs its create, update and delete mutations', () => {
  render();
  expect(workflow).toHaveBeenCalledExactlyOnceWith(dependencies, expect.any(Function));
  expect(state.opened).toEqual(['create', 'update', 'delete']);
});

it('keeps the room type the workflow reports as created, and a retry sends it with the save', () => {
  render();
  const [, onCreated] = workflow.mock.calls[0] as unknown as [unknown, (roomType: RoomType) => void];
  onCreated(saved);
  expect(render().created).toBe(saved);

  render().save({ input, rate });
  const [sent] = state.mutations[0]!.mutate.mock.calls[0] as [{ created: RoomType }];
  expect(sent.created).toBe(saved);
});

it('forgets the created room type once the save is done, and when the editor is closed or reopened', () => {
  state.hooks[0] = saved;
  const saves = vi.fn();
  render().save({ input, rate }, saves);
  const [, callbacks] = state.mutations[0]!.mutate.mock.calls[0] as [unknown, { onSuccess: (item: RoomType) => void }];
  callbacks.onSuccess(saved);
  expect(state.hooks[0]).toBeUndefined();
  expect(saves).toHaveBeenCalledExactlyOnceWith(saved);
  state.hooks[0] = saved;
  render().close();
  expect(state.hooks[0]).toBeUndefined();
  state.hooks[0] = saved;
  render().openEditor(null);
  expect(state.hooks[0]).toBeUndefined();
});

it('keeps the created room type while a save is pending', () => {
  state.hooks[0] = saved;
  state.mutations[0]!.isPending = true;
  render().close();
  expect(state.hooks[0]).toBe(saved);
});
