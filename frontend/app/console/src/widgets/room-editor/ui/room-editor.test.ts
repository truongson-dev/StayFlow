import { createElement, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Floor, RoomStatus, RoomType } from '@repo/entities/property';

const state = vi.hoisted(() => ({ cursor: 0, hooks: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  useId: () => 'field',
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
vi.mock('@di/ui', async () => {
  const actual = await vi.importActual<typeof import('@di/ui')>('@di/ui');
  return {
    ...Object.fromEntries(['ToastNotice', 'Button', 'FormField', 'Text', 'Plus', 'YStack'].map((name) => [name, name])),
    Form: actual.Form,
    useForm: actual.useForm,
  };
});
vi.mock('@di/ui/desktop.web', () => ({ ChoiceField: 'ChoiceField', DesktopOverlay: 'DesktopOverlay' }));
vi.mock('@/shared/i18n', () => ({
  useConsoleText: () => ({ t: (key: string) => key, message: (value: { key: string }) => value.key }),
}));
vi.mock('@/shared/lib', async () => {
  // The root Vitest run has no `@/` alias: the actual helpers load by path, typed by the public index.
  const { serverFieldError, requestError } =
    await vi.importActual<typeof import('@/shared/lib')>('../../../shared/lib');
  return {
    serverFieldError,
    requestError,
  };
});
import { Form } from '@di/ui';
import { ApiRequestError } from '@repo/shared/api';
import { RoomEditor, type ItemCreation } from './room-editor';

type Node = { type: unknown; props: { children?: unknown; footer?: unknown; [key: string]: unknown } };
const nodes = (value: unknown): Node[] =>
  Array.isArray(value)
    ? value.flatMap(nodes)
    : value && typeof value === 'object' && 'props' in value
      ? [value as Node, ...nodes((value as Node).props.children), ...nodes((value as Node).props.footer)]
      : [];
const floors = [{ id: 'f1', name: 'Tầng 1', isActive: true }] as Floor[];
const types = [{ id: 't1', name: 'Deluxe', isActive: true }] as RoomType[];
const statuses = [{ id: 's1', code: 'READY', name: 'Sẵn sàng', isActive: true }] as RoomStatus[];
const onSave = vi.fn();
const render = (failure?: unknown, creators: Partial<Parameters<typeof RoomEditor>[0]> = {}) => {
  state.cursor = 0;
  return nodes(
    RoomEditor({ room: null, floors, types, statuses, busy: false, failure, onSave, onClose: vi.fn(), ...creators }),
  );
};
type FormModel = {
  error: (name: string) => string | undefined;
  submit: (onValid: () => void) => void;
  scope: { register: (name: string, handle: { focus: () => void }) => void };
};
const field = (tree: Node[], name: string) => tree.find((node) => node.props.name === name)!;
const root = (tree: Node[]) =>
  tree.find((node) => node.type === Form)!.props as { form: FormModel; onSubmit: () => void };
const fieldError = (tree: Node[], name: string) => root(tree).form.error(name);
/** Presses Save the way `Form.Submit` does. */
const save = (tree: Node[]) => {
  const button = tree.find((node) => node.type === Form.Submit)!;
  expect(button.props).toMatchObject({ component: 'Button', children: 'Lưu phòng' });
  expect(button.props.disabled).toBeUndefined();
  root(tree).form.submit(root(tree).onSubmit);
};

beforeEach(() => {
  state.cursor = 0;
  state.hooks = [];
  onSave.mockClear();
});

it('keeps Save enabled, then shows inline errors, focuses the first invalid field and sends nothing', async () => {
  let tree = render();
  expect(fieldError(tree, 'code')).toBeUndefined();
  const focusCode = vi.fn();
  root(tree).form.scope.register('code', { focus: focusCode });
  save(tree);
  expect(onSave).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(focusCode).toHaveBeenCalledOnce());
  tree = render();
  expect(fieldError(tree, 'code')).toBe('Nhập số phòng, ví dụ 101.');
  expect(fieldError(tree, 'floorId')).toBe('Chọn tầng của phòng.');
  expect(fieldError(tree, 'name')).toBeUndefined();
  // The fields read the form's error themselves, inline.
  expect(field(tree, 'code').props.error).toBeUndefined();
});

it('saves a room without a name as no name instead of blocking silently', () => {
  let tree = render();
  for (const [name, value] of [
    ['code', '101'],
    ['name', '  '],
  ] as const) {
    (field(tree, name).props.onChange as (value: string) => void)(value);
    tree = render();
  }
  for (const [name, value] of [
    ['floorId', 'f1'],
    ['roomTypeId', 't1'],
  ] as const) {
    (field(tree, name).props.onValueChange as (value: string) => void)(value);
    tree = render();
  }
  save(tree);
  expect(onSave).toHaveBeenCalledWith({ code: '101', name: null, floorId: 'f1', roomTypeId: 't1', roomStatusId: 's1' });
});

it('shows a refused field on that field until it is edited', () => {
  const failure = new ApiRequestError({
    kind: 'http',
    status: 400,
    message: 'invalid',
    code: 'INVALID_INPUT',
    params: { field: 'code' },
  });
  const tree = render(failure);
  expect(fieldError(tree, 'code')).toBeTruthy();
  expect(tree.some((node) => node.type === 'ToastNotice')).toBe(false);
});

// The page composes the floor and room type editors over this form; the form owns only the draft and the links.
const stubs = () => ({
  renderFloorEditor: vi.fn<(creation: ItemCreation<Floor>) => ReactNode>(() => createElement('FloorEditorStub')),
  renderRoomTypeEditor: vi.fn<(creation: ItemCreation<RoomType>) => ReactNode>(() =>
    createElement('RoomTypeEditorStub'),
  ),
});
const links = (tree: Node[]) => tree.filter((node) => node.type === 'Button' && node.props.intent === 'link');
const label = (node: Node) => [node.props.children].flat().find((child) => typeof child === 'string');
const linkLabels = (tree: Node[]) => links(tree).map(label);
const press = (tree: Node[], text: string) =>
  (links(tree).find((node) => label(node) === text)!.props.onPress as () => void)();
const open = (tree: Node[], name: string) => tree.some((node) => node.type === name);
/** Types a whole room into the form, so a later step can prove nothing typed was lost. */
const fill = (creators: ReturnType<typeof stubs>) => {
  let tree = render(undefined, creators);
  for (const [name, value] of [
    ['code', '101'],
    ['name', 'Phòng thử'],
  ] as const) {
    (field(tree, name).props.onChange as (value: string) => void)(value);
    tree = render(undefined, creators);
  }
  (field(tree, 'floorId').props.onValueChange as (value: string) => void)('f1');
  return render(undefined, creators);
};

it('offers "Tạo tầng mới" and "Tạo hạng phòng mới" under their selects, only when the page allows them', () => {
  expect(linkLabels(render())).toEqual([]);
  const creators = stubs();
  expect(linkLabels(render(undefined, { renderFloorEditor: creators.renderFloorEditor }))).toEqual(['Tạo tầng mới']);
  expect(linkLabels(render(undefined, { renderRoomTypeEditor: creators.renderRoomTypeEditor }))).toEqual([
    'Tạo hạng phòng mới',
  ]);
  const tree = render(undefined, creators);
  expect(
    tree.flatMap((node) =>
      node.type === 'ChoiceField'
        ? [`select ${node.props.name}`]
        : links(tree).includes(node)
          ? [`link ${label(node)}`]
          : [],
    ),
  ).toEqual([
    'select floorId',
    'link Tạo tầng mới',
    'select roomTypeId',
    'link Tạo hạng phòng mới',
    'select roomStatusId',
  ]);
  // Nothing opens by itself.
  expect(creators.renderFloorEditor).not.toHaveBeenCalled();
  expect(creators.renderRoomTypeEditor).not.toHaveBeenCalled();
});

it.each([
  ['floorId', 'Tạo tầng mới', 'renderFloorEditor', 'FloorEditorStub', 'RoomTypeEditorStub'],
  ['roomTypeId', 'Tạo hạng phòng mới', 'renderRoomTypeEditor', 'RoomTypeEditorStub', 'FloorEditorStub'],
] as const)('opens the %s editor over the room form and keeps every value typed', (key, link, slot, stub, other) => {
  const creators = stubs();
  press(fill(creators), link);
  const tree = render(undefined, creators);
  expect(creators[slot]).toHaveBeenCalled();
  expect(open(tree, stub)).toBe(true);
  expect(open(tree, other)).toBe(false);
  expect(field(tree, 'code').props.initialValue).toBe('101');
  expect(field(tree, 'name').props.initialValue).toBe('Phòng thử');
  expect(field(tree, 'floorId').props.value).toBe('f1');
});

it.each([
  ['floorId', 'Tạo tầng mới', 'renderFloorEditor', 'FloorEditorStub', 'roomTypeId'],
  ['roomTypeId', 'Tạo hạng phòng mới', 'renderRoomTypeEditor', 'RoomTypeEditorStub', 'floorId'],
] as const)('selects the saved %s, closes its editor and saves the room with it', (key, link, slot, stub, rest) => {
  const creators = stubs();
  press(fill(creators), link);
  render(undefined, creators);
  (creators[slot].mock.calls.at(-1)![0] as ItemCreation<{ id: string }>).onCreated({ id: 'new' });
  let tree = render(undefined, creators);
  expect(open(tree, stub)).toBe(false);
  expect(field(tree, key).props.value).toBe('new');
  expect(field(tree, 'code').props.initialValue).toBe('101');
  expect(field(tree, 'name').props.initialValue).toBe('Phòng thử');
  // The other select keeps its own value; finish the form with it and save.
  (field(tree, rest).props.onValueChange as (value: string) => void)(rest === 'floorId' ? 'f1' : 't1');
  tree = render(undefined, creators);
  save(tree);
  expect(onSave).toHaveBeenCalledWith({
    code: '101',
    name: 'Phòng thử',
    floorId: key === 'floorId' ? 'new' : 'f1',
    roomTypeId: key === 'roomTypeId' ? 'new' : 't1',
    roomStatusId: 's1',
  });
});

it('closes the editor without selecting anything when it is cancelled', () => {
  const creators = stubs();
  press(fill(creators), 'Tạo tầng mới');
  render(undefined, creators);
  creators.renderFloorEditor.mock.calls.at(-1)![0].onClose();
  const tree = render(undefined, creators);
  expect(open(tree, 'FloorEditorStub')).toBe(false);
  expect(field(tree, 'floorId').props.value).toBe('f1');
  expect(field(tree, 'code').props.initialValue).toBe('101');
  expect(onSave).not.toHaveBeenCalled();
});
