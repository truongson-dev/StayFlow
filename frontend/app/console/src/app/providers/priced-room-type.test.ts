import { beforeEach, expect, it, vi } from 'vitest';
import { QueryClient, type MutationOptions } from '@tanstack/react-query';
import type { RoomType } from '@repo/entities/property';
import type { HttpClient } from '@repo/shared/api';

const state = vi.hoisted(() => ({
  roomTypes: { reset: vi.fn(), create: vi.fn(), update: vi.fn(), mutations: { delete: 'delete' } },
  saveRate: vi.fn(),
}));
vi.mock('@repo/features/configure-room-type', () => ({ createConfigureRoomType: vi.fn(() => state.roomTypes) }));
vi.mock('@repo/features/configure-room-rate', () => ({ saveRoomRate: vi.fn(() => state.saveRate) }));
import { saveRoomRate } from '@repo/features/configure-room-rate';
import { createConfigureRoomType } from '@repo/features/configure-room-type';
import type { RoomTypeSubmission } from '@/pages/owner-rooms';
import { pricedRoomTypeWorkflow } from './priced-room-type';

const input = { code: 'DLX', name: 'Deluxe', standardAdult: 2, standardChildren: 0, maxAdult: 3, maxChildren: 1 };
const rate = { priceDay: 800_000, priceOvernight: 450_000, priceFirstHour: 150_000, priceExtraHour: 50_000 };
const saved = { ...input, id: 'type-1' } as RoomType;
const queryClient = new QueryClient();
const dependencies = {
  client: {} as HttpClient,
  sessionScope: 'scope',
  accommodationId: 'hotel',
  getScope: () => 'scope',
};
const onCreated = vi.fn();
const steps = () => pricedRoomTypeWorkflow(queryClient)(dependencies, onCreated);
const run = <Result, Variables>(options: MutationOptions<Result, Error, Variables>, variables: Variables) =>
  queryClient.getMutationCache().build(queryClient, options).execute(variables);
const create = (variables: RoomTypeSubmission) => run(steps().mutations.create, variables);

beforeEach(() => {
  onCreated.mockReset();
  state.roomTypes.create.mockReset().mockResolvedValue(saved);
  state.roomTypes.update.mockReset().mockResolvedValue(saved);
  state.saveRate.mockReset().mockResolvedValue({});
});

it('scopes both features to the hotel and keeps the room type feature reset and delete', () => {
  const workflow = steps();
  expect(createConfigureRoomType).toHaveBeenCalledWith({ ...dependencies, queryClient });
  expect(saveRoomRate).toHaveBeenCalledWith({
    client: dependencies.client,
    queryClient,
    sessionScope: 'scope',
    accommodationId: 'hotel',
  });
  expect(workflow.reset).toBe(state.roomTypes.reset);
  expect(workflow.mutations.delete).toBe('delete');
});

it('creates the room type, then sets its prices on the room type that was just created', async () => {
  await expect(create({ input, rate })).resolves.toBe(saved);
  expect(state.roomTypes.create).toHaveBeenCalledExactlyOnceWith(input);
  expect(state.saveRate).toHaveBeenCalledExactlyOnceWith({ roomTypeId: 'type-1', input: rate });
  expect(state.roomTypes.create.mock.invocationCallOrder[0]).toBeLessThan(state.saveRate.mock.invocationCallOrder[0]!);
  expect(onCreated).toHaveBeenCalledExactlyOnceWith(saved);
});

it('sends no prices when the editor asked for none', async () => {
  await expect(create({ input })).resolves.toBe(saved);
  expect(state.saveRate).not.toHaveBeenCalled();
});

it('hands over the created room type before its prices are written, so a refusal keeps it', async () => {
  state.saveRate.mockRejectedValueOnce(new Error('refused'));
  await expect(create({ input, rate })).rejects.toThrow('refused');
  expect(onCreated).toHaveBeenCalledExactlyOnceWith(saved);
  expect(state.roomTypes.create).toHaveBeenCalledOnce();
});

it('retries only the prices when the room type of an earlier attempt travels with the save', async () => {
  await expect(create({ input, rate, created: saved })).resolves.toBe(saved);
  expect(state.roomTypes.create).not.toHaveBeenCalled();
  expect(state.saveRate).toHaveBeenCalledExactlyOnceWith({ roomTypeId: 'type-1', input: rate });
});

it('updates a room type without touching its prices', async () => {
  const workflow = steps();
  await expect(run(workflow.mutations.update, { id: 'type-1', input: { input, rate } })).resolves.toBe(saved);
  expect(state.roomTypes.update).toHaveBeenCalledExactlyOnceWith({ id: 'type-1', input });
  expect(state.saveRate).not.toHaveBeenCalled();
});
