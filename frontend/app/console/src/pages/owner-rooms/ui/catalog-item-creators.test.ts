import * as React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Floor, RoomType } from '@repo/entities/property';
import type { HttpClient } from '@repo/shared/api';

const state = vi.hoisted(() => {
  const mutation = () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null as unknown });
  return {
    cursor: 0,
    hooks: [] as unknown[],
    /** `useCatalogCrud` opens its create, update and delete mutations in this order, once per render. */
    mutations: { create: mutation(), update: mutation(), delete: mutation() },
    opened: [] as unknown[],
    feature: {
      reset: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      mutations: { create: 'create', update: 'update', delete: 'delete' },
    },
    queryClient: {},
    mutation,
  };
});
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useEffect: () => undefined,
  useMemo: (factory: () => unknown) => factory(),
  useState: (initial: unknown) => {
    const index = state.cursor++;
    if (!(index in state.hooks)) state.hooks[index] = typeof initial === 'function' ? initial() : initial;
    return [
      state.hooks[index],
      (next: unknown) => {
        state.hooks[index] = typeof next === 'function' ? next(state.hooks[index]) : next;
      },
    ];
  },
}));
vi.mock('@tanstack/react-query', () => ({
  mutationOptions: (options: unknown) => options,
  useQueryClient: () => state.queryClient,
  useMutation: (options: unknown) => {
    state.opened.push(options);
    return [state.mutations.create, state.mutations.update, state.mutations.delete][(state.opened.length - 1) % 3];
  },
}));
vi.mock('@repo/features/configure-floor', () => ({ createConfigureFloor: vi.fn(() => state.feature) }));
vi.mock('@/widgets/floor-editor', () => ({ FloorEditor: 'FloorEditor' }));
vi.mock('@/widgets/room-type-editor', () => ({ RoomTypeEditor: 'RoomTypeEditor' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key }),
}));
vi.mock('@/shared/lib', async () => {
  // The root Vitest run has no `@/` alias: the actual helpers load by path, typed by the public index.
  const { requestError } = await vi.importActual<typeof import('@/shared/lib')>('../../../shared/lib');
  return { requestError };
});
import { createConfigureFloor } from '@repo/features/configure-floor';
import { ApiRequestError } from '@repo/shared/api';
import { requestError } from '@/shared/lib';
import type { RoomTypeWorkflow } from '../model/room-type-workflow';
import { FloorCreator, RoomTypeCreator } from './catalog-item-creators';

type EditorProps = Record<string, unknown> & {
  floor?: null;
  roomType?: null;
  mode?: string;
  takenCodes: string[];
  nextSortOrder?: number;
  busy: boolean;
  error?: string;
  onSave: (input: unknown) => void;
  onClose: () => void;
};
const client = {} as HttpClient;
const getScope = () => 'scope';
const dependencies = { client, sessionScope: 'scope', accommodationId: 'hotel', getScope };
const floors = [
  { id: 'f1', code: 'T1', name: 'Tầng 1', sortOrder: 1, isActive: true },
  { id: 'f2', code: 'T2', name: 'Tầng 2', sortOrder: 7, isActive: false },
] as Floor[];
const types = [
  { id: 't1', code: 'STD', name: 'Standard', isActive: true },
  { id: 't2', code: 'OLD', name: 'Cũ', isActive: false },
] as RoomType[];
const workflow = vi.fn(() => state.feature) as unknown as RoomTypeWorkflow & ReturnType<typeof vi.fn>;
const onCreated = vi.fn();
const onClose = vi.fn();
const props = { ...dependencies, onCreated, onClose };
const floorEditor = () => {
  state.cursor = 0;
  state.opened = [];
  return FloorCreator({ ...props, floors }) as unknown as { type: unknown; props: EditorProps };
};
const typeEditor = () => {
  state.cursor = 0;
  state.opened = [];
  return RoomTypeCreator({ ...props, roomTypes: types, pricing: true, workflow }) as unknown as {
    type: unknown;
    props: EditorProps;
  };
};

beforeEach(() => {
  vi.stubGlobal('React', React);
  state.hooks = [];
  state.opened = [];
  state.mutations = { create: state.mutation(), update: state.mutation(), delete: state.mutation() };
  vi.mocked(createConfigureFloor).mockClear();
  workflow.mockClear();
  onCreated.mockClear();
  onClose.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

it('opens the floor editor for a new floor with the catalog props, counting discontinued floors', () => {
  const editor = floorEditor();
  expect(editor.type).toBe('FloorEditor');
  expect(editor.props).toMatchObject({
    floor: null,
    // A dialog over the drawer: the room form and what was typed in it stay in view behind.
    mode: 'dialog',
    // Discontinued floors keep their code: it stays unique per hotel.
    takenCodes: ['T1', 'T2'],
    // One above the highest existing floor, discontinued ones included.
    nextSortOrder: 8,
    busy: false,
    error: undefined,
    onClose,
  });
});

it('opens the room type editor for a new room type with the catalog props, counting discontinued types', () => {
  const editor = typeEditor();
  expect(editor.type).toBe('RoomTypeEditor');
  expect(editor.props).toMatchObject({
    roomType: null,
    mode: 'dialog',
    takenCodes: ['STD', 'OLD'],
    // The caller decides whether this hotel and viewer price a new room type; nothing was created yet.
    pricing: true,
    created: undefined,
    busy: false,
    error: undefined,
    onClose,
  });
});

it('creates through the same feature mutations as the catalogs, scoped to the hotel', () => {
  floorEditor();
  expect(createConfigureFloor).toHaveBeenCalledWith({ ...dependencies, queryClient: state.queryClient });
  expect(state.opened[0]).toBe('create');
  typeEditor();
  expect(workflow).toHaveBeenCalledWith(dependencies, expect.any(Function));
  // The room type's create saves its prices too: the workflow, not the bare feature, supplies the steps.
  expect(state.opened[0]).toBe('create');
});

it.each([
  [
    'floor',
    floorEditor,
    { code: 'T3', name: 'Tầng 3', sortOrder: 8 },
    { code: 'T3', name: 'Tầng 3', sortOrder: 8 },
    floors[0],
  ],
  [
    'room type',
    typeEditor,
    { input: { code: 'DLX', name: 'Deluxe' } },
    // The room type that an earlier attempt created travels with the save; there is none yet.
    { input: { code: 'DLX', name: 'Deluxe' }, created: undefined },
    types[0],
  ],
] as const)(
  'saves a new %s and hands the saved item to the room form once',
  (_name, editor, input, expected, saved) => {
    editor().props.onSave(input);
    const [sent, callbacks] = state.mutations.create.mutate.mock.calls[0] as [
      unknown,
      { onSuccess: (item: unknown) => void },
    ];
    expect(sent).toEqual(expected);
    expect(state.mutations.update.mutate).not.toHaveBeenCalled();
    expect(onCreated).not.toHaveBeenCalled();
    callbacks.onSuccess(saved);
    expect(onCreated).toHaveBeenCalledExactlyOnceWith(saved);
    expect(onClose).not.toHaveBeenCalled();
  },
);

it.each([
  ['floor', floorEditor],
  ['room type', typeEditor],
] as const)('shows a refused %s save in its editor and reports no item', (_name, editor) => {
  const failure = new ApiRequestError({ kind: 'http', status: 409, message: 'conflict', code: 'PROPERTY_CONFLICT' });
  state.mutations.create.error = failure;
  expect(editor().props.error).toBe(requestError(failure).key);
  expect(onCreated).not.toHaveBeenCalled();
});

it.each([
  ['floor', floorEditor],
  ['room type', typeEditor],
] as const)('locks the %s editor while the save is pending', (_name, editor) => {
  state.mutations.create.isPending = true;
  expect(editor().props.busy).toBe(true);
});
